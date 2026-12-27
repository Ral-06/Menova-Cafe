import { z } from 'zod';
import type { PurchaseRepository } from '@/database/repositories/purchaseRepository';
import type { Purchase, Supplier, SupplierPayment } from '@/types/models';
import {
  listPurchasesFilterSchema,
  recordSupplierPaymentSchema,
  reversePurchaseSchema,
  savePurchaseSchema,
  saveSupplierSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class PurchaseService {
  constructor(
    private readonly purchaseRepo: PurchaseRepository,
    private readonly logger: AppLogger
  ) {}

  listSuppliers(search = '', onlyWithDues = false): Supplier[] {
    return this.purchaseRepo.listSuppliers(search, onlyWithDues);
  }

  saveSupplier(rawInput: unknown): Supplier {
    const parsed = saveSupplierSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid supplier details.',
        parsed.error.flatten()
      );
    }
    const saved = this.purchaseRepo.saveSupplier(parsed.data);
    this.logger.info('PurchaseService', 'Saved supplier', { id: saved.id, name: saved.name });
    return saved;
  }

  getSupplierDetails(supplierId: unknown): {
    supplier: Supplier;
    purchases: Purchase[];
    payments: SupplierPayment[];
  } {
    const id = z.string().uuid('Valid supplier ID is required.').parse(supplierId);
    return this.purchaseRepo.getSupplierDetails(id);
  }

  recordSupplierPayment(rawInput: unknown): {
    supplier: Supplier;
    payment: SupplierPayment;
    deduplicated: boolean;
  } {
    const parsed = recordSupplierPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid supplier payment payload.',
        parsed.error.flatten()
      );
    }
    const res = this.purchaseRepo.recordSupplierPayment(parsed.data);
    this.logger.info('PurchaseService', 'Recorded supplier payment', {
      supplierId: res.supplier.id,
      amountPaise: res.payment.amountPaise,
      deduplicated: res.deduplicated
    });
    return res;
  }

  listPurchases(rawFilter?: unknown): Purchase[] {
    const parsed = listPurchasesFilterSchema.parse(rawFilter);
    return this.purchaseRepo.listPurchases(parsed);
  }

  savePurchase(rawInput: unknown): Purchase {
    const parsed = savePurchaseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid purchase payload.',
        parsed.error.flatten()
      );
    }
    const saved = this.purchaseRepo.savePurchase(parsed.data);
    this.logger.info('PurchaseService', 'Saved purchase', {
      purchaseId: saved.id,
      purchaseNumber: saved.purchaseNumber,
      status: saved.status
    });
    return saved;
  }

  confirmPurchase(purchaseId: unknown): Purchase {
    const id = z.string().uuid('Valid purchase ID is required.').parse(purchaseId);
    const confirmed = this.purchaseRepo.confirmPurchase(id);
    this.logger.info('PurchaseService', 'Confirmed purchase & updated stock', {
      purchaseId: confirmed.id,
      purchaseNumber: confirmed.purchaseNumber
    });
    return confirmed;
  }

  reversePurchase(rawInput: unknown): Purchase {
    const parsed = reversePurchaseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid purchase reversal request.',
        parsed.error.flatten()
      );
    }
    const reversed = this.purchaseRepo.reversePurchase(parsed.data);
    this.logger.warn('PurchaseService', 'Reversed purchase', {
      purchaseId: reversed.id,
      purchaseNumber: reversed.purchaseNumber,
      reason: reversed.cancellationReason
    });
    return reversed;
  }
}
