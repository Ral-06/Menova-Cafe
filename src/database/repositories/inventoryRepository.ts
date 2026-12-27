import { randomUUID } from 'node:crypto';
import { asc, desc, eq, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  ingredients,
  orderItems,
  orders,
  products,
  productVariants,
  recipeItems,
  recipes,
  settings,
  stockMovements,
  type IngredientRow,
  type RecipeItemRow,
  type RecipeRow,
  type StockMovementRow
} from '../schema';
import type {
  Ingredient,
  Recipe,
  RecipeItem,
  StockMovement,
  StockMovementType
} from '@/types/models';
import type {
  RecordStockAdjustmentInput,
  SaveIngredientInput,
  SaveRecipeInput
} from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';
import { calculateCostFromMilliPaise, formatMilliQuantity } from '@/utils/quantity';
import type { DbTx } from './orderMath';

export function mapIngredientRow(row: IngredientRow): Ingredient {
  const valuationPaise =
    row.currentStockMilli > 0
      ? calculateCostFromMilliPaise(row.currentStockMilli, row.costPerUnitPaise)
      : 0;
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    currentStockMilli: row.currentStockMilli,
    minStockMilli: row.minStockMilli,
    costPerUnitPaise: row.costPerUnitPaise,
    valuationPaise,
    isLowStock: row.isActive === 1 && row.archivedAt === null && row.currentStockMilli <= row.minStockMilli,
    isActive: row.isActive === 1,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapMovementRow(
  row: StockMovementRow,
  ingredientInfo?: { name: string; unit: string }
): StockMovement {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    ingredientId: row.ingredientId,
    ingredientName: ingredientInfo?.name ?? 'Unknown Ingredient',
    unit: ingredientInfo?.unit ?? '',
    movementType: row.movementType as StockMovementType,
    quantityDeltaMilli: row.quantityDeltaMilli,
    balanceAfterMilli: row.balanceAfterMilli,
    unitCostPaise: row.unitCostPaise,
    referenceType: row.referenceType,
    referenceId: row.referenceId ?? null,
    reason: row.reason,
    actorName: row.actorName,
    createdAt: row.createdAt
  };
}

export function isNegativeStockAllowedInTx(tx: DbTx): boolean {
  const row = tx
    .select()
    .from(settings)
    .where(eq(settings.key, 'business.allow_negative_stock'))
    .get();
  return row?.value === 'true';
}

export function applyStockMovementInTx(
  tx: DbTx,
  params: {
    ingredientId: string;
    idempotencyKey: string;
    movementType: StockMovementType;
    quantityDeltaMilli: number;
    unitCostPaise?: number;
    referenceType: string;
    referenceId?: string | null;
    reason: string;
    actorName?: string;
    now: string;
    updateCostPerUnit?: boolean;
  }
): { ingredient: Ingredient; movement: StockMovement; deduplicated: boolean } {
  const existingMove = tx
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.idempotencyKey, params.idempotencyKey))
    .get();

  if (existingMove) {
    const ing = tx
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, existingMove.ingredientId))
      .get()!;
    return {
      ingredient: mapIngredientRow(ing),
      movement: mapMovementRow(existingMove, { name: ing.name, unit: ing.unit }),
      deduplicated: true
    };
  }

  const ing = tx
    .select()
    .from(ingredients)
    .where(eq(ingredients.id, params.ingredientId))
    .get();
  if (!ing) {
    throw new DomainValidationError('Ingredient not found.');
  }

  const nextStockMilli = ing.currentStockMilli + params.quantityDeltaMilli;
  if (params.quantityDeltaMilli < 0 && nextStockMilli < 0 && !isNegativeStockAllowedInTx(tx)) {
    throw new DomainValidationError(
      `Insufficient stock for "${ing.name}": available ${formatMilliQuantity(
        ing.currentStockMilli,
        ing.unit
      )}, required ${formatMilliQuantity(Math.abs(params.quantityDeltaMilli), ing.unit)}.`
    );
  }

  let nextCostPaise = ing.costPerUnitPaise;
  if (params.updateCostPerUnit && params.unitCostPaise !== undefined && params.quantityDeltaMilli > 0) {
    if (ing.currentStockMilli <= 0) {
      nextCostPaise = params.unitCostPaise;
    } else if (nextStockMilli > 0) {
      const oldVal = calculateCostFromMilliPaise(ing.currentStockMilli, ing.costPerUnitPaise);
      const addedVal = calculateCostFromMilliPaise(params.quantityDeltaMilli, params.unitCostPaise);
      nextCostPaise = Math.round(((oldVal + addedVal) * 1000) / nextStockMilli);
    }
  }

  tx.update(ingredients)
    .set({
      currentStockMilli: nextStockMilli,
      costPerUnitPaise: nextCostPaise,
      updatedAt: params.now
    })
    .where(eq(ingredients.id, ing.id))
    .run();

  const moveId = randomUUID();
  const unitCost = params.unitCostPaise ?? ing.costPerUnitPaise;
  tx.insert(stockMovements)
    .values({
      id: moveId,
      idempotencyKey: params.idempotencyKey,
      ingredientId: ing.id,
      movementType: params.movementType,
      quantityDeltaMilli: params.quantityDeltaMilli,
      balanceAfterMilli: nextStockMilli,
      unitCostPaise: unitCost,
      referenceType: params.referenceType,
      referenceId: params.referenceId ?? null,
      reason: params.reason,
      actorName: params.actorName ?? 'Operator',
      createdAt: params.now
    })
    .run();

  const updatedIng = tx.select().from(ingredients).where(eq(ingredients.id, ing.id)).get()!;
  const savedMove = tx.select().from(stockMovements).where(eq(stockMovements.id, moveId)).get()!;

  return {
    ingredient: mapIngredientRow(updatedIng),
    movement: mapMovementRow(savedMove, { name: updatedIng.name, unit: updatedIng.unit }),
    deduplicated: false
  };
}

