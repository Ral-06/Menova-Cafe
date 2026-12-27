import { z } from 'zod';
import type { InventoryRepository } from '@/database/repositories/inventoryRepository';
import type { Ingredient, Recipe, StockMovement } from '@/types/models';
import {
  recordStockAdjustmentSchema,
  saveIngredientSchema,
  saveRecipeSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

export class InventoryService {
  constructor(
    private readonly inventoryRepo: InventoryRepository,
    private readonly logger: AppLogger
  ) {}

  listIngredients(includeArchived = false): Ingredient[] {
    return this.inventoryRepo.listIngredients(includeArchived);
  }

  saveIngredient(rawInput: unknown): Ingredient {
    const parsed = saveIngredientSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid ingredient details.',
        parsed.error.flatten()
      );
    }
    const saved = this.inventoryRepo.saveIngredient(parsed.data);
    this.logger.info('InventoryService', 'Saved ingredient', {
      id: saved.id,
      name: saved.name,
      unit: saved.unit
    });
    return saved;
  }

  archiveIngredient(ingredientId: unknown, restore = false): Ingredient {
    const id = z.string().uuid('Valid ingredient ID is required.').parse(ingredientId);
    const saved = this.inventoryRepo.archiveIngredient(id, restore);
    this.logger.info('InventoryService', restore ? 'Restored ingredient' : 'Archived ingredient', {
      id: saved.id
    });
    return saved;
  }

  adjustStock(rawInput: unknown): { ingredient: Ingredient; movement: StockMovement } {
    const parsed = recordStockAdjustmentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid stock adjustment request.',
        parsed.error.flatten()
      );
    }
    const res = this.inventoryRepo.adjustStock(parsed.data);
    this.logger.info('InventoryService', 'Recorded stock adjustment', {
      ingredientId: res.ingredient.id,
      type: res.movement.movementType,
      deltaMilli: res.movement.quantityDeltaMilli,
      balanceAfterMilli: res.ingredient.currentStockMilli
    });
    return res;
  }

  listMovements(ingredientId?: unknown, limit = 150): StockMovement[] {
    const id =
      typeof ingredientId === 'string' && ingredientId.length > 0
        ? z.string().uuid('Valid ingredient ID is required.').parse(ingredientId)
        : undefined;
    const safeLimit = z.number().int().min(1).max(500).parse(limit);
    return this.inventoryRepo.listMovements(id, safeLimit);
  }

  listRecipes(includeInactive = false): Recipe[] {
    return this.inventoryRepo.listRecipes(includeInactive);
  }

  saveRecipe(rawInput: unknown): Recipe {
    const parsed = saveRecipeSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid recipe payload.',
        parsed.error.flatten()
      );
    }
    const saved = this.inventoryRepo.saveRecipe(parsed.data);
    this.logger.info('InventoryService', 'Saved recipe', {
      recipeId: saved.id,
      productId: saved.productId,
      version: saved.version
    });
    return saved;
  }

  deactivateRecipe(recipeId: unknown): Recipe {
    const id = z.string().uuid('Valid recipe ID is required.').parse(recipeId);
    const saved = this.inventoryRepo.deactivateRecipe(id);
    this.logger.info('InventoryService', 'Deactivated recipe', { recipeId: saved.id });
    return saved;
  }
}
