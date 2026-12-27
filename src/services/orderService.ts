import { z } from 'zod';
import type { OrderRepository } from '@/database/repositories/orderRepository';
import type { DashboardPosSummary, Order, PaymentRecord } from '@/types/models';
import {
  cancelOrderSchema,
  listOrdersFilterSchema,
  recordOrderPaymentSchema,
  refundOrderSchema,
  saveOrderSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

const orderStatusSchema = z.enum([
  'draft',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled'
]);

export class OrderService {
  constructor(
    private readonly orderRepo: OrderRepository,
    private readonly logger: AppLogger
  ) {}

  listOrders(rawFilter?: unknown): Order[] {
    const parsed = listOrdersFilterSchema.parse(rawFilter);
    return this.orderRepo.listOrders(parsed);
  }

  getOrderById(orderId: unknown): Order {
    const id = z.string().uuid('Valid order ID is required.').parse(orderId);
    return this.orderRepo.getOrderById(id);
  }

  saveOrder(rawInput: unknown): Order {
    const parsed = saveOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid order payload.',
        parsed.error.flatten()
      );
    }
    const order = this.orderRepo.saveOrder(parsed.data);
    this.logger.info('OrderService', 'Saved order', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      totalPaise: order.totalPaise
    });
    return order;
  }

  recordPayment(rawInput: unknown): {
    order: Order;
    payment: PaymentRecord | null;
    deduplicated: boolean;
  } {
    const parsed = recordOrderPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid payment payload.',
        parsed.error.flatten()
      );
    }
    const res = this.orderRepo.recordOrderPayment(parsed.data);
    this.logger.info('OrderService', 'Recorded order payment', {
      orderId: res.order.id,
      orderNumber: res.order.orderNumber,
      paymentStatus: res.order.paymentStatus,
      duePaise: res.order.duePaise,
      deduplicated: res.deduplicated
    });
    return res;
  }

  updateStatus(orderId: unknown, nextStatus: unknown): Order {
    const id = z.string().uuid('Valid order ID is required.').parse(orderId);
    const status = orderStatusSchema.parse(nextStatus);
    const updated = this.orderRepo.updateOrderStatus(id, status);
    this.logger.info('OrderService', 'Updated order status', {
      orderId: updated.id,
      status: updated.status
    });
    return updated;
  }

  transferTable(orderId: unknown, targetTableId: unknown): Order {
    const id = z.string().uuid('Valid order ID is required.').parse(orderId);
    const targetId = z.string().uuid('Valid target table ID is required.').parse(targetTableId);
    const updated = this.orderRepo.transferTable(id, targetId);
    this.logger.info('OrderService', 'Transferred table order', {
      orderId: updated.id,
      tableId: updated.tableId
    });
    return updated;
  }

  mergeTables(sourceOrderId: unknown, targetOrderId: unknown): Order {
    const src = z.string().uuid('Valid source order ID is required.').parse(sourceOrderId);
    const tgt = z.string().uuid('Valid target order ID is required.').parse(targetOrderId);
    const merged = this.orderRepo.mergeTables(src, tgt);
    this.logger.info('OrderService', 'Merged table orders', {
      sourceOrderId: src,
      targetOrderId: tgt
    });
    return merged;
  }

  cancelOrder(rawInput: unknown): Order {
    const parsed = cancelOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid cancellation data.',
        parsed.error.flatten()
      );
    }
    const cancelled = this.orderRepo.cancelOrder(parsed.data);
    this.logger.warn('OrderService', 'Cancelled order', {
      orderId: cancelled.id,
      orderNumber: cancelled.orderNumber,
      reason: cancelled.cancellationReason
    });
    return cancelled;
  }

  refundOrder(rawInput: unknown): { order: Order; payment: PaymentRecord } {
    const parsed = refundOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid refund request.',
        parsed.error.flatten()
      );
    }
    const refunded = this.orderRepo.refundOrder(parsed.data);
    this.logger.warn('OrderService', 'Refunded order', {
      orderId: refunded.order.id,
      amountPaise: refunded.payment.amountPaise
    });
    return refunded;
  }

  getDashboardSummary(): DashboardPosSummary {
    return this.orderRepo.getDashboardSummary();
  }
}
