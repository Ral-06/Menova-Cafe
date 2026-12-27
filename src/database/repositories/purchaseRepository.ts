import { randomUUID } from 'node:crypto';
import { asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  ingredients,
  purchaseItems,
  purchases,
  supplierPayments,
  suppliers,
  type PurchaseItemRow,
  type PurchaseRow,
  type SupplierPaymentRow,
  type SupplierRow
} from '../schema';
import type {
  Purchase,
  PurchaseItem,
  PurchasePaymentStatus,
  PurchaseStatus,
  Supplier,
  SupplierPayment,
  SupplierPaymentKind,
  SupplierPaymentMethod
} from '@/types/models';
import type {
  ListPurchasesFilter,
  RecordSupplierPaymentInput,
  ReversePurchaseInput,
  SavePurchaseInput,
  SaveSupplierInput
} from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';
import { calculateCostFromMilliPaise } from '@/utils/quantity';
import { applyStockMovementInTx } from './inventoryRepository';
import { getIstCompactDate, type DbTx } from './orderMath';

function mapSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactPerson: row.contactPerson,
    phone: row.phone,
    email: row.email,
    address: row.address,
    gstin: row.gstin,
    notes: row.notes,
    totalPurchasedPaise: row.totalPurchasedPaise,
    totalPaidPaise: row.totalPaidPaise,
    outstandingBalancePaise: row.outstandingBalancePaise,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapPurchaseItem(row: PurchaseItemRow): PurchaseItem {
  return {
    id: row.id,
    purchaseId: row.purchaseId,
    ingredientId: row.ingredientId,
    ingredientNameSnapshot: row.ingredientNameSnapshot,
    unitSnapshot: row.unitSnapshot,
    quantityMilli: row.quantityMilli,
    unitCostPaise: row.unitCostPaise,
    lineTotalPaise: row.lineTotalPaise,
    createdAt: row.createdAt
  };
}

function mapSupplierPayment(row: SupplierPaymentRow): SupplierPayment {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    supplierId: row.supplierId,
    purchaseId: row.purchaseId ?? null,
    paymentKind: row.paymentKind as SupplierPaymentKind,
    method: row.method as SupplierPaymentMethod,
    amountPaise: row.amountPaise,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
    createdAt: row.createdAt
  };
}

function mapPurchase(
  row: PurchaseRow,
  items: PurchaseItem[],
  paymentsList: SupplierPayment[]
): Purchase {
  return {
    id: row.id,
    purchaseNumber: row.purchaseNumber,
    supplierId: row.supplierId,
    supplierNameSnapshot: row.supplierNameSnapshot,
    invoiceNumber: row.invoiceNumber,
    purchaseDate: row.purchaseDate,
    status: row.status as PurchaseStatus,
    paymentStatus: row.paymentStatus as PurchasePaymentStatus,
    totalPaise: row.totalPaise,
    paidPaise: row.paidPaise,
    duePaise: row.duePaise,
    notes: row.notes,
    cancellationReason: row.cancellationReason,
    confirmedAt: row.confirmedAt ?? null,
    cancelledAt: row.cancelledAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items,
    payments: paymentsList
  };
}

