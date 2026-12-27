import { z } from 'zod';

const MAX_LOGO_DATA_URL_LENGTH = 700_000; // ~500 KB image base64 payload

export const settingCategorySchema = z.enum([
  'business',
  'pos',
  'receipt',
  'system',
  'backup',
  'tax'
]);

export const saveCafeProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Café name must be at least 2 characters.')
    .max(120, 'Café name cannot exceed 120 characters.'),
  tagline: z.string().trim().max(160, 'Tagline cannot exceed 160 characters.').optional().default(''),
  address: z
    .string()
    .trim()
    .min(3, 'Address must be at least 3 characters.')
    .max(250, 'Address cannot exceed 250 characters.'),
  city: z.string().trim().max(80).optional().default(''),
  state: z.string().trim().max(80).optional().default(''),
  postalCode: z
    .string()
    .trim()
    .max(16, 'Postal code is too long.')
    .optional()
    .default(''),
  phone: z
    .string()
    .trim()
    .min(6, 'Phone number must be at least 6 characters.')
    .max(24, 'Phone number cannot exceed 24 characters.')
    .regex(/^[+\d\s()-]+$/, 'Phone number contains invalid characters.'),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: 'Please enter a valid email address.'
    })
    .optional()
    .default(''),
  gstin: z
    .string()
    .trim()
    .max(20)
    .refine(
      (val) =>
        val === '' ||
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(val),
      {
        message: 'GSTIN format is invalid (expected 15-character Indian GSTIN).'
      }
    )
    .optional()
    .default(''),
  logoDataUrl: z
    .string()
    .max(MAX_LOGO_DATA_URL_LENGTH, 'Logo image is too large (max ~500 KB).')
    .refine(
      (val) => /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      {
        message: 'Logo must be a valid PNG, JPEG, or WebP image.'
      }
    )
    .nullable()
    .optional()
    .default(null),
  currencyCode: z.literal('INR').optional().default('INR'),
  currencySymbol: z.literal('₹').optional().default('₹'),
  timezone: z.literal('Asia/Kolkata').optional().default('Asia/Kolkata'),
  receiptHeader: z.string().trim().max(240).optional().default(''),
  receiptFooter: z.string().trim().max(240).optional().default('Thank you for visiting!')
});

export const settingUpdateItemSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_.]+$/, 'Setting key must use lowercase letters, numbers, dots, or underscores.'),
  value: z.string().max(4000),
  category: settingCategorySchema,
  description: z.string().max(250).optional().default('')
});

export const updateSettingsBatchSchema = z.object({
  items: z.array(settingUpdateItemSchema).min(1).max(50)
});

export const logsGetRecentSchema = z
  .object({
    limit: z.number().int().min(1).max(500).optional().default(100)
  })
  .optional()
  .default({ limit: 100 });

export const rendererErrorSchema = z.object({
  scope: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(2000),
  stack: z.string().max(8000).optional()
});

// ==========================================
// Phase 2 Validation Schemas
// ==========================================

export const saveCategorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Category name is required.').max(80),
  description: z.string().trim().max(240).optional().default(''),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  isActive: z.boolean().optional().default(true)
});

export const productVariantInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Variant name is required.').max(60),
  pricePaise: z.number().int().min(0, 'Variant price must be >= 0 paise.').max(100_000_000),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true)
});

export const saveProductSchema = z.object({
  id: z.string().uuid().optional(),
  categoryId: z.string().uuid('Valid category is required.'),
  name: z.string().trim().min(1, 'Product name is required.').max(120),
  description: z.string().trim().max(300).optional().default(''),
  sku: z.string().trim().max(40).optional().default(''),
  pricePaise: z.number().int().min(0, 'Price must be >= 0 paise.').max(100_000_000),
  imageDataUrl: z
    .string()
    .max(MAX_LOGO_DATA_URL_LENGTH, 'Product image is too large (max ~500 KB).')
    .refine(
      (val) => /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      { message: 'Image must be a valid PNG, JPEG, or WebP.' }
    )
    .nullable()
    .optional()
    .default(null),
  isAvailable: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  variants: z.array(productVariantInputSchema).max(20).optional().default([])
});