/**
 * Deducts recipe ingredients once when an order completes.
 * Uses deterministic per-order-per-ingredient idempotency keys to prevent duplicate deductions.
 */
export function deductRecipeStockForOrderInTx(
  tx: DbTx,
  orderId: string,
  now: string,
  actorName = 'POS'
): void {
  const orderRow = tx.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!orderRow) return;

  const items = tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).all();
  if (items.length === 0) return;

  const activeRecipes = tx
    .select()
    .from(recipes)
    .where(eq(recipes.isActive, 1))
    .all();

  if (activeRecipes.length === 0) return;

  const allRecipeItems = tx.select().from(recipeItems).all();
  const itemsByRecipe = new Map<string, RecipeItemRow[]>();
  for (const ri of allRecipeItems) {
    const list = itemsByRecipe.get(ri.recipeId) ?? [];
    list.push(ri);
    itemsByRecipe.set(ri.recipeId, list);
  }

  const requiredByIngredient = new Map<string, number>();

  for (const oi of items) {
    const matchingRecipe =
      (oi.variantId
        ? activeRecipes.find(
            (r) => r.productId === oi.productId && r.variantId === oi.variantId
          )
        : undefined) ??
      activeRecipes.find((r) => r.productId === oi.productId && r.variantId === null);

    if (!matchingRecipe) continue;

    const rItems = itemsByRecipe.get(matchingRecipe.id) ?? [];
    for (const ri of rItems) {
      const totalMilli = ri.quantityMilli * oi.quantity;
      requiredByIngredient.set(
        ri.ingredientId,
        (requiredByIngredient.get(ri.ingredientId) ?? 0) + totalMilli
      );
    }
  }

  for (const [ingredientId, qtyMilli] of requiredByIngredient.entries()) {
    if (qtyMilli <= 0) continue;
    applyStockMovementInTx(tx, {
      ingredientId,
      idempotencyKey: `order-deduct:${orderId}:${ingredientId}`,
      movementType: 'order_deduction',
      quantityDeltaMilli: -qtyMilli,
      referenceType: 'order',
      referenceId: orderId,
      reason: `Recipe consumption for ${orderRow.billNumber ?? orderRow.orderNumber}`,
      actorName,
      now
    });
  }
}

/**
 * Restores recipe ingredients on full order refund if stock was previously deducted for that order.
 * Idempotent via `order-restore:${orderId}:${ingredientId}`.
 */
