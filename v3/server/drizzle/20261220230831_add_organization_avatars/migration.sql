SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "avatar_key" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "avatar_content_type" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "avatar_etag" text;