export const saveHallSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Hall name is required.').max(80),
  description: z.string().trim().max(240).optional().default(''),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0)
});

export const saveTableSchema = z.object({
  id: z.string().uuid().optional(),
  hallId: z.string().uuid('Valid hall is required.'),
  tableNumber: z.string().trim().min(1, 'Table number is required.').max(20),
  name: z.string().trim().max(60).optional().default(''),
  capacity: z.number().int().min(1, 'Capacity must be at least 1.').max(99),
  reservedAllowed: z.boolean().optional().default(true)
});

export const tableStatusSchema = z.enum(['available', 'occupied', 'reserved']);

export const saveCustomerSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, 'Customer name must be at least 2 characters.').max(120),
  phone: z
    .string()
    .trim()
    .min(6, 'Phone number must be at least 6 characters.')
    .max(24)
    .regex(/^[+\d\s()-]+$/, 'Phone number contains invalid characters.'),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: 'Please enter a valid email address.'
    })
    .optional()
    .default(''),
  notes: z.string().trim().max(400).optional().default('')
});

export const cartItemInputSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().nullable().optional().default(null),
  quantity: z.number().int().min(1).max(999),
  notes: z.string().trim().max(200).optional().default('')
});

export const saveOrderSchema = z.object({
  orderId: z.string().uuid().optional(),
  orderType: z.enum(['dine_in', 'takeaway']),
  tableId: z.string().uuid().nullable().optional().default(null),
  customerId: z.string().uuid().nullable().optional().default(null),
  discountType: z.enum(['none', 'flat', 'percent']).optional().default('none'),
  discountValue: z.number().int().min(0).max(100_000_000).optional().default(0),
  notes: z.string().trim().max(400).optional().default(''),
  items: z.array(cartItemInputSchema).min(1, 'Order must contain at least one item.').max(200),
  confirmOrder: z.boolean().optional().default(true)
});

export const paymentLegSchema = z.object({
  tenderMethod: z.enum(['cash', 'upi']),
  amountPaise: z.number().int().positive('Split payment amount must be > 0 paise.'),
  referenceNumber: z.string().trim().max(80).optional().default('')
});

export const recordOrderPaymentSchema = z.object({
  orderId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(128),
  method: z.enum(['cash', 'upi', 'split']),
  amountPaise: z.number().int().min(0, 'Payment amount cannot be negative.'),
  referenceNumber: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  splitLegs: z.array(paymentLegSchema).max(10).optional().default([]),
  markCompletedIfPaid: z.boolean().optional().default(true),
  allowCreditDue: z.boolean().optional().default(false)
});

export const settleCustomerDueSchema = z.object({
  customerId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(128),
  method: z.enum(['cash', 'upi', 'split']),
  amountPaise: z.number().int().positive('Settlement amount must be greater than 0.'),
  referenceNumber: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  splitLegs: z.array(paymentLegSchema).max(10).optional().default([])
});

export const cancelOrderSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().min(2, 'Cancellation reason is required.').max(240),
  actorName: z.string().trim().max(80).optional().default('Operator')
});

export const refundOrderSchema = z.object({
  orderId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(128),
  method: z.enum(['cash', 'upi']),
  amountPaise: z.number().int().positive('Refund amount must be > 0.'),
  reason: z.string().trim().min(2, 'Refund reason is required.').max(240),
  referenceNumber: z.string().trim().max(80).optional().default('')
});