export function restoreRecipeStockForOrderInTx(
  tx: DbTx,
  orderId: string,
  reason: string,
  now: string,
  actorName = 'Operator'
): void {
  const orderRow = tx.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!orderRow) return;

  const deductions = tx
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.referenceId, orderId))
    .all()
    .filter((m) => m.referenceType === 'order' && m.movementType === 'order_deduction');

  for (const ded of deductions) {
    const restoreQty = Math.abs(ded.quantityDeltaMilli);
    if (restoreQty <= 0) continue;
    applyStockMovementInTx(tx, {
      ingredientId: ded.ingredientId,
      idempotencyKey: `order-restore:${orderId}:${ded.ingredientId}`,
      movementType: 'order_restoration',
      quantityDeltaMilli: restoreQty,
      unitCostPaise: ded.unitCostPaise,
      referenceType: 'order',
      referenceId: orderId,
      reason: `Stock restored on refund of ${orderRow.billNumber ?? orderRow.orderNumber}: ${reason}`,
      actorName,
      now
    });
  }
}

export class InventoryRepository {
  constructor(private readonly db: MenovaDb) {}

  listIngredients(includeArchived = false): Ingredient[] {
    const query = this.db.select().from(ingredients).orderBy(asc(ingredients.name));
    const rows = includeArchived
      ? query.all()
      : query.where(isNull(ingredients.archivedAt)).all();
    return rows.map(mapIngredientRow);
  }

