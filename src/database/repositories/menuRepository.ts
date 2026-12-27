import { randomUUID } from 'node:crypto';
import { asc, eq, isNull } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  categories,
  products,
  productVariants,
  type CategoryRow,
  type ProductRow,
  type ProductVariantRow
} from '../schema';
import type { MenuCategory, MenuProduct, ProductVariant } from '@/types/models';
import type { SaveCategoryInput, SaveProductInput } from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';

function mapCategory(row: CategoryRow): MenuCategory {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    isActive: row.isActive === 1,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapVariant(row: ProductVariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.productId,
    name: row.name,
    pricePaise: row.pricePaise,
    isDefault: row.isDefault === 1,
    isActive: row.isActive === 1,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapProduct(
  row: ProductRow,
  variants: ProductVariant[],
  categoryName?: string
): MenuProduct {
  return {
    id: row.id,
    categoryId: row.categoryId,
    categoryName,
    name: row.name,
    description: row.description,
    sku: row.sku,
    pricePaise: row.pricePaise,
    imageDataUrl: row.imageDataUrl ?? null,
    isAvailable: row.isAvailable === 1,
    isActive: row.isActive === 1,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    variants
  };
}

export class MenuRepository {
  constructor(private readonly db: MenovaDb) {}

  listCategories(includeArchived = false): MenuCategory[] {
    const query = this.db
      .select()
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    const rows = includeArchived
      ? query.all()
      : query.where(isNull(categories.archivedAt)).all();
    return rows.map(mapCategory);
  }

  saveCategory(input: SaveCategoryInput, actorName = 'Operator'): MenuCategory {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      if (input.id) {
        const existing = tx
          .select()
          .from(categories)
          .where(eq(categories.id, input.id))
          .get();
        if (!existing) {
          throw new DomainValidationError('Category not found.');
        }

        tx.update(categories)
          .set({
            name: input.name,
            description: input.description ?? '',
            sortOrder: input.sortOrder ?? 0,
            isActive: input.isActive === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(categories.id, input.id))
          .run();

        const updated = tx.select().from(categories).where(eq(categories.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName,
            action: 'CATEGORY_UPDATED',
            entityType: 'category',
            entityId: updated.id,
            detailsJson: JSON.stringify({ name: updated.name }),
            createdAt: now
          })
          .run();
        return mapCategory(updated);
      }

      const id = randomUUID();
      tx.insert(categories)
        .values({
          id,
          name: input.name,
          description: input.description ?? '',
          sortOrder: input.sortOrder ?? 0,
          isActive: input.isActive === false ? 0 : 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(categories).where(eq(categories.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'CATEGORY_CREATED',
          entityType: 'category',
          entityId: created.id,
          detailsJson: JSON.stringify({ name: created.name }),
          createdAt: now
        })
        .run();
      return mapCategory(created);
    });
  }

  archiveCategory(categoryId: string, restore = false, actorName = 'Operator'): MenuCategory {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(categories)
        .where(eq(categories.id, categoryId))
        .get();
      if (!existing) {
        throw new DomainValidationError('Category not found.');
      }

      if (!restore) {
        const activeProducts = tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.categoryId, categoryId))
          .all()
          .filter((p) => {
            const full = tx.select().from(products).where(eq(products.id, p.id)).get();
            return full && full.archivedAt === null;
          });
        if (activeProducts.length > 0) {
          throw new DomainValidationError(
            'Cannot archive a category that still has active products. Archive or reassign those products first.'
          );
        }
      }

      tx.update(categories)
        .set({
          archivedAt: restore ? null : now,
          updatedAt: now
        })
        .where(eq(categories.id, categoryId))
        .run();

      const updated = tx.select().from(categories).where(eq(categories.id, categoryId)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: restore ? 'CATEGORY_RESTORED' : 'CATEGORY_ARCHIVED',
          entityType: 'category',
          entityId: categoryId,
          detailsJson: JSON.stringify({ name: updated.name }),
          createdAt: now
        })
        .run();
      return mapCategory(updated);
    });
  }

  listProducts(includeArchived = false): MenuProduct[] {
    const catRows = this.db.select().from(categories).all();
    const catNameMap = new Map(catRows.map((c) => [c.id, c.name]));

    const prodQuery = this.db.select().from(products).orderBy(asc(products.name));
    const prodRows = includeArchived
      ? prodQuery.all()
      : prodQuery.where(isNull(products.archivedAt)).all();

    const variantRows = this.db
      .select()
      .from(productVariants)
      .orderBy(asc(productVariants.pricePaise), asc(productVariants.name))
      .all();

    const variantsByProduct = new Map<string, ProductVariant[]>();
    for (const v of variantRows) {
      if (!includeArchived && v.archivedAt !== null) continue;
      const list = variantsByProduct.get(v.productId) ?? [];
      list.push(mapVariant(v));
      variantsByProduct.set(v.productId, list);
    }

    return prodRows.map((p) =>
      mapProduct(p, variantsByProduct.get(p.id) ?? [], catNameMap.get(p.categoryId))
    );
  }

  saveProduct(input: SaveProductInput, actorName = 'Operator'): MenuProduct {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const cat = tx
        .select()
        .from(categories)
        .where(eq(categories.id, input.categoryId))
        .get();
      if (!cat || cat.archivedAt !== null) {
        throw new DomainValidationError('Selected category does not exist or is archived.');
      }

      const productId = input.id ?? randomUUID();

      if (input.id) {
        const existing = tx.select().from(products).where(eq(products.id, input.id)).get();
        if (!existing) {
          throw new DomainValidationError('Product not found.');
        }

        tx.update(products)
          .set({
            categoryId: input.categoryId,
            name: input.name,
            description: input.description ?? '',
            sku: input.sku ?? '',
            pricePaise: input.pricePaise,
            imageDataUrl: input.imageDataUrl ?? null,
            isAvailable: input.isAvailable === false ? 0 : 1,
            isActive: input.isActive === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(products.id, input.id))
          .run();
      } else {
        tx.insert(products)
          .values({
            id: productId,
            categoryId: input.categoryId,
            name: input.name,
            description: input.description ?? '',
            sku: input.sku ?? '',
            pricePaise: input.pricePaise,
            imageDataUrl: input.imageDataUrl ?? null,
            isAvailable: input.isAvailable === false ? 0 : 1,
            isActive: input.isActive === false ? 0 : 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now
          })
          .run();
      }

      // Sync variants cleanly without breaking historical order_items FKs (archive removed variants)
      const existingVariants = tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId))
        .all();
      const incomingIds = new Set(
        (input.variants ?? []).map((v) => v.id).filter((id): id is string => Boolean(id))
      );

      for (const oldVar of existingVariants) {
        if (!incomingIds.has(oldVar.id) && oldVar.archivedAt === null) {
          tx.update(productVariants)
            .set({ archivedAt: now, isActive: 0, updatedAt: now })
            .where(eq(productVariants.id, oldVar.id))
            .run();
        }
      }

      for (const variant of input.variants ?? []) {
        if (variant.id) {
          tx.update(productVariants)
            .set({
              name: variant.name,
              pricePaise: variant.pricePaise,
              isDefault: variant.isDefault ? 1 : 0,
              isActive: variant.isActive === false ? 0 : 1,
              archivedAt: null,
              updatedAt: now
            })
            .where(eq(productVariants.id, variant.id))
            .run();
        } else {
          tx.insert(productVariants)
            .values({
              id: randomUUID(),
              productId,
              name: variant.name,
              pricePaise: variant.pricePaise,
              isDefault: variant.isDefault ? 1 : 0,
              isActive: variant.isActive === false ? 0 : 1,
              archivedAt: null,
              createdAt: now,
              updatedAt: now
            })
            .run();
        }
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: input.id ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED',
          entityType: 'product',
          entityId: productId,
          detailsJson: JSON.stringify({
            name: input.name,
            pricePaise: input.pricePaise,
            categoryId: input.categoryId
          }),
          createdAt: now
        })
        .run();

      const savedProd = tx.select().from(products).where(eq(products.id, productId)).get()!;
      const savedVars = tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId))
        .all()
        .filter((v) => v.archivedAt === null)
        .map(mapVariant);

      return mapProduct(savedProd, savedVars, cat.name);
    });
  }

  toggleAvailability(productId: string, isAvailable: boolean): MenuProduct {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx.select().from(products).where(eq(products.id, productId)).get();
      if (!existing) {
        throw new DomainValidationError('Product not found.');
      }
      tx.update(products)
        .set({ isAvailable: isAvailable ? 1 : 0, updatedAt: now })
        .where(eq(products.id, productId))
        .run();

      const updated = tx.select().from(products).where(eq(products.id, productId)).get()!;
      const cat = tx.select().from(categories).where(eq(categories.id, updated.categoryId)).get();
      const vars = tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId))
        .all()
        .filter((v) => v.archivedAt === null)
        .map(mapVariant);
      return mapProduct(updated, vars, cat?.name);
    });
  }

  archiveProduct(productId: string, restore = false, actorName = 'Operator'): MenuProduct {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existing = tx.select().from(products).where(eq(products.id, productId)).get();
      if (!existing) {
        throw new DomainValidationError('Product not found.');
      }

      tx.update(products)
        .set({
          archivedAt: restore ? null : now,
          updatedAt: now
        })
        .where(eq(products.id, productId))
        .run();

      const updated = tx.select().from(products).where(eq(products.id, productId)).get()!;
      const cat = tx.select().from(categories).where(eq(categories.id, updated.categoryId)).get();
      const vars = tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId))
        .all()
        .map(mapVariant);

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: restore ? 'PRODUCT_RESTORED' : 'PRODUCT_ARCHIVED',
          entityType: 'product',
          entityId: productId,
          detailsJson: JSON.stringify({ name: updated.name }),
          createdAt: now
        })
        .run();

      return mapProduct(updated, vars, cat?.name);
    });
  }
}
