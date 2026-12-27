import { z } from 'zod';
import type { CustomerRepository } from '@/database/repositories/customerRepository';
import type { Customer, CustomerLedgerEntry, PaymentRecord } from '@/types/models';
import { saveCustomerSchema, settleCustomerDueSchema } from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class CustomerService {
  constructor(
    private readonly customerRepo: CustomerRepository,
    private readonly logger: AppLogger
  ) {}

  list(search = '', onlyWithDues = false): Customer[] {
    return this.customerRepo.list(search, onlyWithDues);
  }

  save(rawInput: unknown): Customer {
    const parsed = saveCustomerSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid customer details.',
        parsed.error.flatten()
      );
    }
    const saved = this.customerRepo.save(parsed.data);
    this.logger.info('CustomerService', 'Saved customer', { id: saved.id, name: saved.name });
    return saved;
  }

  getLedger(customerId: unknown): {
    customer: Customer;
    entries: CustomerLedgerEntry[];
    payments: PaymentRecord[];
  } {
    const id = z.string().uuid('Valid customer ID is required.').parse(customerId);
    return this.customerRepo.getLedger(id);
  }

  settleDue(rawInput: unknown): { customer: Customer; payment: PaymentRecord } {
    const parsed = settleCustomerDueSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid due settlement payload.',
        parsed.error.flatten()
      );
    }
    const result = this.customerRepo.settleDue(parsed.data);
    this.logger.info('CustomerService', 'Settled customer due', {
      customerId: result.customer.id,
      amountPaise: result.payment.amountPaise,
      balanceAfterPaise: result.customer.outstandingBalancePaise
    });
    return result;
  }
}
