CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`actor_name` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`details_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_logs_entity_idx` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_created_at_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `cafes` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`state` text DEFAULT '' NOT NULL,
	`postal_code` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`logo_data_url` text,
	`currency_code` text DEFAULT 'INR' NOT NULL,
	`currency_symbol` text DEFAULT '₹' NOT NULL,
	`timezone` text DEFAULT 'Asia/Kolkata' NOT NULL,
	`receipt_header` text DEFAULT '' NOT NULL,
	`receipt_footer` text DEFAULT 'Thank you for visiting!' NOT NULL,
	`is_initialized` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "cafes_is_initialized_chk" CHECK("cafes"."is_initialized" IN (0, 1)),
	CONSTRAINT "cafes_currency_code_chk" CHECK(length("cafes"."currency_code") = 3)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`category` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "settings_category_chk" CHECK("settings"."category" IN ('business', 'pos', 'receipt', 'system', 'backup', 'tax'))
);
--> statement-breakpoint
CREATE INDEX `settings_category_idx` ON `settings` (`category`);