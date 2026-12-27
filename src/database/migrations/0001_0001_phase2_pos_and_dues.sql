CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "categories_is_active_chk" CHECK("categories"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `categories_sort_idx` ON `categories` (`archived_at`,`sort_order`,`name`);--> statement-breakpoint
CREATE TABLE `customer_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`order_id` text,
	`payment_id` text,
	`entry_type` text NOT NULL,
	`debit_paise` integer DEFAULT 0 NOT NULL,
	`credit_paise` integer DEFAULT 0 NOT NULL,
	`balance_after_paise` integer NOT NULL,
	`description` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "customer_ledger_type_chk" CHECK("customer_ledger"."entry_type" IN ('order_charge', 'payment_received', 'due_settlement', 'refund_credit', 'order_reversal')),
	CONSTRAINT "customer_ledger_debit_chk" CHECK("customer_ledger"."debit_paise" >= 0),
	CONSTRAINT "customer_ledger_credit_chk" CHECK("customer_ledger"."credit_paise" >= 0),
	CONSTRAINT "customer_ledger_balance_chk" CHECK("customer_ledger"."balance_after_paise" >= 0)
);
--> statement-breakpoint
CREATE INDEX `customer_ledger_customer_idx` ON `customer_ledger` (`customer_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`total_purchased_paise` integer DEFAULT 0 NOT NULL,
	`total_paid_paise` integer DEFAULT 0 NOT NULL,
	`outstanding_balance_paise` integer DEFAULT 0 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "customers_purchased_chk" CHECK("customers"."total_purchased_paise" >= 0),
	CONSTRAINT "customers_paid_chk" CHECK("customers"."total_paid_paise" >= 0),
	CONSTRAINT "customers_outstanding_chk" CHECK("customers"."outstanding_balance_paise" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_uq` ON `customers` (`phone`);--> statement-breakpoint
CREATE INDEX `customers_outstanding_idx` ON `customers` (`outstanding_balance_paise`);--> statement-breakpoint
CREATE INDEX `customers_name_idx` ON `customers` (`name`);--> statement-breakpoint
CREATE TABLE `dining_tables` (
	`id` text PRIMARY KEY NOT NULL,
	`hall_id` text NOT NULL,
	`table_number` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`capacity` integer DEFAULT 4 NOT NULL,
	`status` text DEFAULT 'available' NOT NULL,
	`reserved_allowed` integer DEFAULT 1 NOT NULL,
	`active_order_id` text,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hall_id`) REFERENCES `halls`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "dining_tables_capacity_chk" CHECK("dining_tables"."capacity" >= 1),
	CONSTRAINT "dining_tables_status_chk" CHECK("dining_tables"."status" IN ('available', 'occupied', 'reserved')),
	CONSTRAINT "dining_tables_reserved_chk" CHECK("dining_tables"."reserved_allowed" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `dining_tables_hall_idx` ON `dining_tables` (`hall_id`,`archived_at`);--> statement-breakpoint
CREATE INDEX `dining_tables_status_idx` ON `dining_tables` (`status`);--> statement-breakpoint
CREATE TABLE `halls` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `halls_sort_idx` ON `halls` (`archived_at`,`sort_order`,`name`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text,
	`product_name_snapshot` text NOT NULL,
	`variant_name_snapshot` text DEFAULT '' NOT NULL,
	`unit_price_paise` integer NOT NULL,
	`quantity` integer NOT NULL,
	`line_total_paise` integer NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "order_items_unit_price_chk" CHECK("order_items"."unit_price_paise" >= 0),
	CONSTRAINT "order_items_quantity_chk" CHECK("order_items"."quantity" >= 1),
	CONSTRAINT "order_items_line_total_chk" CHECK("order_items"."line_total_paise" >= 0)
);
--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_number` text NOT NULL,
	`bill_number` text,
	`order_type` text NOT NULL,
	`table_id` text,
	`table_label` text DEFAULT '' NOT NULL,
	`customer_id` text,
	`customer_name` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`subtotal_paise` integer DEFAULT 0 NOT NULL,
	`discount_type` text DEFAULT 'none' NOT NULL,
	`discount_value` integer DEFAULT 0 NOT NULL,
	`discount_paise` integer DEFAULT 0 NOT NULL,
	`tax_rate_bps` integer DEFAULT 0 NOT NULL,
	`tax_paise` integer DEFAULT 0 NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`paid_paise` integer DEFAULT 0 NOT NULL,
	`due_paise` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`cancellation_reason` text DEFAULT '' NOT NULL,
	`billed_at` text,
	`completed_at` text,
	`cancelled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`table_id`) REFERENCES `dining_tables`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "orders_type_chk" CHECK("orders"."order_type" IN ('dine_in', 'takeaway')),
	CONSTRAINT "orders_status_chk" CHECK("orders"."status" IN ('draft', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled')),
	CONSTRAINT "orders_payment_status_chk" CHECK("orders"."payment_status" IN ('unpaid', 'partial', 'paid', 'refunded')),
	CONSTRAINT "orders_discount_type_chk" CHECK("orders"."discount_type" IN ('none', 'flat', 'percent')),
	CONSTRAINT "orders_subtotal_chk" CHECK("orders"."subtotal_paise" >= 0),
	CONSTRAINT "orders_discount_val_chk" CHECK("orders"."discount_value" >= 0),
	CONSTRAINT "orders_discount_paise_chk" CHECK("orders"."discount_paise" >= 0),
	CONSTRAINT "orders_tax_bps_chk" CHECK("orders"."tax_rate_bps" >= 0),
	CONSTRAINT "orders_tax_paise_chk" CHECK("orders"."tax_paise" >= 0),
	CONSTRAINT "orders_total_chk" CHECK("orders"."total_paise" >= 0),
	CONSTRAINT "orders_paid_chk" CHECK("orders"."paid_paise" >= 0),
	CONSTRAINT "orders_due_chk" CHECK("orders"."due_paise" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_number_uq` ON `orders` (`order_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_bill_number_uq` ON `orders` (`bill_number`);--> statement-breakpoint
CREATE INDEX `orders_status_idx` ON `orders` (`status`);--> statement-breakpoint
CREATE INDEX `orders_payment_status_idx` ON `orders` (`payment_status`);--> statement-breakpoint
CREATE INDEX `orders_table_idx` ON `orders` (`table_id`);--> statement-breakpoint
CREATE INDEX `orders_customer_idx` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE INDEX `orders_created_at_idx` ON `orders` (`created_at`);--> statement-breakpoint
CREATE TABLE `payment_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`payment_id` text NOT NULL,
	`order_id` text,
	`tender_method` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`reference_number` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payment_allocations_tender_chk" CHECK("payment_allocations"."tender_method" IN ('cash', 'upi')),
	CONSTRAINT "payment_allocations_amount_chk" CHECK("payment_allocations"."amount_paise" > 0)
);
--> statement-breakpoint
CREATE INDEX `payment_allocations_payment_idx` ON `payment_allocations` (`payment_id`);--> statement-breakpoint
CREATE INDEX `payment_allocations_order_idx` ON `payment_allocations` (`order_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`order_id` text,
	`customer_id` text,
	`payment_kind` text NOT NULL,
	`method` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`reference_number` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payments_kind_chk" CHECK("payments"."payment_kind" IN ('order_payment', 'due_settlement', 'refund')),
	CONSTRAINT "payments_method_chk" CHECK("payments"."method" IN ('cash', 'upi', 'split')),
	CONSTRAINT "payments_amount_chk" CHECK("payments"."amount_paise" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_idempotency_uq` ON `payments` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `payments_order_idx` ON `payments` (`order_id`);--> statement-breakpoint
CREATE INDEX `payments_customer_idx` ON `payments` (`customer_id`);--> statement-breakpoint
CREATE INDEX `payments_created_at_idx` ON `payments` (`created_at`);--> statement-breakpoint
CREATE TABLE `product_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`price_paise` integer NOT NULL,
	`is_default` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_variants_price_paise_chk" CHECK("product_variants"."price_paise" >= 0),
	CONSTRAINT "product_variants_is_default_chk" CHECK("product_variants"."is_default" IN (0, 1)),
	CONSTRAINT "product_variants_is_active_chk" CHECK("product_variants"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `product_variants_product_idx` ON `product_variants` (`product_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`price_paise` integer NOT NULL,
	`image_data_url` text,
	`is_available` integer DEFAULT 1 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "products_price_paise_chk" CHECK("products"."price_paise" >= 0),
	CONSTRAINT "products_is_available_chk" CHECK("products"."is_available" IN (0, 1)),
	CONSTRAINT "products_is_active_chk" CHECK("products"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `products_active_idx` ON `products` (`archived_at`,`is_active`,`name`);