CREATE TABLE `expense_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "expense_categories_active_chk" CHECK("expense_categories"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `expense_categories_name_idx` ON `expense_categories` (`archived_at`,`name`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_number` text NOT NULL,
	`category_id` text NOT NULL,
	`category_name_snapshot` text NOT NULL,
	`description` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`expense_date` text NOT NULL,
	`payment_method` text NOT NULL,
	`reference_number` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`cancellation_reason` text DEFAULT '' NOT NULL,
	`cancelled_at` text,
	`created_by` text DEFAULT 'Operator' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `expense_categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "expenses_amount_chk" CHECK("expenses"."amount_paise" > 0),
	CONSTRAINT "expenses_method_chk" CHECK("expenses"."payment_method" IN ('cash', 'upi', 'bank_transfer')),
	CONSTRAINT "expenses_status_chk" CHECK("expenses"."status" IN ('active', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_number_uq` ON `expenses` (`expense_number`);--> statement-breakpoint
CREATE INDEX `expenses_category_idx` ON `expenses` (`category_id`);--> statement-breakpoint
CREATE INDEX `expenses_date_idx` ON `expenses` (`expense_date`);--> statement-breakpoint
CREATE INDEX `expenses_status_idx` ON `expenses` (`status`);--> statement-breakpoint
CREATE TABLE `licenses` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text DEFAULT 'menova-local' NOT NULL,
	`cafe_identifier` text DEFAULT '' NOT NULL,
	`license_key` text,
	`status` text DEFAULT 'trial' NOT NULL,
	`trial_started_at` text NOT NULL,
	`trial_ends_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`issued_at` text,
	`expires_at` text,
	`is_perpetual` integer DEFAULT 0 NOT NULL,
	`signature_verified` integer DEFAULT 0 NOT NULL,
	`machine_fingerprint` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "licenses_status_chk" CHECK("licenses"."status" IN ('trial', 'active', 'expired')),
	CONSTRAINT "licenses_perpetual_chk" CHECK("licenses"."is_perpetual" IN (0, 1)),
	CONSTRAINT "licenses_verified_chk" CHECK("licenses"."signature_verified" IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`role_id` text NOT NULL,
	`permission_key` text NOT NULL,
	`allowed` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "permissions_allowed_chk" CHECK("permissions"."allowed" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `permissions_role_key_uq` ON `permissions` (`role_id`,`permission_key`);--> statement-breakpoint
CREATE INDEX `permissions_role_idx` ON `permissions` (`role_id`);--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "roles_name_chk" CHECK("roles"."name" IN ('owner', 'cashier'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_uq` ON `roles` (`name`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`full_name` text NOT NULL,
	`role_id` text NOT NULL,
	`password_hash` text NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "users_is_active_chk" CHECK("users"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_uq` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_role_idx` ON `users` (`role_id`);