export const listOrdersFilterSchema = z
  .object({
    status: z
      .enum(['all', 'draft', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'])
      .optional()
      .default('all'),
    paymentStatus: z
      .enum(['all', 'unpaid', 'partial', 'paid', 'refunded'])
      .optional()
      .default('all'),
    search: z.string().trim().max(100).optional().default(''),
    limit: z.number().int().min(1).max(200).optional().default(100)
  })
  .optional()
  .default({ status: 'all', paymentStatus: 'all', search: '', limit: 100 });

// ==========================================
// Phase 3: Kitchen Order Tickets Schemas
// ==========================================

export const kitchenStatusSchema = z.enum([
  'pending',
  'preparing',
  'ready',
  'served',
  'cancelled'
]);

export const listKitchenTicketsFilterSchema = z
  .object({
    status: z
      .enum(['pending', 'preparing', 'ready', 'served', 'cancelled', 'active_queue', 'history', 'all'])
      .optional()
      .default('active_queue'),
    tableId: z.string().uuid().optional(),
    orderId: z.string().uuid().optional(),
    search: z.string().trim().max(100).optional().default(''),
    limit: z.number().int().min(1).max(200).optional().default(100)
  })
  .optional()
  .default({ status: 'active_queue', search: '', limit: 100 });

export const createKitchenTicketSchema = z.object({
  orderId: z.string().uuid('Valid order ID is required.'),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
  notes: z.string().trim().max(300).optional().default('')
});

export const updateKitchenStatusSchema = z.object({
  ticketId: z.string().uuid('Valid ticket ID is required.'),
  nextStatus: kitchenStatusSchema
});

export const cancelKitchenTicketSchema = z.object({
  ticketId: z.string().uuid('Valid ticket ID is required.'),
  reason: z.string().trim().min(2, 'Cancellation reason is required.').max(240),
  actorName: z.string().trim().max(80).optional().default('Kitchen')
});

export const cancelKitchenTicketItemSchema = z.object({
  ticketId: z.string().uuid('Valid ticket ID is required.'),
  ticketItemId: z.string().uuid('Valid ticket item ID is required.'),
  reason: z.string().trim().min(2, 'Item cancellation reason is required.').max(240),
  actorName: z.string().trim().max(80).optional().default('Kitchen')
});

// ==========================================
// Phase 4: Inventory, Recipes, Purchases & Suppliers Schemas
// ==========================================

export const saveIngredientSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Ingredient name is required.').max(120),
  sku: z.string().trim().max(40).optional().default(''),
  unit: z.string().trim().min(1, 'Unit is required.').max(20),
  openingStockMilli: z.number().int().min(0, 'Opening stock cannot be negative.').max(1_000_000_000).optional().default(0),
  minStockMilli: z.number().int().min(0, 'Minimum stock cannot be negative.').max(1_000_000_000).optional().default(0),
  costPerUnitPaise: z.number().int().min(0, 'Cost cannot be negative.').max(100_000_000).optional().default(0),
  isActive: z.boolean().optional().default(true)
});

export const recordStockAdjustmentSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredient is required.'),
  idempotencyKey: z.string().trim().min(8).max(128),
  movementType: z.enum(['adjustment_in', 'adjustment_out', 'wastage', 'damaged']),
  quantityMilli: z.number().int().positive('Adjustment quantity must be > 0.'),
  unitCostPaise: z.number().int().min(0).max(100_000_000).optional(),
  reason: z.string().trim().min(2, 'Movement reason is required.').max(240)
});

export const recipeItemInputSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredient is required.'),
  quantityMilli: z.number().int().positive('Recipe ingredient quantity must be > 0.')
});

export const saveRecipeSchema = z.object({
  productId: z.string().uuid('Valid product is required.'),
  variantId: z.string().uuid().nullable().optional().default(null),
  effectiveFrom: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(300).optional().default(''),
  items: z.array(recipeItemInputSchema).min(1, 'Recipe must contain at least one ingredient.').max(50)
});

export const saveSupplierSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, 'Supplier name must be at least 2 characters.').max(120),
  contactPerson: z.string().trim().max(120).optional().default(''),
  phone: z
    .string()
    .trim()
    .min(6, 'Phone number must be at least 6 characters.')
    .max(24)
    .regex(/^[+\d\s()-]+$/, 'Phone number contains invalid characters.'),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: 'Please enter a valid email address.'
    })
    .optional()
    .default(''),
  address: z.string().trim().max(240).optional().default(''),
  gstin: z
    .string()
    .trim()
    .max(20)
    .refine(
      (val) =>
        val === '' ||
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(val),
      { message: 'GSTIN format is invalid.' }
    )
    .optional()
    .default(''),
  notes: z.string().trim().max(400).optional().default('')
});

