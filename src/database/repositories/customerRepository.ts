import { randomUUID } from 'node:crypto';
import { asc, desc, eq, gt, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  customerLedger,
  customers,
  orders,
  paymentAllocations,
  payments,
  type CustomerLedgerRow,
  type CustomerRow,
  type PaymentAllocationRow,
  type PaymentRow
} from '../schema';
import type {
  Customer,
  CustomerLedgerEntry,
  CustomerLedgerEntryType,
  PaymentAllocation,
  PaymentKind,
  PaymentMethod,
  PaymentRecord,
  TenderMethod
} from '@/types/models';
import type { SaveCustomerInput, SettleCustomerDueInput } from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';

export function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    totalPurchasedPaise: row.totalPurchasedPaise,
    totalPaidPaise: row.totalPaidPaise,
    outstandingBalancePaise: row.outstandingBalancePaise,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapLedgerRow(row: CustomerLedgerRow): CustomerLedgerEntry {
  return {
    id: row.id,
    customerId: row.customerId,
    orderId: row.orderId ?? null,
    paymentId: row.paymentId ?? null,
    entryType: row.entryType as CustomerLedgerEntryType,
    debitPaise: row.debitPaise,
    creditPaise: row.creditPaise,
    balanceAfterPaise: row.balanceAfterPaise,
    description: row.description,
    createdAt: row.createdAt
  };
}

export function mapPaymentRow(row: PaymentRow, allocRows: PaymentAllocationRow[]): PaymentRecord {
  const allocations: PaymentAllocation[] = allocRows.map((a) => ({
    id: a.id,
    paymentId: a.paymentId,
    orderId: a.orderId ?? null,
    tenderMethod: a.tenderMethod as TenderMethod,
    amountPaise: a.amountPaise,
    referenceNumber: a.referenceNumber,
    createdAt: a.createdAt
  }));

  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    orderId: row.orderId ?? null,
    customerId: row.customerId ?? null,
    paymentKind: row.paymentKind as PaymentKind,
    method: row.method as PaymentMethod,
    amountPaise: row.amountPaise,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
    createdAt: row.createdAt,
    allocations
  };
}

export class CustomerRepository {
  constructor(private readonly db: MenovaDb) {}

  list(search = '', onlyWithDues = false): Customer[] {
    const query = this.db
      .select()
      .from(customers)
      .where(
        onlyWithDues ? gt(customers.outstandingBalancePaise, 0) : isNull(customers.archivedAt)
      )
      .orderBy(desc(customers.outstandingBalancePaise), asc(customers.name));

    const rows = query.all().filter((c) => c.archivedAt === null);
    const term = search.trim().toLowerCase();
    const filtered = term
      ? rows.filter(
          (c) =>
            c.name.toLowerCase().includes(term) ||
            c.phone.toLowerCase().includes(term) ||
            c.email.toLowerCase().includes(term)
        )
      : rows;

    return filtered.map(mapCustomer);
  }

  save(input: SaveCustomerInput, actorName = 'Operator'): Customer {
    const now = new Date().toISOString();
    const normalizedPhone = input.phone.trim();

    return this.db.transaction((tx) => {
      const duplicate = tx
        .select()
        .from(customers)
        .where(eq(customers.phone, normalizedPhone))
        .get();

      if (duplicate && duplicate.id !== input.id) {
        throw new DomainValidationError(
          `A customer with phone "${normalizedPhone}" already exists (${duplicate.name}).`
        );
      }

      if (input.id) {
        const existing = tx
          .select()
          .from(customers)
          .where(eq(customers.id, input.id))
          .get();
        if (!existing) {
          throw new DomainValidationError('Customer not found.');
        }

        tx.update(customers)
          .set({
            name: input.name,
            phone: normalizedPhone,
            email: input.email ?? '',
            notes: input.notes ?? '',
            updatedAt: now
          })
          .where(eq(customers.id, input.id))
          .run();

        const updated = tx.select().from(customers).where(eq(customers.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'CUSTOMER_UPDATED',
            entityType: 'customer',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name, phone: updated.phone }),
            createdAt: now
          })
          .run();
        return mapCustomer(updated);
      }

      const id = randomUUID();
      tx.insert(customers)
        .values({
          id,
          name: input.name,
          phone: normalizedPhone,
          email: input.email ?? '',
          notes: input.notes ?? '',
          totalPurchasedPaise: 0,
          totalPaidPaise: 0,
          outstandingBalancePaise: 0,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(customers).where(eq(customers.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'CUSTOMER_CREATED',
          entityType: 'customer',
          entityId: created.id,
          detailsJson: JSON.stringify({ name: created.name, phone: created.phone }),
          createdAt: now
        })
        .run();
      return mapCustomer(created);
    });
  }

