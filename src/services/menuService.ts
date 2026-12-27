import { z } from 'zod';
import type { MenuRepository } from '@/database/repositories/menuRepository';
import type { MenuCategory, MenuProduct } from '@/types/models';
import { saveCategorySchema, saveProductSchema } from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class MenuService {
  constructor(
    private readonly menuRepo: MenuRepository,
    private readonly logger: AppLogger
  ) {}

  listCategories(includeArchived = false): MenuCategory[] {
    return this.menuRepo.listCategories(includeArchived);
  }

  saveCategory(rawInput: unknown): MenuCategory {
    const parsed = saveCategorySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid category data.',
        parsed.error.flatten()
      );
    }
    const saved = this.menuRepo.saveCategory(parsed.data);
    this.logger.info('MenuService', 'Saved category', { id: saved.id, name: saved.name });
    return saved;
  }

  archiveCategory(categoryId: unknown, restore = false): MenuCategory {
    const id = z.string().uuid('Valid category ID is required.').parse(categoryId);
    const saved = this.menuRepo.archiveCategory(id, restore);
    this.logger.info('MenuService', restore ? 'Restored category' : 'Archived category', {
      id: saved.id
    });
    return saved;
  }

  listProducts(includeArchived = false): MenuProduct[] {
    return this.menuRepo.listProducts(includeArchived);
  }

  saveProduct(rawInput: unknown): MenuProduct {
    const parsed = saveProductSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid product data.',
        parsed.error.flatten()
      );
    }
    const saved = this.menuRepo.saveProduct(parsed.data);
    this.logger.info('MenuService', 'Saved product', {
      id: saved.id,
      name: saved.name,
      pricePaise: saved.pricePaise
    });
    return saved;
  }

  toggleAvailability(productId: unknown, isAvailable: unknown): MenuProduct {
    const id = z.string().uuid('Valid product ID is required.').parse(productId);
    const available = z.boolean().parse(isAvailable);
    return this.menuRepo.toggleAvailability(id, available);
  }

  archiveProduct(productId: unknown, restore = false): MenuProduct {
    const id = z.string().uuid('Valid product ID is required.').parse(productId);
    const saved = this.menuRepo.archiveProduct(id, restore);
    this.logger.info('MenuService', restore ? 'Restored product' : 'Archived product', {
      id: saved.id
    });
    return saved;
  }
}
