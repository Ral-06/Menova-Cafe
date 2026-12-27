import { z } from 'zod';
import type { ExpenseRepository } from '@/database/repositories/expenseRepository';
import type { Expense, ExpenseCategory } from '@/types/models';
import {
  cancelExpenseSchema,
  listExpensesFilterSchema,
  saveExpenseCategorySchema,
  saveExpenseSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class ExpenseService {
  constructor(
    private readonly expenseRepo: ExpenseRepository,
    private readonly logger: AppLogger
  ) {}

  listCategories(includeArchived = false): ExpenseCategory[] {
    return this.expenseRepo.listCategories(includeArchived);
  }

  saveCategory(rawInput: unknown, actorName = 'Operator'): ExpenseCategory {
    const parsed = saveExpenseCategorySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid expense category.',
        parsed.error.flatten()
      );
    }
    return this.expenseRepo.saveCategory(parsed.data, actorName);
  }

  archiveCategory(categoryId: unknown, restore = false, actorName = 'Operator'): ExpenseCategory {
    const id = z.string().uuid('Valid category ID is required.').parse(categoryId);
    return this.expenseRepo.archiveCategory(id, restore, actorName);
  }

  listExpenses(rawFilter?: unknown): Expense[] {
    const parsed = listExpensesFilterSchema.parse(rawFilter);
    return this.expenseRepo.listExpenses(parsed);
  }

  saveExpense(rawInput: unknown, actorName = 'Operator'): Expense {
    const parsed = saveExpenseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid expense details.',
        parsed.error.flatten()
      );
    }
    const saved = this.expenseRepo.saveExpense(parsed.data, actorName);
    this.logger.info('ExpenseService', 'Saved expense', {
      expenseNumber: saved.expenseNumber,
      amountPaise: saved.amountPaise
    });
    return saved;
  }

  cancelExpense(rawInput: unknown, actorName = 'Operator'): Expense {
    const parsed = cancelExpenseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid cancellation request.',
        parsed.error.flatten()
      );
    }
    const cancelled = this.expenseRepo.cancelExpense(parsed.data, actorName);
    this.logger.warn('ExpenseService', 'Cancelled expense', {
      expenseNumber: cancelled.expenseNumber,
      reason: cancelled.cancellationReason
    });
    return cancelled;
  }
}
