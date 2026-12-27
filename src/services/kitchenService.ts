import { z } from 'zod';
import type { KitchenRepository } from '@/database/repositories/kitchenRepository';
import type { KitchenTicket } from '@/types/models';
import {
  cancelKitchenTicketItemSchema,
  cancelKitchenTicketSchema,
  createKitchenTicketSchema,
  listKitchenTicketsFilterSchema,
  updateKitchenStatusSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class KitchenService {
  constructor(
    private readonly kitchenRepo: KitchenRepository,
    private readonly logger: AppLogger
  ) {}

  listTickets(rawFilter?: unknown): KitchenTicket[] {
    const parsed = listKitchenTicketsFilterSchema.parse(rawFilter);
    return this.kitchenRepo.listTickets(parsed);
  }

  getByOrder(orderId: unknown): KitchenTicket[] {
    const id = z.string().uuid('Valid order ID is required.').parse(orderId);
    return this.kitchenRepo.getByOrder(id);
  }

  createTicket(rawInput: unknown): { ticket: KitchenTicket | null; deduplicated: boolean } {
    const parsed = createKitchenTicketSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid kitchen ticket request.',
        parsed.error.flatten()
      );
    }
    const result = this.kitchenRepo.createTicket(parsed.data);
    if (result.ticket && !result.deduplicated) {
      this.logger.info('KitchenService', 'Created kitchen ticket', {
        ticketId: result.ticket.id,
        ticketNumber: result.ticket.ticketNumber,
        orderId: result.ticket.orderId
      });
    }
    return result;
  }

  updateStatus(rawInput: unknown): KitchenTicket {
    const parsed = updateKitchenStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid kitchen status update.',
        parsed.error.flatten()
      );
    }
    const updated = this.kitchenRepo.updateStatus(parsed.data);
    this.logger.info('KitchenService', 'Updated kitchen ticket status', {
      ticketId: updated.id,
      ticketNumber: updated.ticketNumber,
      status: updated.status
    });
    return updated;
  }

  cancelTicket(rawInput: unknown): KitchenTicket {
    const parsed = cancelKitchenTicketSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid kitchen cancellation request.',
        parsed.error.flatten()
      );
    }
    const cancelled = this.kitchenRepo.cancelTicket(parsed.data);
    this.logger.warn('KitchenService', 'Cancelled kitchen ticket', {
      ticketId: cancelled.id,
      ticketNumber: cancelled.ticketNumber,
      reason: cancelled.cancellationReason
    });
    return cancelled;
  }

  cancelTicketItem(rawInput: unknown): { ticket: KitchenTicket; orderUpdated: boolean } {
    const parsed = cancelKitchenTicketItemSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid item cancellation request.',
        parsed.error.flatten()
      );
    }
    const res = this.kitchenRepo.cancelTicketItem(parsed.data);
    this.logger.warn('KitchenService', 'Cancelled kitchen ticket item', {
      ticketId: res.ticket.id,
      ticketNumber: res.ticket.ticketNumber,
      orderUpdated: res.orderUpdated
    });
    return res;
  }

  recordReprint(ticketId: unknown): KitchenTicket {
    const id = z.string().uuid('Valid ticket ID is required.').parse(ticketId);
    const updated = this.kitchenRepo.recordReprint(id);
    this.logger.info('KitchenService', 'Recorded kitchen ticket reprint', {
      ticketId: updated.id,
      reprintCount: updated.reprintCount
    });
    return updated;
  }
}