export const purchaseItemInputSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredient is required.'),
  quantityMilli: z.number().int().positive('Purchase quantity must be > 0.'),
  unitCostPaise: z.number().int().min(0, 'Unit cost cannot be negative.').max(100_000_000)
});

export const savePurchaseSchema = z.object({
  id: z.string().uuid().optional(),
  supplierId: z.string().uuid('Valid supplier is required.'),
  invoiceNumber: z.string().trim().max(60).optional().default(''),
  purchaseDate: z.string().trim().min(8, 'Purchase date is required.').max(30),
  notes: z.string().trim().max(400).optional().default(''),
  items: z.array(purchaseItemInputSchema).min(1, 'Purchase must include at least one item.').max(100),
  confirmPurchase: z.boolean().optional().default(false)
});

export const recordSupplierPaymentSchema = z.object({
  supplierId: z.string().uuid('Valid supplier is required.'),
  purchaseId: z.string().uuid().nullable().optional().default(null),
  idempotencyKey: z.string().trim().min(8).max(128),
  method: z.enum(['cash', 'upi', 'bank_transfer']),
  amountPaise: z.number().int().positive('Payment amount must be > 0.'),
  referenceNumber: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default('')
});

export const reversePurchaseSchema = z.object({
  purchaseId: z.string().uuid('Valid purchase ID is required.'),
  idempotencyKey: z.string().trim().min(8).max(128),
  reason: z.string().trim().min(2, 'Reversal reason is required.').max(240)
});

export const listPurchasesFilterSchema = z
  .object({
    status: z.enum(['all', 'draft', 'confirmed', 'cancelled']).optional().default('all'),
    supplierId: z.string().uuid().optional(),
    search: z.string().trim().max(100).optional().default(''),
    limit: z.number().int().min(1).max(200).optional().default(100)
  })
  .optional()
  .default({ status: 'all', search: '', limit: 100 });

// ==========================================
// Phase 5–7 Validation Schemas
// ==========================================

export const saveExpenseCategorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Category name is required.').max(80),
  description: z.string().trim().max(240).optional().default(''),
  isActive: z.boolean().optional().default(true)
});

export const saveExpenseSchema = z.object({
  id: z.string().uuid().optional(),
  categoryId: z.string().uuid('Valid expense category is required.'),
  description: z.string().trim().min(2, 'Expense description is required.').max(240),
  amountPaise: z.number().int().positive('Expense amount must be > 0 paise.').max(100_000_000),
  expenseDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date.'),
  paymentMethod: z.enum(['cash', 'upi', 'bank_transfer']),
  referenceNumber: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(400).optional().default('')
});

export const cancelExpenseSchema = z.object({
  expenseId: z.string().uuid('Valid expense ID is required.'),
  reason: z.string().trim().min(2, 'Cancellation reason is required.').max(240)
});

export const listExpensesFilterSchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    categoryId: z.string().uuid().optional(),
    status: z.enum(['all', 'active', 'cancelled']).optional().default('all'),
    search: z.string().trim().max(100).optional().default(''),
    limit: z.number().int().min(1).max(300).optional().default(150)
  })
  .optional()
  .default({ status: 'all', search: '', limit: 150 });

export const reportDateRangeSchema = z.object({
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD start date.'),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD end date.')
});

export const setupOwnerAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, underscores, dots, or hyphens.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128)
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required.').max(40),
  password: z.string().min(1, 'Password is required.').max(128)
});

export const saveUserSchema = z.object({
  id: z.string().uuid().optional(),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/),
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  role: z.enum(['owner', 'cashier']),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128).optional(),
  isActive: z.boolean().optional().default(true)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128)
});

export const themePreferenceSchema = z.enum(['light', 'dark', 'system']);
