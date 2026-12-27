CREATE TABLE `kitchen_ticket_items` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_id` text NOT NULL,
	`order_item_id` text,
	`product_id` text NOT NULL,
	`variant_id` text,
	`product_name_snapshot` text NOT NULL,
	`variant_name_snapshot` text DEFAULT '' NOT NULL,
	`quantity` integer NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`cancellation_reason` text DEFAULT '' NOT NULL,
	`cancelled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `kitchen_tickets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "kitchen_ticket_items_qty_chk" CHECK("kitchen_ticket_items"."quantity" >= 1),
	CONSTRAINT "kitchen_ticket_items_status_chk" CHECK("kitchen_ticket_items"."status" IN ('active', 'cancelled'))
);
--> statement-breakpoint
CREATE INDEX `kitchen_ticket_items_ticket_idx` ON `kitchen_ticket_items` (`ticket_id`);--> statement-breakpoint
CREATE TABLE `kitchen_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_number` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`order_id` text NOT NULL,
	`order_number_snapshot` text NOT NULL,
	`order_type` text NOT NULL,
	`table_id` text,
	`table_label_snapshot` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`cancellation_reason` text DEFAULT '' NOT NULL,
	`reprint_count` integer DEFAULT 0 NOT NULL,
	`last_printed_at` text,
	`prepared_at` text,
	`ready_at` text,
	`served_at` text,
	`cancelled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`table_id`) REFERENCES `dining_tables`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "kitchen_tickets_order_type_chk" CHECK("kitchen_tickets"."order_type" IN ('dine_in', 'takeaway')),
	CONSTRAINT "kitchen_tickets_status_chk" CHECK("kitchen_tickets"."status" IN ('pending', 'preparing', 'ready', 'served', 'cancelled')),
	CONSTRAINT "kitchen_tickets_reprint_chk" CHECK("kitchen_tickets"."reprint_count" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `kitchen_tickets_number_uq` ON `kitchen_tickets` (`ticket_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `kitchen_tickets_idempotency_uq` ON `kitchen_tickets` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `kitchen_tickets_order_idx` ON `kitchen_tickets` (`order_id`);--> statement-breakpoint
CREATE INDEX `kitchen_tickets_status_idx` ON `kitchen_tickets` (`status`);--> statement-breakpoint
CREATE INDEX `kitchen_tickets_created_at_idx` ON `kitchen_tickets` (`created_at`);