import { randomUUID } from 'node:crypto';
import { asc, eq, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  diningTables,
  halls,
  orders,
  type DiningTableRow,
  type HallRow
} from '../schema';
import type { DiningTable, DiningTableStatus, Hall } from '@/types/models';
import type { SaveHallInput, SaveTableInput } from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';

function mapHall(row: HallRow): Hall {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapTable(row: DiningTableRow, hallName?: string): DiningTable {
  return {
    id: row.id,
    hallId: row.hallId,
    hallName,
    tableNumber: row.tableNumber,
    name: row.name,
    capacity: row.capacity,
    status: row.status as DiningTableStatus,
    reservedAllowed: row.reservedAllowed === 1,
    activeOrderId: row.activeOrderId ?? null,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export class TableRepository {
  constructor(private readonly db: MenovaDb) {}

  listHalls(includeArchived = false): Hall[] {
    const query = this.db.select().from(halls).orderBy(asc(halls.sortOrder), asc(halls.name));
    const rows = includeArchived ? query.all() : query.where(isNull(halls.archivedAt)).all();
    return rows.map(mapHall);
  }

  saveHall(input: SaveHallInput, actorName = 'Operator'): Hall {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      if (input.id) {
        const existing = tx.select().from(halls).where(eq(halls.id, input.id)).get();
        if (!existing) {
          throw new DomainValidationError('Hall not found.');
        }

        tx.update(halls)
          .set({
            name: input.name,
            description: input.description ?? '',
            sortOrder: input.sortOrder ?? 0,
            updatedAt: now
          })
          .where(eq(halls.id, input.id))
          .run();

        const updated = tx.select().from(halls).where(eq(halls.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'HALL_UPDATED',
            entityType: 'hall',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name }),
            createdAt: now
          })
          .run();
        return mapHall(updated);
      }

      const id = randomUUID();
      tx.insert(halls)
        .values({
          id,
          name: input.name,
          description: input.description ?? '',
          sortOrder: input.sortOrder ?? 0,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(halls).where(eq(halls.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'HALL_CREATED',
          entityType: 'hall',
          entityId: created.id,
          detailsJson: JSON.stringify({ name: created.name }),
          createdAt: now
        })
        .run();
      return mapHall(created);
    });
  }

  archiveHall(hallId: string, actorName = 'Operator'): Hall {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx.select().from(halls).where(eq(halls.id, hallId)).get();
      if (!existing) {
        throw new DomainValidationError('Hall not found.');
      }

      const tablesInHall = tx
        .select()
        .from(diningTables)
        .where(eq(diningTables.hallId, hallId))
        .all()
        .filter((t) => t.archivedAt === null);

      if (tablesInHall.some((t) => t.status === 'occupied' || t.activeOrderId !== null)) {
        throw new DomainValidationError(
          'Cannot archive a hall with occupied dining tables. Close or transfer active orders first.'
        );
      }
      if (tablesInHall.length > 0) {
        throw new DomainValidationError(
          'Archive all active tables in this hall before archiving the hall.'
        );
      }

      tx.update(halls)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(halls.id, hallId))
        .run();

      const updated = tx.select().from(halls).where(eq(halls.id, hallId)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'HALL_ARCHIVED',
          entityType: 'hall',
          entityId: hallId,
          detailsJson: JSON.stringify({ name: updated.name }),
          createdAt: now
        })
        .run();
      return mapHall(updated);
    });
  }

  listTables(includeArchived = false): DiningTable[] {
    const hallRows = this.db.select().from(halls).all();
    const hallMap = new Map(hallRows.map((h) => [h.id, h.name]));

    const query = this.db
      .select()
      .from(diningTables)
      .orderBy(asc(diningTables.tableNumber), asc(diningTables.name));
    const rows = includeArchived
      ? query.all()
      : query.where(isNull(diningTables.archivedAt)).all();

    return rows.map((r) => mapTable(r, hallMap.get(r.hallId)));
  }

  saveTable(input: SaveTableInput, actorName = 'Operator'): DiningTable {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const hall = tx.select().from(halls).where(eq(halls.id, input.hallId)).get();
      if (!hall || hall.archivedAt !== null) {
        throw new DomainValidationError('Selected hall does not exist or is archived.');
      }

      const siblings = tx
        .select()
        .from(diningTables)
        .where(eq(diningTables.hallId, input.hallId))
        .all()
        .filter((t) => t.archivedAt === null && t.id !== input.id);

      if (
        siblings.some(
          (t) => t.tableNumber.trim().toLowerCase() === input.tableNumber.trim().toLowerCase()
        )
      ) {
        throw new DomainValidationError(
          `Table number "${input.tableNumber}" already exists in ${hall.name}.`
        );
      }

      if (input.id) {
        const existing = tx
          .select()
          .from(diningTables)
          .where(eq(diningTables.id, input.id))
          .get();
        if (!existing) {
          throw new DomainValidationError('Dining table not found.');
        }

        tx.update(diningTables)
          .set({
            hallId: input.hallId,
            tableNumber: input.tableNumber,
            name: input.name ?? '',
            capacity: input.capacity,
            reservedAllowed: input.reservedAllowed === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(diningTables.id, input.id))
          .run();

        const updated = tx
          .select()
          .from(diningTables)
          .where(eq(diningTables.id, input.id))
          .get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'TABLE_UPDATED',
            entityType: 'dining_table',
            entityId: updated.id,
            detailsJson: JSON.stringify({ tableNumber: updated.tableNumber, hallId: updated.hallId }),
            createdAt: now
          })
          .run();
        return mapTable(updated, hall.name);
      }

      const id = randomUUID();
      tx.insert(diningTables)
        .values({
          id,
          hallId: input.hallId,
          tableNumber: input.tableNumber,
          name: input.name ?? '',
          capacity: input.capacity,
          status: 'available',
          reservedAllowed: input.reservedAllowed === false ? 0 : 1,
          activeOrderId: null,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(diningTables).where(eq(diningTables.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'TABLE_CREATED',
          entityType: 'dining_table',
          entityId: created.id,
          detailsJson: JSON.stringify({ tableNumber: created.tableNumber, hallId: created.hallId }),
          createdAt: now
        })
        .run();
      return mapTable(created, hall.name);
    });
  }

  setTableStatus(tableId: string, status: DiningTableStatus): DiningTable {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const table = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
      if (!table || table.archivedAt !== null) {
        throw new DomainValidationError('Dining table not found.');
      }

      if (status === 'reserved' && table.reservedAllowed === 0) {
        throw new DomainValidationError('Reservations are disabled for this table.');
      }
      if (table.activeOrderId && status !== 'occupied') {
        throw new DomainValidationError(
          'Table has an active order. Complete, cancel, or close the table order first.'
        );
      }

      tx.update(diningTables)
        .set({ status, updatedAt: now })
        .where(eq(diningTables.id, tableId))
        .run();

      const updated = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get()!;
      const hall = tx.select().from(halls).where(eq(halls.id, updated.hallId)).get();
      return mapTable(updated, hall?.name);
    });
  }

  closeTable(tableId: string, actorName = 'Operator'): DiningTable {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const table = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
      if (!table || table.archivedAt !== null) {
        throw new DomainValidationError('Dining table not found.');
      }

      if (table.activeOrderId) {
        const linkedOrder = tx
          .select()
          .from(orders)
          .where(eq(orders.id, table.activeOrderId))
          .get();
        if (linkedOrder && !['completed', 'cancelled'].includes(linkedOrder.status)) {
          throw new DomainValidationError(
            `Order ${linkedOrder.orderNumber} is still ${linkedOrder.status}. Complete or cancel the order before closing the table.`
          );
        }
      }

      tx.update(diningTables)
        .set({
          status: 'available',
          activeOrderId: null,
          updatedAt: now
        })
        .where(eq(diningTables.id, tableId))
        .run();

      const updated = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get()!;
      const hall = tx.select().from(halls).where(eq(halls.id, updated.hallId)).get();
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'TABLE_CLOSED',
          entityType: 'dining_table',
          entityId: tableId,
          detailsJson: JSON.stringify({ tableNumber: updated.tableNumber }),
          createdAt: now
        })
        .run();
      return mapTable(updated, hall?.name);
    });
  }

  archiveTable(tableId: string, actorName = 'Operator'): DiningTable {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const table = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
      if (!table) {
        throw new DomainValidationError('Dining table not found.');
      }
      if (table.status === 'occupied' || table.activeOrderId !== null) {
        throw new DomainValidationError(
          'Cannot archive an occupied table with an active order.'
        );
      }

      // Soft archive only — historical orders remain intact via FK
      tx.update(diningTables)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(diningTables.id, tableId))
        .run();

      const updated = tx.select().from(diningTables).where(eq(diningTables.id, tableId)).get()!;
      const hall = tx.select().from(halls).where(eq(halls.id, updated.hallId)).get();
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'TABLE_ARCHIVED',
          entityType: 'dining_table',
          entityId: tableId,
          detailsJson: JSON.stringify({ tableNumber: updated.tableNumber }),
          createdAt: now
        })
        .run();
      return mapTable(updated, hall?.name);
    });
  }
}