  saveIngredient(input: SaveIngredientInput, actorName = 'Operator'): Ingredient {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const duplicates = tx
        .select()
        .from(ingredients)
        .all()
        .filter(
          (i) =>
            i.archivedAt === null &&
            i.id !== input.id &&
            i.name.trim().toLowerCase() === input.name.trim().toLowerCase()
        );
      if (duplicates.length > 0) {
        throw new DomainValidationError(`Ingredient "${input.name}" already exists.`);
      }

      if (input.id) {
        const existing = tx
          .select()
          .from(ingredients)
          .where(eq(ingredients.id, input.id))
          .get();
        if (!existing) {
          throw new DomainValidationError('Ingredient not found.');
        }

        // Never overwrite currentStockMilli silently on profile edit!
        tx.update(ingredients)
          .set({
            name: input.name,
            sku: input.sku ?? '',
            unit: input.unit,
            minStockMilli: input.minStockMilli ?? 0,
            costPerUnitPaise: input.costPerUnitPaise ?? existing.costPerUnitPaise,
            isActive: input.isActive === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(ingredients.id, input.id))
          .run();

        const updated = tx
          .select()
          .from(ingredients)
          .where(eq(ingredients.id, input.id))
          .get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'INGREDIENT_UPDATED',
            entityType: 'ingredient',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name, unit: updated.unit }),
            createdAt: now
          })
          .run();
        return mapIngredientRow(updated);
      }

      const id = randomUUID();
      const openingMilli = input.openingStockMilli ?? 0;
      tx.insert(ingredients)
        .values({
          id,
          name: input.name,
          sku: input.sku ?? '',
          unit: input.unit,
          currentStockMilli: 0,
          minStockMilli: input.minStockMilli ?? 0,
          costPerUnitPaise: input.costPerUnitPaise ?? 0,
          isActive: input.isActive === false ? 0 : 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      if (openingMilli > 0) {
        applyStockMovementInTx(tx, {
          ingredientId: id,
          idempotencyKey: `opening:${id}`,
          movementType: 'opening_stock',
          quantityDeltaMilli: openingMilli,
          unitCostPaise: input.costPerUnitPaise ?? 0,
          referenceType: 'manual',
          referenceId: id,
          reason: 'Opening stock recorded on creation',
          actorName,
          now
        });
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'INGREDIENT_CREATED',
          entityType: 'ingredient',
          entityId: id,
          detailsJson: JSON.stringify({
            name: input.name,
            unit: input.unit,
            openingStockMilli: openingMilli
          }),
          createdAt: now
        })
        .run();

      const created = tx.select().from(ingredients).where(eq(ingredients.id, id)).get()!;
      return mapIngredientRow(created);
    });
  }

  archiveIngredient(ingredientId: string, restore = false, actorName = 'Operator'): Ingredient {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(ingredients)
        .where(eq(ingredients.id, ingredientId))
        .get();
      if (!existing) {
        throw new DomainValidationError('Ingredient not found.');
      }
      tx.update(ingredients)
        .set({ archivedAt: restore ? null : now, updatedAt: now })
        .where(eq(ingredients.id, ingredientId))
        .run();
      const updated = tx
        .select()
        .from(ingredients)
        .where(eq(ingredients.id, ingredientId))
        .get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: restore ? 'INGREDIENT_RESTORED' : 'INGREDIENT_ARCHIVED',
          entityType: 'ingredient',
          entityId: ingredientId,
          detailsJson: JSON.stringify({ name: updated.name }),
          createdAt: now
        })
        .run();
      return mapIngredientRow(updated);
    });
  }

  adjustStock(
    input: RecordStockAdjustmentInput,
    actorName = 'Operator'
  ): { ingredient: Ingredient; movement: StockMovement } {
    const now = new Date().toISOString();
    const isAddition = input.movementType === 'adjustment_in';
    const deltaMilli = isAddition ? input.quantityMilli : -input.quantityMilli;

    return this.db.transaction((tx) => {
      const res = applyStockMovementInTx(tx, {
        ingredientId: input.ingredientId,
        idempotencyKey: input.idempotencyKey,
        movementType: input.movementType,
        quantityDeltaMilli: deltaMilli,
        unitCostPaise: input.unitCostPaise,
        referenceType: 'manual',
        referenceId: input.ingredientId,
        reason: input.reason,
        actorName,
        now,
        updateCostPerUnit: isAddition && input.unitCostPaise !== undefined
      });

      if (!res.deduplicated) {
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'STOCK_ADJUSTED',
            entityType: 'ingredient',
            entityId: input.ingredientId,
            detailsJson: JSON.stringify({
              movementType: input.movementType,
              quantityDeltaMilli: deltaMilli,
              balanceAfterMilli: res.ingredient.currentStockMilli,
              reason: input.reason
            }),
            createdAt: now
          })
          .run();
      }

      return { ingredient: res.ingredient, movement: res.movement };
    });
  }

  listMovements(ingredientId?: string, limit = 150): StockMovement[] {
    const ingRows = this.db.select().from(ingredients).all();
    const ingMap = new Map(ingRows.map((i) => [i.id, { name: i.name, unit: i.unit }]));

    const query = this.db
      .select()
      .from(stockMovements)
      .orderBy(desc(stockMovements.createdAt))
      .limit(limit);

    const rows = ingredientId
      ? this.db
          .select()
          .from(stockMovements)
          .where(eq(stockMovements.ingredientId, ingredientId))
          .orderBy(desc(stockMovements.createdAt))
          .limit(limit)
          .all()
      : query.all();

    return rows.map((r) => mapMovementRow(r, ingMap.get(r.ingredientId)));
  }

  private hydrateRecipes(rows: RecipeRow[]): Recipe[] {
    if (rows.length === 0) return [];
    const prodMap = new Map(this.db.select().from(products).all().map((p) => [p.id, p]));
    const varMap = new Map(this.db.select().from(productVariants).all().map((v) => [v.id, v]));
    const ingMap = new Map(this.db.select().from(ingredients).all().map((i) => [i.id, i]));
    const allItems = this.db.select().from(recipeItems).all();

    const itemsByRecipe = new Map<string, RecipeItem[]>();
    for (const ri of allItems) {
      const ing = ingMap.get(ri.ingredientId);
      const costPerUnit = ing?.costPerUnitPaise ?? 0;
      const lineCostPaise = calculateCostFromMilliPaise(ri.quantityMilli, costPerUnit);
      const list = itemsByRecipe.get(ri.recipeId) ?? [];
      list.push({
        id: ri.id,
        recipeId: ri.recipeId,
        ingredientId: ri.ingredientId,
        ingredientName: ing?.name ?? 'Unknown',
        unit: ri.unit,
        quantityMilli: ri.quantityMilli,
        ingredientCostPerUnitPaise: costPerUnit,
        lineCostPaise,
        createdAt: ri.createdAt
      });
      itemsByRecipe.set(ri.recipeId, list);
    }

    return rows.map((r) => {
      const items = itemsByRecipe.get(r.id) ?? [];
      const totalCostPaise = items.reduce((sum, i) => sum + i.lineCostPaise, 0);
      return {
        id: r.id,
        productId: r.productId,
        productName: prodMap.get(r.productId)?.name ?? 'Unknown Product',
        variantId: r.variantId ?? null,
        variantName: r.variantId ? varMap.get(r.variantId)?.name ?? '' : '',
        version: r.version,
        effectiveFrom: r.effectiveFrom,
        notes: r.notes,
        isActive: r.isActive === 1,
        totalCostPaise,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        items
      };
    });
  }

  listRecipes(includeInactive = false): Recipe[] {
    const rows = this.db
      .select()
      .from(recipes)
      .orderBy(desc(recipes.isActive), desc(recipes.updatedAt))
      .all()
      .filter((r) => includeInactive || r.isActive === 1);
    return this.hydrateRecipes(rows);
  }

  saveRecipe(input: SaveRecipeInput, actorName = 'Operator'): Recipe {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const prod = tx.select().from(products).where(eq(products.id, input.productId)).get();
      if (!prod) {
        throw new DomainValidationError('Selected menu product does not exist.');
      }

      if (input.variantId) {
        const variant = tx
          .select()
          .from(productVariants)
          .where(eq(productVariants.id, input.variantId))
          .get();
        if (!variant || variant.productId !== prod.id) {
          throw new DomainValidationError('Selected variant does not belong to this product.');
        }
      }

      // Check duplicate ingredient rows in same recipe
      const seenIng = new Set<string>();
      const resolvedItems: Array<{ ingredientId: string; quantityMilli: number; unit: string }> = [];
      for (const item of input.items) {
        if (seenIng.has(item.ingredientId)) {
          throw new DomainValidationError('Duplicate ingredient in recipe; combine quantities on one line.');
        }
        seenIng.add(item.ingredientId);
        const ing = tx
          .select()
          .from(ingredients)
          .where(eq(ingredients.id, item.ingredientId))
          .get();
        if (!ing || ing.archivedAt !== null) {
          throw new DomainValidationError('One of the recipe ingredients does not exist or is archived.');
        }
        resolvedItems.push({
          ingredientId: ing.id,
          quantityMilli: item.quantityMilli,
          unit: ing.unit
        });
      }

      // Version history: deactivate prior active recipe(s) for same (productId, variantId)
      const existingVersions = tx
        .select()
        .from(recipes)
        .where(eq(recipes.productId, input.productId))
        .all()
        .filter((r) => (r.variantId ?? null) === (input.variantId ?? null));

      let maxVersion = 0;
      for (const old of existingVersions) {
        if (old.version > maxVersion) maxVersion = old.version;
        if (old.isActive === 1) {
          tx.update(recipes)
            .set({ isActive: 0, updatedAt: now })
            .where(eq(recipes.id, old.id))
            .run();
        }
      }

      const recipeId = randomUUID();
      const nextVersion = maxVersion + 1;
      tx.insert(recipes)
        .values({
          id: recipeId,
          productId: input.productId,
          variantId: input.variantId ?? null,
          version: nextVersion,
          effectiveFrom: input.effectiveFrom || now,
          notes: input.notes ?? '',
          isActive: 1,
          createdAt: now,
          updatedAt: now
        })
        .run();

      for (const item of resolvedItems) {
        tx.insert(recipeItems)
          .values({
            id: randomUUID(),
            recipeId,
            ingredientId: item.ingredientId,
            quantityMilli: item.quantityMilli,
            unit: item.unit,
            createdAt: now
          })
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'RECIPE_SAVED',
          entityType: 'recipe',
          entityId: recipeId,
          detailsJson: JSON.stringify({
            productId: input.productId,
            variantId: input.variantId ?? null,
            version: nextVersion
          }),
          createdAt: now
        })
        .run();

      const savedRow = tx.select().from(recipes).where(eq(recipes.id, recipeId)).get()!;
      return this.hydrateRecipes([savedRow])[0]!;
    });
  }

  deactivateRecipe(recipeId: string, actorName = 'Operator'): Recipe {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const row = tx.select().from(recipes).where(eq(recipes.id, recipeId)).get();
      if (!row) {
        throw new DomainValidationError('Recipe not found.');
      }
      tx.update(recipes)
        .set({ isActive: 0, updatedAt: now })
        .where(eq(recipes.id, recipeId))
        .run();
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'RECIPE_DEACTIVATED',
          entityType: 'recipe',
          entityId: recipeId,
          detailsJson: JSON.stringify({ productId: row.productId, version: row.version }),
          createdAt: now
        })
        .run();
      const updated = tx.select().from(recipes).where(eq(recipes.id, recipeId)).get()!;
      return this.hydrateRecipes([updated])[0]!;
    });
  }
}
