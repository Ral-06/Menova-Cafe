import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { InventoryRepository } from '@/database/repositories/inventoryRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { PurchaseRepository } from '@/database/repositories/purchaseRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { CafeService, DomainValidationError } from '@/services/cafeService';
import { InventoryService } from '@/services/inventoryService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { PurchaseService } from '@/services/purchaseService';
import { parseQuantityToMilli } from '@/utils/quantity';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Phase 4: Inventory, Recipes, Stock Movements, Purchases & Suppliers', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-p4-'));
    tempDirs.push(dir);
    const ctx = initializeDatabase(join(dir, 'data', 'menova.db'), MIGRATIONS_DIR);
    const logger = new AppLogger(join(dir, 'logs'));
    return {
      ctx,
      cafeService: new CafeService(
        new CafeRepository(ctx.db),
        new SettingsRepository(ctx.db),
        logger
      ),
      menuService: new MenuService(new MenuRepository(ctx.db), logger),
      inventoryService: new InventoryService(new InventoryRepository(ctx.db), logger),
      purchaseService: new PurchaseService(new PurchaseRepository(ctx.db), logger),
      orderService: new OrderService(new OrderRepository(ctx.db), logger)
    };
  };

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('deducts recipe ingredients on completed order (1000g -> 980g), enforces negative stock guard, and restores on refund', () => {
    const { ctx, cafeService, menuService, inventoryService, orderService } = createWorkspace();
    try {
      // 1. Create ingredient: Coffee Beans, opening stock 1,000 g
      const beans = inventoryService.saveIngredient({
        name: 'Coffee Beans',
        unit: 'g',
        openingStockMilli: parseQuantityToMilli('1000'),
        minStockMilli: parseQuantityToMilli('100'),
        costPerUnitPaise: 120 // ₹1.20/g
      });
      expect(beans.currentStockMilli).toBe(1_000_000);

      // 2. Create Coffee product & recipe requiring 20 g
      const cat = menuService.saveCategory({ name: 'Coffee' });
      const coffee = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Filter Coffee',
        pricePaise: 8000
      });

      const recipeV1 = inventoryService.saveRecipe({
        productId: coffee.id,
        items: [{ ingredientId: beans.id, quantityMilli: parseQuantityToMilli('20') }]
      });
      expect(recipeV1.version).toBe(1);
      expect(recipeV1.totalCostPaise).toBe(2400); // 20g × ₹1.20 = ₹24.00

      // 3. Create coffee order & complete payment -> stock becomes 980 g
      const order = orderService.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: coffee.id, quantity: 1 }]
      });
      orderService.recordPayment({
        orderId: order.id,
        idempotencyKey: 'p4-coffee-pay-1',
        method: 'cash',
        amountPaise: 8000
      });

      let updatedBeans = inventoryService
        .listIngredients()
        .find((i) => i.id === beans.id)!;
      expect(updatedBeans.currentStockMilli).toBe(980_000);

      // 4. Attempting to sell 60 coffees (1,200 g > 980 g) fails atomically when negative stock is disallowed
      const bigOrder = orderService.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: coffee.id, quantity: 60 }]
      });
      expect(() =>
        orderService.recordPayment({
          orderId: bigOrder.id,
          idempotencyKey: 'p4-big-fail',
          method: 'cash',
          amountPaise: 60 * 8000
        })
      ).toThrow(DomainValidationError);

      // Payment rolled back & stock remains 980 g
      expect(orderService.getOrderById(bigOrder.id).paymentStatus).toBe('unpaid');
      updatedBeans = inventoryService.listIngredients().find((i) => i.id === beans.id)!;
      expect(updatedBeans.currentStockMilli).toBe(980_000);

      // 5. Refunding the 1-coffee order restores 20 g -> stock returns to 1,000 g
      orderService.refundOrder({
        orderId: order.id,
        idempotencyKey: 'p4-coffee-refund-1',
        method: 'cash',
        amountPaise: 8000,
        reason: 'Guest cancelled'
      });

      updatedBeans = inventoryService.listIngredients().find((i) => i.id === beans.id)!;
      expect(updatedBeans.currentStockMilli).toBe(1_000_000);

      // 6. Owner negative-stock override allows selling 60 coffees
      cafeService.updateSettingsBatch({
        items: [{ key: 'business.allow_negative_stock', value: 'true', category: 'business' }]
      });
      orderService.recordPayment({
        orderId: bigOrder.id,
        idempotencyKey: 'p4-big-override-ok',
        method: 'cash',
        amountPaise: 60 * 8000
      });
      updatedBeans = inventoryService.listIngredients().find((i) => i.id === beans.id)!;
      expect(updatedBeans.currentStockMilli).toBe(-200_000); // 1000g - 1200g = -200g
    } finally {
      ctx.close();
    }
  });

  it('tracks wastage, recipe versioning, and never overwrites stock on ingredient edit', () => {
    const { ctx, menuService, inventoryService } = createWorkspace();
    try {
      const milk = inventoryService.saveIngredient({
        name: 'Whole Milk',
        unit: 'L',
        openingStockMilli: parseQuantityToMilli('10'),
        minStockMilli: parseQuantityToMilli('3'),
        costPerUnitPaise: 6500
      });

      // Editing ingredient metadata must NOT overwrite stock
      const edited = inventoryService.saveIngredient({
        id: milk.id,
        name: 'Whole Milk A2',
        unit: 'L',
        openingStockMilli: 999_000, // ignored on edit
        minStockMilli: parseQuantityToMilli('3'),
        costPerUnitPaise: 7000
      });
      expect(edited.currentStockMilli).toBe(10_000);

      // Record 8 L wastage -> drops to 2 L (below minStock 3 L -> low stock alert!)
      const adj = inventoryService.adjustStock({
        ingredientId: milk.id,
        idempotencyKey: 'wastage-milk-1',
        movementType: 'wastage',
        quantityMilli: parseQuantityToMilli('8'),
        reason: 'Power outage spoilage'
      });
      expect(adj.ingredient.currentStockMilli).toBe(2_000);
      expect(adj.ingredient.isLowStock).toBe(true);

      // Recipe version history
      const cat = menuService.saveCategory({ name: 'Tea' });
      const chai = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Chai',
        pricePaise: 4000
      });
      inventoryService.saveRecipe({
        productId: chai.id,
        items: [{ ingredientId: milk.id, quantityMilli: parseQuantityToMilli('0.15') }]
      });
      const v2 = inventoryService.saveRecipe({
        productId: chai.id,
        items: [{ ingredientId: milk.id, quantityMilli: parseQuantityToMilli('0.20') }]
      });
      expect(v2.version).toBe(2);
      expect(inventoryService.listRecipes(false)).toHaveLength(1);
      expect(inventoryService.listRecipes(true)).toHaveLength(2);
    } finally {
      ctx.close();
    }
  });

  it('manages suppliers, draft vs confirmed purchases, supplier payments, and purchase reversals', () => {
    const { ctx, inventoryService, purchaseService } = createWorkspace();
    try {
      const sugar = inventoryService.saveIngredient({
        name: 'Raw Sugar',
        unit: 'kg',
        openingStockMilli: parseQuantityToMilli('5'),
        minStockMilli: parseQuantityToMilli('2'),
        costPerUnitPaise: 5000 // ₹50/kg
      });

      const supplier = purchaseService.saveSupplier({
        name: 'Metro Wholesale',
        contactPerson: 'Vikram',
        phone: '+91 99887 76655'
      });

      // 1. Draft purchase MUST NOT change stock or supplier balance
      const draftPur = purchaseService.savePurchase({
        supplierId: supplier.id,
        purchaseDate: '2026-12-16',
        invoiceNumber: 'INV-M-101',
        items: [
          {
            ingredientId: sugar.id,
            quantityMilli: parseQuantityToMilli('10'),
            unitCostPaise: 6000 // ₹60/kg
          }
        ],
        confirmPurchase: false
      });
      expect(draftPur.status).toBe('draft');
      expect(draftPur.totalPaise).toBe(60000);
      expect(inventoryService.listIngredients()[0]?.currentStockMilli).toBe(5_000);
      expect(purchaseService.listSuppliers()[0]?.outstandingBalancePaise).toBe(0);

      // 2. Confirming purchase updates stock (+10 kg -> 15 kg) & supplier payable (₹600)
      const confirmed = purchaseService.confirmPurchase(draftPur.id);
      expect(confirmed.status).toBe('confirmed');
      const sugarAfterConfirm = inventoryService.listIngredients()[0]!;
      expect(sugarAfterConfirm.currentStockMilli).toBe(15_000);
      // Weighted avg cost: (5*5000 + 10*6000)/15 = 85000/15 = 5667 paise
      expect(sugarAfterConfirm.costPerUnitPaise).toBe(5667);
      expect(purchaseService.listSuppliers()[0]?.outstandingBalancePaise).toBe(60000);

      // 3. Partial supplier payment ₹250
      const payRes = purchaseService.recordSupplierPayment({
        supplierId: supplier.id,
        purchaseId: confirmed.id,
        idempotencyKey: 'sup-pay-1',
        method: 'upi',
        amountPaise: 25000,
        referenceNumber: 'UTR-SUP-1'
      });
      expect(payRes.supplier.outstandingBalancePaise).toBe(35000);

      // Duplicate supplier payment returns deduplicated
      const dupPay = purchaseService.recordSupplierPayment({
        supplierId: supplier.id,
        purchaseId: confirmed.id,
        idempotencyKey: 'sup-pay-1',
        method: 'upi',
        amountPaise: 25000
      });
      expect(dupPay.deduplicated).toBe(true);
      expect(dupPay.supplier.outstandingBalancePaise).toBe(35000);

      // 4. Reverse confirmed purchase -> removes 10 kg stock & zeroes supplier balance
      const reversed = purchaseService.reversePurchase({
        purchaseId: confirmed.id,
        idempotencyKey: 'pur-rev-btn-1',
        reason: 'Supplier took back defective batch'
      });
      expect(reversed.status).toBe('cancelled');
      expect(inventoryService.listIngredients()[0]?.currentStockMilli).toBe(5_000);
      const finalSup = purchaseService.listSuppliers()[0]!;
      expect(finalSup.totalPurchasedPaise).toBe(0);
      expect(finalSup.totalPaidPaise).toBe(0);
      expect(finalSup.outstandingBalancePaise).toBe(0);
    } finally {
      ctx.close();
    }
  });
});
