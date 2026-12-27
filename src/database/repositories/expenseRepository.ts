import { randomUUID } from 'node:crypto';
import { asc, desc, eq, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  expenseCategories,
  expenses,
  type ExpenseCategoryRow,
  type ExpenseRow
} from '../schema';
import type { Expense, ExpenseCategory, SupplierPaymentMethod } from '@/types/models';
import type {
  CancelExpenseInput,
  ListExpensesFilter,
  SaveExpenseCategoryInput,
  SaveExpenseInput
} from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';
import { getIstCompactDate, type DbTx } from './orderMath';

function mapCategory(row: ExpenseCategoryRow): ExpenseCategory {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: row.isActive === 1,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    expenseNumber: row.expenseNumber,
    categoryId: row.categoryId,
    categoryNameSnapshot: row.categoryNameSnapshot,
    description: row.description,
    amountPaise: row.amountPaise,
    expenseDate: row.expenseDate,
    paymentMethod: row.paymentMethod as SupplierPaymentMethod,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
    status: row.status as 'active' | 'cancelled',
    cancellationReason: row.cancellationReason,
    cancelledAt: row.cancelledAt ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function generateNextExpenseNumber(tx: DbTx): string {
  const compact = getIstCompactDate();
  const prefix = `EXP-${compact}-`;
  const rows = tx.select({ expenseNumber: expenses.expenseNumber }).from(expenses).all();

  let maxSeq = 0;
  for (const r of rows) {
    if (r.expenseNumber.startsWith(prefix)) {
      const n = Number.parseInt(r.expenseNumber.slice(prefix.length), 10);
      if (Number.isInteger(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export class ExpenseRepository {
  constructor(private readonly db: MenovaDb) {}

  listCategories(includeArchived = false): ExpenseCategory[] {
    const query = this.db
      .select()
      .from(expenseCategories)
      .orderBy(asc(expenseCategories.name));
    const rows = includeArchived
      ? query.all()
      : query.where(isNull(expenseCategories.archivedAt)).all();
    return rows.map(mapCategory);
  }

  saveCategory(input: SaveExpenseCategoryInput, actorName = 'Operator'): ExpenseCategory {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      if (input.id) {
        const existing = tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.id, input.id))
          .get();
        if (!existing) throw new DomainValidationError('Expense category not found.');

        tx.update(expenseCategories)
          .set({
            name: input.name,
            description: input.description ?? '',
            isActive: input.isActive === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(expenseCategories.id, input.id))
          .run();

        const updated = tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.id, input.id))
          .get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'EXPENSE_CATEGORY_UPDATED',
            entityType: 'expense_category',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name }),
            createdAt: now
          })
          .run();
        return mapCategory(updated);
      }

      const id = randomUUID();
      tx.insert(expenseCategories)
        .values({
          id,
          name: input.name,
          description: input.description ?? '',
          isActive: input.isActive === false ? 0 : 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, id))
        .get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'EXPENSE_CATEGORY_CREATED',
          entityType: 'expense_category',
          entityId: created.id,
          detailsJson: JSON.stringify({ name: created.name }),
          createdAt: now
        })
        .run();
      return mapCategory(created);
    });
  }

  archiveCategory(
    categoryId: string,
    restore = false,
    actorName = 'Operator'
  ): ExpenseCategory {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, categoryId))
        .get();
      if (!existing) throw new DomainValidationError('Expense category not found.');

      tx.update(expenseCategories)
        .set({ archivedAt: restore ? null : now, updatedAt: now })
        .where(eq(expenseCategories.id, categoryId))
        .run();
      const updated = tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, categoryId))
        .get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: restore ? 'EXPENSE_CATEGORY_RESTORED' : 'EXPENSE_CATEGORY_ARCHIVED',
          entityType: 'expense_category',
          entityId: categoryId,
          detailsJson: JSON.stringify({ name: updated.name }),
          createdAt: now
        })
        .run();
      return mapCategory(updated);
    });
  }

  listExpenses(filter?: ListExpensesFilter): Expense[] {
    const limit = filter?.limit ?? 150;
    const rows = this.db
      .select()
      .from(expenses)
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
      .all();

    const search = (filter?.search ?? '').trim().toLowerCase();
    return rows
      .filter((e) => {
        if (filter?.status && filter.status !== 'all' && e.status !== filter.status) return false;
        if (filter?.categoryId && e.categoryId !== filter.categoryId) return false;
        if (filter?.fromDate && e.expenseDate < filter.fromDate) return false;
        if (filter?.toDate && e.expenseDate > filter.toDate) return false;
        if (search) {
          const hay = `${e.expenseNumber} ${e.categoryNameSnapshot} ${e.description} ${e.notes}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice(0, limit)
      .map(mapExpense);
  }

  saveExpense(input: SaveExpenseInput, actorName = 'Operator'): Expense {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const cat = tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, input.categoryId))
        .get();
      if (!cat || cat.archivedAt !== null) {
        throw new DomainValidationError('Selected expense category does not exist or is archived.');
      }

      if (input.id) {
        const existing = tx.select().from(expenses).where(eq(expenses.id, input.id)).get();
        if (!existing) throw new DomainValidationError('Expense not found.');
        if (existing.status === 'cancelled') {
          throw new DomainValidationError('Cancelled expenses cannot be edited.');
        }

        tx.update(expenses)
          .set({
            categoryId: cat.id,
            categoryNameSnapshot: cat.name,
            description: input.description,
            amountPaise: input.amountPaise,
            expenseDate: input.expenseDate,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber ?? '',
            notes: input.notes ?? '',
            updatedAt: now
          })
          .where(eq(expenses.id, input.id))
          .run();

        const updated = tx.select().from(expenses).where(eq(expenses.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'EXPENSE_UPDATED',
            entityType: 'expense',
            entityId: updated.id,
            detailsJson: JSON.stringify({
              expenseNumber: updated.expenseNumber,
              previousAmountPaise: existing.amountPaise,
              newAmountPaise: updated.amountPaise,
              previousDescription: existing.description,
              newDescription: updated.description
            }),
            createdAt: now
          })
          .run();
        return mapExpense(updated);
      }

      const id = randomUUID();
      const expenseNumber = generateNextExpenseNumber(tx);
      tx.insert(expenses)
        .values({
          id,
          expenseNumber,
          categoryId: cat.id,
          categoryNameSnapshot: cat.name,
          description: input.description,
          amountPaise: input.amountPaise,
          expenseDate: input.expenseDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber ?? '',
          notes: input.notes ?? '',
          status: 'active',
          cancellationReason: '',
          cancelledAt: null,
          createdBy: actorName,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(expenses).where(eq(expenses.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'EXPENSE_CREATED',
          entityType: 'expense',
          entityId: created.id,
          detailsJson: JSON.stringify({
            expenseNumber: created.expenseNumber,
            amountPaise: created.amountPaise,
            category: cat.name
          }),
          createdAt: now
        })
        .run();
      return mapExpense(created);
    });
  }

  cancelExpense(input: CancelExpenseInput, actorName = 'Operator'): Expense {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx.select().from(expenses).where(eq(expenses.id, input.expenseId)).get();
      if (!existing) throw new DomainValidationError('Expense not found.');
      if (existing.status === 'cancelled') {
        throw new DomainValidationError('Expense is already cancelled.');
      }

      tx.update(expenses)
        .set({
          status: 'cancelled',
          cancellationReason: input.reason,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(expenses.id, input.expenseId))
        .run();

      const updated = tx.select().from(expenses).where(eq(expenses.id, input.expenseId)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'EXPENSE_CANCELLED',
          entityType: 'expense',
          entityId: updated.id,
          detailsJson: JSON.stringify({
            expenseNumber: updated.expenseNumber,
            amountPaise: updated.amountPaise,
            reason: input.reason
          }),
          createdAt: now
        })
        .run();
      return mapExpense(updated);
    });
  }
}
