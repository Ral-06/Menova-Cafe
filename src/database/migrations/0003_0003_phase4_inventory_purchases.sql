CREATE TABLE `ingredients` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`unit` text NOT NULL,
	`current_stock_milli` integer DEFAULT 0 NOT NULL,
	`min_stock_milli` integer DEFAULT 0 NOT NULL,
	`cost_per_unit_paise` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "ingredients_min_stock_chk" CHECK("ingredients"."min_stock_milli" >= 0),
	CONSTRAINT "ingredients_cost_chk" CHECK("ingredients"."cost_per_unit_paise" >= 0),
	CONSTRAINT "ingredients_is_active_chk" CHECK("ingredients"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `ingredients_active_idx` ON `ingredients` (`archived_at`,`name`);--> statement-breakpoint
CREATE TABLE `purchase_items` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_id` text NOT NULL,
	`ingredient_id` text NOT NULL,
	`ingredient_name_snapshot` text NOT NULL,
	`unit_snapshot` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`unit_cost_paise` integer NOT NULL,
	`line_total_paise` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "purchase_items_qty_chk" CHECK("purchase_items"."quantity_milli" > 0),
	CONSTRAINT "purchase_items_unit_cost_chk" CHECK("purchase_items"."unit_cost_paise" >= 0),
	CONSTRAINT "purchase_items_line_total_chk" CHECK("purchase_items"."line_total_paise" >= 0)
);
--> statement-breakpoint
CREATE INDEX `purchase_items_purchase_idx` ON `purchase_items` (`purchase_id`);--> statement-breakpoint
CREATE INDEX `purchase_items_ingredient_idx` ON `purchase_items` (`ingredient_id`);--> statement-breakpoint
CREATE TABLE `purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_number` text NOT NULL,
	`supplier_id` text NOT NULL,
	`supplier_name_snapshot` text NOT NULL,
	`invoice_number` text DEFAULT '' NOT NULL,
	`purchase_date` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`paid_paise` integer DEFAULT 0 NOT NULL,
	`due_paise` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`cancellation_reason` text DEFAULT '' NOT NULL,
	`confirmed_at` text,
	`cancelled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "purchases_status_chk" CHECK("purchases"."status" IN ('draft', 'confirmed', 'cancelled')),
	CONSTRAINT "purchases_payment_status_chk" CHECK("purchases"."payment_status" IN ('unpaid', 'partial', 'paid')),
	CONSTRAINT "purchases_total_chk" CHECK("purchases"."total_paise" >= 0),
	CONSTRAINT "purchases_paid_chk" CHECK("purchases"."paid_paise" >= 0),
	CONSTRAINT "purchases_due_chk" CHECK("purchases"."due_paise" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchases_number_uq` ON `purchases` (`purchase_number`);--> statement-breakpoint
CREATE INDEX `purchases_supplier_idx` ON `purchases` (`supplier_id`);--> statement-breakpoint
CREATE INDEX `purchases_status_idx` ON `purchases` (`status`);--> statement-breakpoint
CREATE INDEX `purchases_date_idx` ON `purchases` (`purchase_date`);--> statement-breakpoint
CREATE TABLE `recipe_items` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`ingredient_id` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "recipe_items_qty_chk" CHECK("recipe_items"."quantity_milli" > 0)
);
--> statement-breakpoint
CREATE INDEX `recipe_items_recipe_idx` ON `recipe_items` (`recipe_id`);--> statement-breakpoint
CREATE INDEX `recipe_items_ingredient_idx` ON `recipe_items` (`ingredient_id`);--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`effective_from` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "recipes_version_chk" CHECK("recipes"."version" >= 1),
	CONSTRAINT "recipes_is_active_chk" CHECK("recipes"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `recipes_product_variant_idx` ON `recipes` (`product_id`,`variant_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`ingredient_id` text NOT NULL,
	`movement_type` text NOT NULL,
	`quantity_delta_milli` integer NOT NULL,
	`balance_after_milli` integer NOT NULL,
	`unit_cost_paise` integer DEFAULT 0 NOT NULL,
	`reference_type` text DEFAULT '' NOT NULL,
	`reference_id` text,
	`reason` text NOT NULL,
	`actor_name` text DEFAULT 'Operator' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "stock_movements_type_chk" CHECK("stock_movements"."movement_type" IN ('opening_stock', 'adjustment_in', 'adjustment_out', 'wastage', 'damaged', 'purchase_received', 'purchase_reversal', 'order_deduction', 'order_restoration')),
	CONSTRAINT "stock_movements_cost_chk" CHECK("stock_movements"."unit_cost_paise" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_movements_idempotency_uq` ON `stock_movements` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `stock_movements_ingredient_idx` ON `stock_movements` (`ingredient_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `stock_movements_ref_idx` ON `stock_movements` (`reference_type`,`reference_id`);--> statement-breakpoint
CREATE TABLE `supplier_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`idempotency_key` text NOT NULL,
	`supplier_id` text NOT NULL,
	`purchase_id` text,
	`payment_kind` text NOT NULL,
	`method` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`reference_number` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "supplier_payments_kind_chk" CHECK("supplier_payments"."payment_kind" IN ('purchase_payment', 'balance_settlement', 'reversal')),
	CONSTRAINT "supplier_payments_method_chk" CHECK("supplier_payments"."method" IN ('cash', 'upi', 'bank_transfer')),
	CONSTRAINT "supplier_payments_amount_chk" CHECK("supplier_payments"."amount_paise" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_payments_idempotency_uq` ON `supplier_payments` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `supplier_payments_supplier_idx` ON `supplier_payments` (`supplier_id`);--> statement-breakpoint
CREATE INDEX `supplier_payments_purchase_idx` ON `supplier_payments` (`purchase_id`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`contact_person` text DEFAULT '' NOT NULL,
	`phone` text NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`total_purchased_paise` integer DEFAULT 0 NOT NULL,
	`total_paid_paise` integer DEFAULT 0 NOT NULL,
	`outstanding_balance_paise` integer DEFAULT 0 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "suppliers_purchased_chk" CHECK("suppliers"."total_purchased_paise" >= 0),
	CONSTRAINT "suppliers_paid_chk" CHECK("suppliers"."total_paid_paise" >= 0),
	CONSTRAINT "suppliers_outstanding_chk" CHECK("suppliers"."outstanding_balance_paise" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_phone_uq` ON `suppliers` (`phone`);--> statement-breakpoint
CREATE INDEX `suppliers_name_idx` ON `suppliers` (`name`);