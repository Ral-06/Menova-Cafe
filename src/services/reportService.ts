import { writeFileSync } from 'node:fs';
import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import PDFDocument from 'pdfkit';
import type { MenovaDb } from '@/database/client';
import {
  getIstDateStamp,
  selectInChunks,
  utcBoundsForIstDateRange
} from '@/database/repositories/orderMath';
import { mapIngredientRow } from '@/database/repositories/inventoryRepository';
import {
  categories,
  customers,
  expenses,
  ingredients,
  orderItems,
  orders,
  paymentAllocations,
  payments,
  products,
  purchases,
  recipeItems,
  recipes,
  stockMovements,
  suppliers
} from '@/database/schema';
import type {
  CafeProfile,
  CategoryPerformanceRow,
  ComprehensiveReport,
  DailySalesTrendPoint,
  ExpenseBreakdownRow,
  ProductPerformanceRow,
  WastageSummaryRow
} from '@/types/models';
import type { ReportDateRangeInput } from '@/types/ipc';
import { formatPaiseAsInr } from '@/utils/money';
import { calculateCostFromMilliPaise, formatMilliQuantity } from '@/utils/quantity';
import { reportDateRangeSchema } from '@/utils/validation';
import { DomainValidationError } from './cafeService';

function csvCell(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export class ReportService {
  constructor(private readonly db: MenovaDb) {}

  generateComprehensiveReport(rawRange: unknown): ComprehensiveReport {
    const parsed = reportDateRangeSchema.safeParse(rawRange);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid report date range.',
        parsed.error.flatten()
      );
    }

    const { fromDate, toDate }: ReportDateRangeInput = parsed.data;
    if (fromDate > toDate) {
      throw new DomainValidationError('Start date cannot be after end date.');
    }

    const now = new Date().toISOString();
    const { utcStartIso, utcEndIso } = utcBoundsForIstDateRange(fromDate, toDate);

    // 1. Orders in range (indexed SQL window + exact IST non-draft, non-cancelled, non-refunded filter)
    const candidateOrders = this.db
      .select()
      .from(orders)
      .where(
        or(
          and(gte(orders.createdAt, utcStartIso), lte(orders.createdAt, utcEndIso)),
          and(gte(orders.billedAt, utcStartIso), lte(orders.billedAt, utcEndIso))
        )
      )
      .all();
    const ordersInRange = candidateOrders.filter((o) => {
      if (o.status === 'draft' || o.status === 'cancelled' || o.paymentStatus === 'refunded') {
        return false;
      }
      const d = getIstDateStamp(new Date(o.billedAt ?? o.createdAt));
      return d >= fromDate && d <= toDate;
    });

    const grossSalesPaise = ordersInRange.reduce((s, o) => s + o.subtotalPaise, 0);
    const discountsPaise = ordersInRange.reduce((s, o) => s + o.discountPaise, 0);
    const taxPaise = ordersInRange.reduce((s, o) => s + o.taxPaise, 0);
    const netSalesPaise = ordersInRange.reduce((s, o) => s + o.totalPaise, 0);
    const ordersCount = ordersInRange.length;
    const averageOrderPaise = ordersCount > 0 ? Math.round(netSalesPaise / ordersCount) : 0;

    // 2. Payment Collections in range (indexed SQL window + chunked allocation lookup)
    const candidatePayments = this.db
      .select()
      .from(payments)
      .where(and(gte(payments.createdAt, utcStartIso), lte(payments.createdAt, utcEndIso)))
      .all();
    const paymentById = new Map(candidatePayments.map((p) => [p.id, p]));
    const rangeAllocs = selectInChunks(
      candidatePayments.map((p) => p.id),
      (chunk) =>
        this.db
          .select()
          .from(paymentAllocations)
          .where(inArray(paymentAllocations.paymentId, chunk))
          .all()
    );

    let cashCollectedPaise = 0;
    let upiCollectedPaise = 0;
    let refundsPaise = 0;

    for (const p of candidatePayments) {
      const d = getIstDateStamp(new Date(p.createdAt));
      if (d < fromDate || d > toDate) continue;
      if (p.paymentKind === 'refund') {
        refundsPaise += p.amountPaise;
      }
    }

    for (const a of rangeAllocs) {
      const parent = paymentById.get(a.paymentId);
      if (!parent) continue;
      const d = getIstDateStamp(new Date(parent.createdAt));
      if (d < fromDate || d > toDate) continue;
      if (parent.paymentKind === 'refund') continue;
      if (a.tenderMethod === 'cash') cashCollectedPaise += a.amountPaise;
      if (a.tenderMethod === 'upi') upiCollectedPaise += a.amountPaise;
    }

    const netCollectedPaise = cashCollectedPaise + upiCollectedPaise - refundsPaise;

    // 3. Outstanding Customer Dues (current snapshot)
    const activeCustomers = this.db
      .select()
      .from(customers)
      .where(isNull(customers.archivedAt))
      .all();
    const dueCustomers = activeCustomers.filter((c) => c.outstandingBalancePaise > 0);
    const totalOutstandingCustomerDuesPaise = dueCustomers.reduce(
      (s, c) => s + c.outstandingBalancePaise,
      0
    );

    // 4. Purchases & Supplier Balances (indexed purchase_status & purchase_date filter)
    const confirmedPurchases = this.db
      .select()
      .from(purchases)
      .where(
        and(
          eq(purchases.status, 'confirmed'),
          gte(purchases.purchaseDate, fromDate),
          lte(purchases.purchaseDate, toDate)
        )
      )
      .all();
    const totalPurchasedPaise = confirmedPurchases.reduce((s, p) => s + p.totalPaise, 0);

    const activeSuppliers = this.db
      .select()
      .from(suppliers)
      .where(isNull(suppliers.archivedAt))
      .all();
    const totalSupplierPayablesPaise = activeSuppliers.reduce(
      (s, sup) => s + sup.outstandingBalancePaise,
      0
    );

    // 5. Expenses in range (indexed expense_status & expense_date filter)
    const activeExpenses = this.db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.status, 'active'),
          gte(expenses.expenseDate, fromDate),
          lte(expenses.expenseDate, toDate)
        )
      )
      .all();
    const totalExpensesPaise = activeExpenses.reduce((s, e) => s + e.amountPaise, 0);

    const expCatMap = new Map<string, ExpenseBreakdownRow>();
    for (const e of activeExpenses) {
      const prev = expCatMap.get(e.categoryNameSnapshot) ?? {
        categoryName: e.categoryNameSnapshot,
        count: 0,
        totalPaise: 0
      };
      prev.count += 1;
      prev.totalPaise += e.amountPaise;
      expCatMap.set(e.categoryNameSnapshot, prev);
    }

    // 6. Product, Category Performance & Estimated COGS
    const allProducts = this.db.select().from(products).all();
    const allCategories = this.db.select().from(categories).all();
    const catNameById = new Map(allCategories.map((c) => [c.id, c.name]));
    const prodCatMap = new Map(
      allProducts.map((p) => [p.id, catNameById.get(p.categoryId) ?? 'Uncategorized'])
    );

    const allIngredients = this.db.select().from(ingredients).all();
    const ingMap = new Map(allIngredients.map((i) => [i.id, i]));
    const activeRecipes = this.db
      .select()
      .from(recipes)
      .where(eq(recipes.isActive, 1))
      .all();
    const allRecipeItems = this.db.select().from(recipeItems).all();
    const recItemsByRecipeId = new Map<string, typeof allRecipeItems>();
    for (const ri of allRecipeItems) {
      const list = recItemsByRecipeId.get(ri.recipeId) ?? [];
      list.push(ri);
      recItemsByRecipeId.set(ri.recipeId, list);
    }

    const prodPerfMap = new Map<string, ProductPerformanceRow>();
    const catPerfMap = new Map<string, CategoryPerformanceRow>();
    let estimatedCogsPaise = 0;
    const ordersWithCostSet = new Set<string>();

    if (ordersInRange.length > 0) {
      const orderIds = ordersInRange.map((o) => o.id);
      const items = selectInChunks(orderIds, (chunk) =>
        this.db.select().from(orderItems).where(inArray(orderItems.orderId, chunk)).all()
      );

      for (const item of items) {
        const catName = prodCatMap.get(item.productId) ?? 'Uncategorized';
        const pRow = prodPerfMap.get(item.productId) ?? {
          productId: item.productId,
          productName: item.productNameSnapshot,
          categoryName: catName,
          quantitySold: 0,
          revenuePaise: 0
        };
        pRow.quantitySold += item.quantity;
        pRow.revenuePaise += item.lineTotalPaise;
        prodPerfMap.set(item.productId, pRow);

        const cRow = catPerfMap.get(catName) ?? {
          categoryName: catName,
          quantitySold: 0,
          revenuePaise: 0
        };
        cRow.quantitySold += item.quantity;
        cRow.revenuePaise += item.lineTotalPaise;
        catPerfMap.set(catName, cRow);

        const rec =
          (item.variantId
            ? activeRecipes.find(
                (r) => r.productId === item.productId && r.variantId === item.variantId
              )
            : undefined) ??
          activeRecipes.find((r) => r.productId === item.productId && r.variantId === null);

        if (rec) {
          const rItems = recItemsByRecipeId.get(rec.id) ?? [];
          let itemHasCost = false;
          for (const ri of rItems) {
            const unitCost = ingMap.get(ri.ingredientId)?.costPerUnitPaise ?? 0;
            if (unitCost > 0) itemHasCost = true;
            estimatedCogsPaise += calculateCostFromMilliPaise(
              ri.quantityMilli * item.quantity,
              unitCost
            );
          }
          if (itemHasCost) ordersWithCostSet.add(item.orderId);
        }
      }
    }

    // 7. Inventory Valuation, Stock Movements & Wastage
    const activeIngredients = allIngredients
      .filter((i) => i.archivedAt === null && i.isActive === 1)
      .map(mapIngredientRow);
    const totalValuationPaise = activeIngredients.reduce((s, i) => s + i.valuationPaise, 0);
    const lowStockCount = activeIngredients.filter((i) => i.isLowStock).length;

    const movementsInRange = this.db
      .select()
      .from(stockMovements)
      .where(
        and(gte(stockMovements.createdAt, utcStartIso), lte(stockMovements.createdAt, utcEndIso))
      )
      .all()
      .filter((m) => {
        const d = getIstDateStamp(new Date(m.createdAt));
        return d >= fromDate && d <= toDate;
      });

    const wastageMap = new Map<string, WastageSummaryRow>();
    for (const m of movementsInRange) {
      if (m.movementType !== 'wastage' && m.movementType !== 'damaged') continue;
      const ing = ingMap.get(m.ingredientId);
      const qtyMilli = Math.abs(m.quantityDeltaMilli);
      const lossPaise = calculateCostFromMilliPaise(qtyMilli, m.unitCostPaise);
      const row = wastageMap.get(m.ingredientId) ?? {
        ingredientId: m.ingredientId,
        ingredientName: ing?.name ?? 'Unknown',
        unit: ing?.unit ?? '',
        totalWastageMilli: 0,
        estimatedLossPaise: 0
      };
      row.totalWastageMilli += qtyMilli;
      row.estimatedLossPaise += lossPaise;
      wastageMap.set(m.ingredientId, row);
    }

    // 8. Daily Trend
    const trendMap = new Map<string, DailySalesTrendPoint>();
    for (const o of ordersInRange) {
      const d = getIstDateStamp(new Date(o.billedAt ?? o.createdAt));
      const pt = trendMap.get(d) ?? {
        date: d,
        ordersCount: 0,
        grossSalesPaise: 0,
        netSalesPaise: 0,
        expensesPaise: 0
      };
      pt.ordersCount += 1;
      pt.grossSalesPaise += o.subtotalPaise;
      pt.netSalesPaise += o.totalPaise;
      trendMap.set(d, pt);
    }
    for (const e of activeExpenses) {
      const pt = trendMap.get(e.expenseDate) ?? {
        date: e.expenseDate,
        ordersCount: 0,
        grossSalesPaise: 0,
        netSalesPaise: 0,
        expensesPaise: 0
      };
      pt.expensesPaise += e.amountPaise;
      trendMap.set(e.expenseDate, pt);
    }

    const hasCogsData = ordersWithCostSet.size > 0;
    const estimatedGrossProfitPaise = hasCogsData ? netSalesPaise - estimatedCogsPaise : null;
    const estimatedNetOperatingProfitPaise =
      estimatedGrossProfitPaise !== null ? estimatedGrossProfitPaise - totalExpensesPaise : null;

    return {
      fromDate,
      toDate,
      generatedAt: now,
      sales: {
        ordersCount,
        grossSalesPaise,
        discountsPaise,
        taxPaise,
        netSalesPaise,
        averageOrderPaise
      },
      collections: {
        cashCollectedPaise,
        upiCollectedPaise,
        refundsPaise,
        netCollectedPaise
      },
      dues: {
        totalOutstandingCustomerDuesPaise,
        customersWithDuesCount: dueCustomers.length
      },
      purchasesAndSuppliers: {
        confirmedPurchasesCount: confirmedPurchases.length,
        totalPurchasedPaise,
        totalSupplierPayablesPaise
      },
      expenses: {
        activeCount: activeExpenses.length,
        totalExpensesPaise,
        byCategory: [...expCatMap.values()].sort((a, b) => b.totalPaise - a.totalPaise)
      },
      profitability: {
        estimatedCogsPaise,
        ordersWithRecipeCostCount: ordersWithCostSet.size,
        estimatedGrossProfitPaise,
        estimatedNetOperatingProfitPaise
      },
      inventory: {
        totalValuationPaise,
        lowStockCount,
        movementsInRangeCount: movementsInRange.length,
        wastageByIngredient: [...wastageMap.values()].sort(
          (a, b) => b.totalWastageMilli - a.totalWastageMilli
        )
      },
      dailyTrend: [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topProducts: [...prodPerfMap.values()].sort((a, b) => b.revenuePaise - a.revenuePaise),
      byCategory: [...catPerfMap.values()].sort((a, b) => b.revenuePaise - a.revenuePaise)
    };
  }

  buildCsvContent(
    rawRange: unknown,
    section: 'sales' | 'expenses' | 'dues' | 'inventory' | 'products'
  ): string {
    const report = this.generateComprehensiveReport(rawRange);
    const lines: string[] = [];

    if (section === 'sales') {
      lines.push('Date,Orders,Gross Sales (INR),Net Sales (INR),Expenses (INR)');
      for (const pt of report.dailyTrend) {
        lines.push(
          [
            csvCell(pt.date),
            pt.ordersCount,
            (pt.grossSalesPaise / 100).toFixed(2),
            (pt.netSalesPaise / 100).toFixed(2),
            (pt.expensesPaise / 100).toFixed(2)
          ].join(',')
        );
      }
    } else if (section === 'products') {
      lines.push('Product,Category,Quantity Sold,Revenue (INR)');
      for (const p of report.topProducts) {
        lines.push(
          [
            csvCell(p.productName),
            csvCell(p.categoryName),
            p.quantitySold,
            (p.revenuePaise / 100).toFixed(2)
          ].join(',')
        );
      }
    } else if (section === 'expenses') {
      lines.push('Expense #,Date,Category,Description,Payment Method,Amount (INR)');
      const rows = this.db
        .select()
        .from(expenses)
        .all()
        .filter(
          (e) =>
            e.status === 'active' &&
            e.expenseDate >= report.fromDate &&
            e.expenseDate <= report.toDate
        );
      for (const e of rows) {
        lines.push(
          [
            csvCell(e.expenseNumber),
            csvCell(e.expenseDate),
            csvCell(e.categoryNameSnapshot),
            csvCell(e.description),
            csvCell(e.paymentMethod),
            (e.amountPaise / 100).toFixed(2)
          ].join(',')
        );
      }
    } else if (section === 'dues') {
      lines.push('Customer Name,Phone,Total Purchased (INR),Total Paid (INR),Outstanding Due (INR)');
      const rows = this.db
        .select()
        .from(customers)
        .where(isNull(customers.archivedAt))
        .all()
        .filter((c) => c.outstandingBalancePaise > 0);
      for (const c of rows) {
        lines.push(
          [
            csvCell(c.name),
            csvCell(c.phone),
            (c.totalPurchasedPaise / 100).toFixed(2),
            (c.totalPaidPaise / 100).toFixed(2),
            (c.outstandingBalancePaise / 100).toFixed(2)
          ].join(',')
        );
      }
    } else if (section === 'inventory') {
      lines.push('Ingredient,Unit,Current Stock,Min Stock,Unit Cost (INR),Valuation (INR)');
      const rows = this.db
        .select()
        .from(ingredients)
        .where(isNull(ingredients.archivedAt))
        .all()
        .map(mapIngredientRow);
      for (const ing of rows) {
        lines.push(
          [
            csvCell(ing.name),
            csvCell(ing.unit),
            csvCell(formatMilliQuantity(ing.currentStockMilli)),
            csvCell(formatMilliQuantity(ing.minStockMilli)),
            (ing.costPerUnitPaise / 100).toFixed(2),
            (ing.valuationPaise / 100).toFixed(2)
          ].join(',')
        );
      }
    }

    return `${lines.join('\n')}\n`;
  }

  exportCsvToFile(
    rawRange: unknown,
    section: 'sales' | 'expenses' | 'dues' | 'inventory' | 'products',
    filePath: string
  ): string {
    const csv = this.buildCsvContent(rawRange, section);
    writeFileSync(filePath, csv, 'utf8');
    return filePath;
  }

  async exportPdfToFile(
    rawRange: unknown,
    cafe: CafeProfile,
    filePath: string
  ): Promise<string> {
    const report = this.generateComprehensiveReport(rawRange);

    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(18).text(cafe.name || 'Menova Local Café', { align: 'left' });
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(`Business Report: ${report.fromDate} to ${report.toDate}`)
        .text(`Generated: ${new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`)
        .moveDown();

      doc.fillColor('#0F172A').fontSize(13).text('1. Sales & Collections Summary');
      doc
        .fontSize(10)
        .text(`Orders Count: ${report.sales.ordersCount}`)
        .text(`Gross Sales: ${formatPaiseAsInr(report.sales.grossSalesPaise, 'INR ')}`)
        .text(`Discounts: ${formatPaiseAsInr(report.sales.discountsPaise, 'INR ')}`)
        .text(`Tax: ${formatPaiseAsInr(report.sales.taxPaise, 'INR ')}`)
        .text(`Net Sales: ${formatPaiseAsInr(report.sales.netSalesPaise, 'INR ')}`)
        .text(`Cash Collected: ${formatPaiseAsInr(report.collections.cashCollectedPaise, 'INR ')}`)
        .text(`UPI Collected: ${formatPaiseAsInr(report.collections.upiCollectedPaise, 'INR ')}`)
        .text(`Refunds: ${formatPaiseAsInr(report.collections.refundsPaise, 'INR ')}`)
        .moveDown();

      doc.fontSize(13).text('2. Dues, Purchases, Expenses & Estimated Profit');
      doc
        .fontSize(10)
        .text(
          `Outstanding Customer Dues (${report.dues.customersWithDuesCount} accounts): ${formatPaiseAsInr(
            report.dues.totalOutstandingCustomerDuesPaise,
            'INR '
          )}`
        )
        .text(
          `Confirmed Purchases (${report.purchasesAndSuppliers.confirmedPurchasesCount}): ${formatPaiseAsInr(
            report.purchasesAndSuppliers.totalPurchasedPaise,
            'INR '
          )}`
        )
        .text(
          `Supplier Payables: ${formatPaiseAsInr(
            report.purchasesAndSuppliers.totalSupplierPayablesPaise,
            'INR '
          )}`
        )
        .text(
          `Operating Expenses (${report.expenses.activeCount}): ${formatPaiseAsInr(
            report.expenses.totalExpensesPaise,
            'INR '
          )}`
        )
        .text(
          `Estimated Recipe COGS: ${formatPaiseAsInr(
            report.profitability.estimatedCogsPaise,
            'INR '
          )}`
        )
        .text(
          `Estimated Gross Profit: ${
            report.profitability.estimatedGrossProfitPaise !== null
              ? formatPaiseAsInr(report.profitability.estimatedGrossProfitPaise, 'INR ')
              : 'Unavailable (link recipe costs first)'
          }`
        )
        .text(
          `Estimated Net Operating Profit: ${
            report.profitability.estimatedNetOperatingProfitPaise !== null
              ? formatPaiseAsInr(report.profitability.estimatedNetOperatingProfitPaise, 'INR ')
              : 'Unavailable (link recipe costs first)'
          }`
        )
        .moveDown();

      doc.fontSize(13).text('3. Top Selling Products');
      if (report.topProducts.length === 0) {
        doc.fontSize(10).text('No product sales in this period.');
      } else {
        for (const p of report.topProducts.slice(0, 15)) {
          doc
            .fontSize(10)
            .text(
              `- ${p.productName} (${p.categoryName}): ${p.quantitySold} sold | ${formatPaiseAsInr(
                p.revenuePaise,
                'INR '
              )}`
            );
        }
      }
      doc.moveDown();

      doc.fontSize(13).text('4. Inventory & Wastage');
      doc
        .fontSize(10)
        .text(
          `Current Inventory Valuation: ${formatPaiseAsInr(
            report.inventory.totalValuationPaise,
            'INR '
          )} (Low stock items: ${report.inventory.lowStockCount})`
        );
      for (const w of report.inventory.wastageByIngredient.slice(0, 10)) {
        doc
          .fontSize(10)
          .text(
            `- Wastage ${w.ingredientName}: ${formatMilliQuantity(
              w.totalWastageMilli,
              w.unit
            )} (Est. loss: ${formatPaiseAsInr(w.estimatedLossPaise, 'INR ')})`
          );
      }

      doc.end();
    });

    writeFileSync(filePath, pdfBuffer);
    return filePath;
  }
}