  getLedger(customerId: string): {
    customer: Customer;
    entries: CustomerLedgerEntry[];
    payments: PaymentRecord[];
  } {
    const cust = this.db.select().from(customers).where(eq(customers.id, customerId)).get();
    if (!cust) {
      throw new DomainValidationError('Customer not found.');
    }

    const entries = this.db
      .select()
      .from(customerLedger)
      .where(eq(customerLedger.customerId, customerId))
      .orderBy(desc(customerLedger.createdAt))
      .all()
      .map(mapLedgerRow);

    const paymentRows = this.db
      .select()
      .from(payments)
      .where(eq(payments.customerId, customerId))
      .orderBy(desc(payments.createdAt))
      .all();

    const mappedPayments = paymentRows.map((p) => {
      const allocs = this.db
        .select()
        .from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, p.id))
        .all();
      return mapPaymentRow(p, allocs);
    });

    return {
      customer: mapCustomer(cust),
      entries,
      payments: mappedPayments
    };
  }

  settleDue(
    input: SettleCustomerDueInput,
    actorName = 'Operator'
  ): { customer: Customer; payment: PaymentRecord } {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      // Idempotency guard against duplicate submissions
      const existingPay = tx
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, input.idempotencyKey))
        .get();
      if (existingPay) {
        if (existingPay.customerId !== input.customerId) {
          throw new DomainValidationError(
            'Settlement idempotency key has already been used for a different customer.'
          );
        }
        const cust = tx
          .select()
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .get();
        if (!cust) {
          throw new DomainValidationError('Customer not found.');
        }
        const allocs = tx
          .select()
          .from(paymentAllocations)
          .where(eq(paymentAllocations.paymentId, existingPay.id))
          .all();
        return {
          customer: mapCustomer(cust),
          payment: mapPaymentRow(existingPay, allocs)
        };
      }

      const cust = tx
        .select()
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .get();
      if (!cust) {
        throw new DomainValidationError('Customer not found.');
      }

      if (cust.outstandingBalancePaise <= 0) {
        throw new DomainValidationError('This customer has no outstanding dues to settle.');
      }
      if (input.amountPaise > cust.outstandingBalancePaise) {
        throw new DomainValidationError(
          'Settlement amount cannot exceed the customer’s outstanding balance.'
        );
      }

      // Validate split allocations
      const legs =
        input.method === 'split'
          ? input.splitLegs ?? []
          : [
              {
                tenderMethod: input.method as TenderMethod,
                amountPaise: input.amountPaise,
                referenceNumber: input.referenceNumber ?? ''
              }
            ];

      if (legs.length === 0) {
        throw new DomainValidationError('At least one payment allocation is required.');
      }
      const legSum = legs.reduce((sum, l) => sum + l.amountPaise, 0);
      if (legSum !== input.amountPaise) {
        throw new DomainValidationError(
          'Split payment amounts must sum exactly to the total settlement amount.'
        );
      }

      const paymentId = randomUUID();
      tx.insert(payments)
        .values({
          id: paymentId,
          idempotencyKey: input.idempotencyKey,
          orderId: null,
          customerId: cust.id,
          paymentKind: 'due_settlement',
          method: input.method,
          amountPaise: input.amountPaise,
          referenceNumber: input.referenceNumber ?? '',
          notes: input.notes ?? '',
          createdAt: now
        })
        .run();

      for (const leg of legs) {
        tx.insert(paymentAllocations)
          .values({
            id: randomUUID(),
            paymentId,
            orderId: null,
            tenderMethod: leg.tenderMethod,
            amountPaise: leg.amountPaise,
            referenceNumber: leg.referenceNumber ?? '',
            createdAt: now
          })
          .run();
      }

      // FIFO allocate settlement across customer's open due orders so order.duePaise stays exact
      let remainingToAllocate = input.amountPaise;
      const openDueOrders = tx
        .select()
        .from(orders)
        .where(eq(orders.customerId, cust.id))
        .orderBy(asc(orders.createdAt))
        .all()
        .filter(
          (o) =>
            o.status !== 'cancelled' &&
            o.paymentStatus !== 'refunded' &&
            o.duePaise > 0
        );

      for (const ord of openDueOrders) {
        if (remainingToAllocate <= 0) break;
        const apply = Math.min(remainingToAllocate, ord.duePaise);
        const newPaid = ord.paidPaise + apply;
        const newDue = ord.duePaise - apply;
        const newPaymentStatus = newDue === 0 ? 'paid' : 'partial';

        tx.update(orders)
          .set({
            paidPaise: newPaid,
            duePaise: newDue,
            paymentStatus: newPaymentStatus,
            updatedAt: now
          })
          .where(eq(orders.id, ord.id))
          .run();

        remainingToAllocate -= apply;
      }

      const newTotalPaid = cust.totalPaidPaise + input.amountPaise;
      const newBalance = cust.outstandingBalancePaise - input.amountPaise;

      tx.update(customers)
        .set({
          totalPaidPaise: newTotalPaid,
          outstandingBalancePaise: newBalance,
          updatedAt: now
        })
        .where(eq(customers.id, cust.id))
        .run();

      tx.insert(customerLedger)
        .values({
          id: randomUUID(),
          customerId: cust.id,
          orderId: null,
          paymentId,
          entryType: 'due_settlement',
          debitPaise: 0,
          creditPaise: input.amountPaise,
          balanceAfterPaise: newBalance,
          description: `Due settlement (${input.method.toUpperCase()})${
            input.referenceNumber ? ` · Ref: ${input.referenceNumber}` : ''
          }`,
          createdAt: now
        })
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'CUSTOMER_DUE_SETTLED',
          entityType: 'customer',
          entityId: cust.id,
          detailsJson: JSON.stringify({
            paymentId,
            amountPaise: input.amountPaise,
            method: input.method,
            balanceAfterPaise: newBalance
          }),
          createdAt: now
        })
        .run();

      const updatedCustomer = tx
        .select()
        .from(customers)
        .where(eq(customers.id, cust.id))
        .get()!;
      const savedPayment = tx.select().from(payments).where(eq(payments.id, paymentId)).get()!;
      const savedAllocs = tx
        .select()
        .from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, paymentId))
        .all();

      return {
        customer: mapCustomer(updatedCustomer),
        payment: mapPaymentRow(savedPayment, savedAllocs)
      };
    });
  }
}
