ALTER TABLE `channels` ADD `auth_tier` text DEFAULT 'mock' NOT NULL;--> statement-breakpoint
ALTER TABLE `channels` ADD `instance_url` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `gateway_provider_id` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `gateway_connection_owner_user_id` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `connection_state` text DEFAULT 'connected' NOT NULL;--> statement-breakpoint
ALTER TABLE `channels` ADD `last_health_check_at` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `last_health_error` text;