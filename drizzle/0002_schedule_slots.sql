CREATE TABLE `schedule_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`channel_id` text,
	`day_of_week` integer NOT NULL,
	`time_of_day` text NOT NULL,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `schedule_slots_org_channel_day_idx` ON `schedule_slots` (`org_id`,`channel_id`,`day_of_week`);