function generateNextPurchaseNumber(tx: DbTx): string {
  const compact = getIstCompactDate();
  const prefix = `PUR-${compact}-`;
  const rows = tx.select({ purchaseNumber: purchases.purchaseNumber }).from(purchases).all();

  let maxSeq = 0;
  for (const r of rows) {
    if (r.purchaseNumber.startsWith(prefix)) {
      const n = Number.parseInt(r.purchaseNumber.slice(prefix.length), 10);
      if (Number.isInteger(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export class PurchaseRepository {
  constructor(private readonly db: MenovaDb) {}

  listSuppliers(search = '', onlyWithDues = false): Supplier[] {
    const rows = this.db
      .select()
      .from(suppliers)
      .where(isNull(suppliers.archivedAt))
      .orderBy(desc(suppliers.outstandingBalancePaise), asc(suppliers.name))
      .all();

    const q = search.trim().toLowerCase();
    return rows
      .filter((s) => {
        if (onlyWithDues && s.outstandingBalancePaise <= 0) return false;
        if (q) {
          const hay = `${s.name} ${s.contactPerson} ${s.phone}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map(mapSupplier);
  }

  saveSupplier(input: SaveSupplierInput, actorName = 'Operator'): Supplier {
    const now = new Date().toISOString();
    const phone = input.phone.trim();

    return this.db.transaction((tx) => {
      const dup = tx.select().from(suppliers).where(eq(suppliers.phone, phone)).get();
      if (dup && dup.id !== input.id) {
        throw new DomainValidationError(
          `A supplier with phone "${phone}" already exists (${dup.name}).`
        );
      }

      if (input.id) {
        const existing = tx.select().from(suppliers).where(eq(suppliers.id, input.id)).get();
        if (!existing) {
          throw new DomainValidationError('Supplier not found.');
        }

        tx.update(suppliers)
          .set({
            name: input.name,
            contactPerson: input.contactPerson ?? '',
            phone,
            email: input.email ?? '',
            address: input.address ?? '',
            gstin: (input.gstin ?? '').toUpperCase(),
            notes: input.notes ?? '',
            updatedAt: now
          })
          .where(eq(suppliers.id, input.id))
          .run();

        const updated = tx.select().from(suppliers).where(eq(suppliers.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'SUPPLIER_UPDATED',
            entityType: 'supplier',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name }),
            createdAt: now
          })
          .run();
        return mapSupplier(updated);
      }

      const id = randomUUID();
      tx.insert(suppliers)
        .values({
          id,
          name: input.name,
          contactPerson: input.contactPerson ?? '',
          phone,
          email: input.email ?? '',
          address: input.address ?? '',
          gstin: (input.gstin ?? '').toUpperCase(),
          notes: input.notes ?? '',
          totalPurchasedPaise: 0,
          totalPaidPaise: 0,
          outstandingBalancePaise: 0,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(suppliers).where(eq(suppliers.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'SUPPLIER_CREATED',
          entityType: 'supplier',
          entityId: created.id,
          detailsJson: JSON.stringify({ name: created.name }),
          createdAt: now
        })
        .run();
      return mapSupplier(created);
    });
  }

  getSupplierDetails(supplierId: string): {
    supplier: Supplier;
    purchases: Purchase[];
    payments: SupplierPayment[];
  } {
    const sup = this.db.select().from(suppliers).where(eq(suppliers.id, supplierId)).get();
    if (!sup) {
      throw new DomainValidationError('Supplier not found.');
    }

    const supPurchases = this.listPurchases({ supplierId, status: 'all', limit: 100 });
    const supPayments = this.db
      .select()
      .from(supplierPayments)
      .where(eq(supplierPayments.supplierId, supplierId))
      .orderBy(desc(supplierPayments.createdAt))
      .all()
      .map(mapSupplierPayment);

    return {
      supplier: mapSupplier(sup),
      purchases: supPurchases,
      payments: supPayments
    };
  }

  private hydratePurchases(rows: PurchaseRow[]): Purchase[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const items = this.db
      .select()
      .from(purchaseItems)
      .where(inArray(purchaseItems.purchaseId, ids))
      .orderBy(asc(purchaseItems.createdAt))
      .all();
    const pays = this.db
      .select()
      .from(supplierPayments)
      .where(inArray(supplierPayments.purchaseId, ids))
      .orderBy(desc(supplierPayments.createdAt))
      .all();

    const itemsByPur = new Map<string, PurchaseItem[]>();
    for (const i of items) {
      const list = itemsByPur.get(i.purchaseId) ?? [];
      list.push(mapPurchaseItem(i));
      itemsByPur.set(i.purchaseId, list);
    }

    const paysByPur = new Map<string, SupplierPayment[]>();
    for (const p of pays) {
      if (!p.purchaseId) continue;
      const list = paysByPur.get(p.purchaseId) ?? [];
      list.push(mapSupplierPayment(p));
      paysByPur.set(p.purchaseId, list);
    }

    return rows.map((r) => mapPurchase(r, itemsByPur.get(r.id) ?? [], paysByPur.get(r.id) ?? []));
  }

  private getHydratedPurchaseInTx(tx: DbTx, purchaseId: string): Purchase {
    const row = tx.select().from(purchases).where(eq(purchases.id, purchaseId)).get();
    if (!row) {
      throw new DomainValidationError('Purchase not found.');
    }
    const items = tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId))
      .orderBy(asc(purchaseItems.createdAt))
      .all()
      .map(mapPurchaseItem);
    const pays = tx
      .select()
      .from(supplierPayments)
      .where(eq(supplierPayments.purchaseId, purchaseId))
      .orderBy(desc(supplierPayments.createdAt))
      .all()
      .map(mapSupplierPayment);
    return mapPurchase(row, items, pays);
  }

  listPurchases(filter?: ListPurchasesFilter): Purchase[] {
    const limit = filter?.limit ?? 100;
    const rows = this.db
      .select()
      .from(purchases)
      .orderBy(desc(purchases.createdAt))
      .all();

    const search = (filter?.search ?? '').trim().toLowerCase();
    const filtered = rows
      .filter((p) => {
        if (filter?.supplierId && p.supplierId !== filter.supplierId) return false;
        if (filter?.status && filter.status !== 'all' && p.status !== filter.status) return false;
        if (search) {
          const hay = `${p.purchaseNumber} ${p.invoiceNumber} ${p.supplierNameSnapshot}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice(0, limit);

    return this.hydratePurchases(filtered);
  }

  savePurchase(input: SavePurchaseInput, actorName = 'Operator'): Purchase {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const sup = tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, input.supplierId))
        .get();
      if (!sup || sup.archivedAt !== null) {
        throw new DomainValidationError('Selected supplier does not exist or is archived.');
      }

      if (input.id) {
        const existing = tx.select().from(purchases).where(eq(purchases.id, input.id)).get();
        if (!existing) {
          throw new DomainValidationError('Purchase not found.');
        }
        if (existing.status !== 'draft') {
          throw new DomainValidationError(
            `Only draft purchases can be edited (current status: ${existing.status}).`
          );
        }
      }

      const resolvedItems: Array<{
        ingredientId: string;
        ingredientNameSnapshot: string;
        unitSnapshot: string;
        quantityMilli: number;
        unitCostPaise: number;
        lineTotalPaise: number;
      }> = [];

      let totalPaise = 0;
      for (const item of input.items) {
        const ing = tx
          .select()
          .from(ingredients)
          .where(eq(ingredients.id, item.ingredientId))
          .get();
        if (!ing || ing.archivedAt !== null) {
          throw new DomainValidationError('One of the purchase ingredients does not exist.');
        }
        const lineTotalPaise = calculateCostFromMilliPaise(item.quantityMilli, item.unitCostPaise);
        totalPaise += lineTotalPaise;
        resolvedItems.push({
          ingredientId: ing.id,
          ingredientNameSnapshot: ing.name,
          unitSnapshot: ing.unit,
          quantityMilli: item.quantityMilli,
          unitCostPaise: item.unitCostPaise,
          lineTotalPaise
        });
      }

      const purchaseId = input.id ?? randomUUID();

      if (input.id) {
        tx.update(purchases)
          .set({
            supplierId: sup.id,
            supplierNameSnapshot: sup.name,
            invoiceNumber: input.invoiceNumber ?? '',
            purchaseDate: input.purchaseDate,
            totalPaise,
            duePaise: totalPaise,
            notes: input.notes ?? '',
            updatedAt: now
          })
          .where(eq(purchases.id, purchaseId))
          .run();
        tx.delete(purchaseItems).where(eq(purchaseItems.purchaseId, purchaseId)).run();
      } else {
        const purchaseNumber = generateNextPurchaseNumber(tx);
        tx.insert(purchases)
          .values({
            id: purchaseId,
            purchaseNumber,
            supplierId: sup.id,
            supplierNameSnapshot: sup.name,
            invoiceNumber: input.invoiceNumber ?? '',
            purchaseDate: input.purchaseDate,
            status: 'draft',
            paymentStatus: 'unpaid',
            totalPaise,
            paidPaise: 0,
            duePaise: totalPaise,
            notes: input.notes ?? '',
            cancellationReason: '',
            confirmedAt: null,
            cancelledAt: null,
            createdAt: now,
            updatedAt: now
          })
          .run();
      }

      for (const item of resolvedItems) {
        tx.insert(purchaseItems)
          .values({
            id: randomUUID(),
            purchaseId,
            ingredientId: item.ingredientId,
            ingredientNameSnapshot: item.ingredientNameSnapshot,
            unitSnapshot: item.unitSnapshot,
            quantityMilli: item.quantityMilli,
            unitCostPaise: item.unitCostPaise,
            lineTotalPaise: item.lineTotalPaise,
            createdAt: now
          })
          .run();
      }

      // IMPORTANT Rule: Draft purchases do NOT update inventory or supplier balances!
      if (input.confirmPurchase) {
        return this.confirmPurchaseInTx(tx, purchaseId, now, actorName);
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'PURCHASE_DRAFT_SAVED',
          entityType: 'purchase',
          entityId: purchaseId,
          detailsJson: JSON.stringify({ totalPaise, itemCount: resolvedItems.length }),
          createdAt: now
        })
        .run();

      return this.getHydratedPurchaseInTx(tx, purchaseId);
    });
  }

  private confirmPurchaseInTx(
    tx: DbTx,
    purchaseId: string,
    now: string,
    actorName = 'Operator'
  ): Purchase {
    const pur = tx.select().from(purchases).where(eq(purchases.id, purchaseId)).get();
    if (!pur) {
      throw new DomainValidationError('Purchase not found.');
    }
    if (pur.status === 'confirmed') {
      return this.getHydratedPurchaseInTx(tx, purchaseId);
    }
    if (pur.status === 'cancelled') {
      throw new DomainValidationError('Cannot confirm a cancelled purchase.');
    }

    const items = tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId))
      .all();
    if (items.length === 0) {
      throw new DomainValidationError('Purchase has no items.');
    }

    for (const item of items) {
      applyStockMovementInTx(tx, {
        ingredientId: item.ingredientId,
        idempotencyKey: `pur-recv:${purchaseId}:${item.id}`,
        movementType: 'purchase_received',
        quantityDeltaMilli: item.quantityMilli,
        unitCostPaise: item.unitCostPaise,
        referenceType: 'purchase',
        referenceId: purchaseId,
        reason: `Stock received from ${pur.purchaseNumber} (${pur.supplierNameSnapshot})`,
        actorName,
        now,
        updateCostPerUnit: true
      });
    }

    const sup = tx.select().from(suppliers).where(eq(suppliers.id, pur.supplierId)).get()!;
    tx.update(suppliers)
      .set({
        totalPurchasedPaise: sup.totalPurchasedPaise + pur.totalPaise,
        outstandingBalancePaise: sup.outstandingBalancePaise + pur.duePaise,
        updatedAt: now
      })
      .where(eq(suppliers.id, sup.id))
      .run();

    tx.update(purchases)
      .set({
        status: 'confirmed',
        confirmedAt: now,
        updatedAt: now
      })
      .where(eq(purchases.id, purchaseId))
      .run();

    tx.insert(auditLogs)
      .values({
        id: randomUUID(),
        actorId: null,
        actorName,
        action: 'PURCHASE_CONFIRMED',
        entityType: 'purchase',
        entityId: purchaseId,
        detailsJson: JSON.stringify({
          purchaseNumber: pur.purchaseNumber,
          totalPaise: pur.totalPaise
        }),
        createdAt: now
      })
      .run();

    return this.getHydratedPurchaseInTx(tx, purchaseId);
  }

  confirmPurchase(purchaseId: string, actorName = 'Operator'): Purchase {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => this.confirmPurchaseInTx(tx, purchaseId, now, actorName));
  }

  recordSupplierPayment(
    input: RecordSupplierPaymentInput,
    actorName = 'Operator'
  ): { supplier: Supplier; payment: SupplierPayment; deduplicated: boolean } {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const existingPay = tx
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.idempotencyKey, input.idempotencyKey))
        .get();
      if (existingPay) {
        const sup = tx
          .select()
          .from(suppliers)
          .where(eq(suppliers.id, existingPay.supplierId))
          .get()!;
        return {
          supplier: mapSupplier(sup),
          payment: mapSupplierPayment(existingPay),
          deduplicated: true
        };
      }

      const sup = tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, input.supplierId))
        .get();
      if (!sup) {
        throw new DomainValidationError('Supplier not found.');
      }
      if (sup.outstandingBalancePaise <= 0) {
        throw new DomainValidationError('This supplier has no outstanding payable balance.');
      }

      if (input.purchaseId) {
        const pur = tx
          .select()
          .from(purchases)
          .where(eq(purchases.id, input.purchaseId))
          .get();
        if (!pur || pur.supplierId !== sup.id) {
          throw new DomainValidationError('Purchase bill not found for this supplier.');
        }
        if (pur.status !== 'confirmed') {
          throw new DomainValidationError(
            'Confirm the purchase bill before recording payments against it.'
          );
        }
        if (input.amountPaise > pur.duePaise) {
          throw new DomainValidationError(
            'Payment amount exceeds the remaining due on this purchase bill.'
          );
        }

        const newPaid = pur.paidPaise + input.amountPaise;
        const newDue = pur.duePaise - input.amountPaise;
        tx.update(purchases)
          .set({
            paidPaise: newPaid,
            duePaise: newDue,
            paymentStatus: newDue === 0 ? 'paid' : 'partial',
            updatedAt: now
          })
          .where(eq(purchases.id, pur.id))
          .run();
      } else {
        if (input.amountPaise > sup.outstandingBalancePaise) {
          throw new DomainValidationError(
            'Settlement amount exceeds the supplier’s total outstanding balance.'
          );
        }

        // Allocate FIFO across confirmed unpaid/partial purchases
        let remaining = input.amountPaise;
        const openPurchases = tx
          .select()
          .from(purchases)
          .where(eq(purchases.supplierId, sup.id))
          .orderBy(asc(purchases.createdAt))
          .all()
          .filter((p) => p.status === 'confirmed' && p.duePaise > 0);

        for (const pur of openPurchases) {
          if (remaining <= 0) break;
          const apply = Math.min(remaining, pur.duePaise);
          const newPaid = pur.paidPaise + apply;
          const newDue = pur.duePaise - apply;
          tx.update(purchases)
            .set({
              paidPaise: newPaid,
              duePaise: newDue,
              paymentStatus: newDue === 0 ? 'paid' : 'partial',
              updatedAt: now
            })
            .where(eq(purchases.id, pur.id))
            .run();
          remaining -= apply;
        }
      }

      const paymentId = randomUUID();
      tx.insert(supplierPayments)
        .values({
          id: paymentId,
          idempotencyKey: input.idempotencyKey,
          supplierId: sup.id,
          purchaseId: input.purchaseId ?? null,
          paymentKind: input.purchaseId ? 'purchase_payment' : 'balance_settlement',
          method: input.method,
          amountPaise: input.amountPaise,
          referenceNumber: input.referenceNumber ?? '',
          notes: input.notes ?? '',
          createdAt: now
        })
        .run();

      tx.update(suppliers)
        .set({
          totalPaidPaise: sup.totalPaidPaise + input.amountPaise,
          outstandingBalancePaise: sup.outstandingBalancePaise - input.amountPaise,
          updatedAt: now
        })
        .where(eq(suppliers.id, sup.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'SUPPLIER_PAYMENT_RECORDED',
          entityType: 'supplier',
          entityId: sup.id,
          detailsJson: JSON.stringify({
            paymentId,
            purchaseId: input.purchaseId ?? null,
            amountPaise: input.amountPaise,
            method: input.method
          }),
          createdAt: now
        })
        .run();

      const updatedSup = tx.select().from(suppliers).where(eq(suppliers.id, sup.id)).get()!;
      const savedPay = tx
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.id, paymentId))
        .get()!;

      return {
        supplier: mapSupplier(updatedSup),
        payment: mapSupplierPayment(savedPay),
        deduplicated: false
      };
    });
  }

  reversePurchase(input: ReversePurchaseInput, actorName = 'Operator'): Purchase {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const pur = tx.select().from(purchases).where(eq(purchases.id, input.purchaseId)).get();
      if (!pur) {
        throw new DomainValidationError('Purchase not found.');
      }
      if (pur.status === 'cancelled') {
        return this.getHydratedPurchaseInTx(tx, pur.id);
      }

      if (pur.status === 'confirmed') {
        const items = tx
          .select()
          .from(purchaseItems)
          .where(eq(purchaseItems.purchaseId, pur.id))
          .all();

        for (const item of items) {
          applyStockMovementInTx(tx, {
            ingredientId: item.ingredientId,
            idempotencyKey: `pur-rev:${pur.id}:${item.id}`,
            movementType: 'purchase_reversal',
            quantityDeltaMilli: -item.quantityMilli,
            unitCostPaise: item.unitCostPaise,
            referenceType: 'purchase',
            referenceId: pur.id,
            reason: `Purchase reversed (${pur.purchaseNumber}): ${input.reason}`,
            actorName,
            now
          });
        }

        const sup = tx.select().from(suppliers).where(eq(suppliers.id, pur.supplierId)).get()!;
        if (pur.paidPaise > 0) {
          tx.insert(supplierPayments)
            .values({
              id: randomUUID(),
              idempotencyKey: `${input.idempotencyKey}:rev`,
              supplierId: sup.id,
              purchaseId: pur.id,
              paymentKind: 'reversal',
              method: 'cash',
              amountPaise: pur.paidPaise,
              referenceNumber: pur.purchaseNumber,
              notes: `Reversal of paid purchase: ${input.reason}`,
              createdAt: now
            })
            .run();
        }

        tx.update(suppliers)
          .set({
            totalPurchasedPaise: Math.max(0, sup.totalPurchasedPaise - pur.totalPaise),
            totalPaidPaise: Math.max(0, sup.totalPaidPaise - pur.paidPaise),
            outstandingBalancePaise: Math.max(0, sup.outstandingBalancePaise - pur.duePaise),
            updatedAt: now
          })
          .where(eq(suppliers.id, sup.id))
          .run();
      }

      tx.update(purchases)
        .set({
          status: 'cancelled',
          paymentStatus: 'unpaid',
          paidPaise: 0,
          duePaise: 0,
          cancellationReason: input.reason,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(purchases.id, pur.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'PURCHASE_REVERSED',
          entityType: 'purchase',
          entityId: pur.id,
          detailsJson: JSON.stringify({
            purchaseNumber: pur.purchaseNumber,
            previousStatus: pur.status,
            reason: input.reason
          }),
          createdAt: now
        })
        .run();

      return this.getHydratedPurchaseInTx(tx, pur.id);
    });
  }
}
