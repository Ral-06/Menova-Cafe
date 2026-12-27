import { z } from 'zod';
import type { TableRepository } from '@/database/repositories/tableRepository';
import type { DiningTable, Hall } from '@/types/models';
import { saveHallSchema, saveTableSchema, tableStatusSchema } from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class TableService {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly logger: AppLogger
  ) {}

  listHalls(includeArchived = false): Hall[] {
    return this.tableRepo.listHalls(includeArchived);
  }

  saveHall(rawInput: unknown): Hall {
    const parsed = saveHallSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid hall data.',
        parsed.error.flatten()
      );
    }
    const saved = this.tableRepo.saveHall(parsed.data);
    this.logger.info('TableService', 'Saved hall', { id: saved.id, name: saved.name });
    return saved;
  }

  archiveHall(hallId: unknown): Hall {
    const id = z.string().uuid('Valid hall ID is required.').parse(hallId);
    const saved = this.tableRepo.archiveHall(id);
    this.logger.info('TableService', 'Archived hall', { id: saved.id });
    return saved;
  }

  listTables(includeArchived = false): DiningTable[] {
    return this.tableRepo.listTables(includeArchived);
  }

  saveTable(rawInput: unknown): DiningTable {
    const parsed = saveTableSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid dining table data.',
        parsed.error.flatten()
      );
    }
    const saved = this.tableRepo.saveTable(parsed.data);
    this.logger.info('TableService', 'Saved dining table', {
      id: saved.id,
      tableNumber: saved.tableNumber
    });
    return saved;
  }

  setTableStatus(tableId: unknown, status: unknown): DiningTable {
    const id = z.string().uuid('Valid table ID is required.').parse(tableId);
    const parsedStatus = tableStatusSchema.parse(status);
    return this.tableRepo.setTableStatus(id, parsedStatus);
  }

  closeTable(tableId: unknown): DiningTable {
    const id = z.string().uuid('Valid table ID is required.').parse(tableId);
    const saved = this.tableRepo.closeTable(id);
    this.logger.info('TableService', 'Closed dining table', { id: saved.id });
    return saved;
  }

  archiveTable(tableId: unknown): DiningTable {
    const id = z.string().uuid('Valid table ID is required.').parse(tableId);
    const saved = this.tableRepo.archiveTable(id);
    this.logger.info('TableService', 'Archived dining table', { id: saved.id });
    return saved;
  }
}
