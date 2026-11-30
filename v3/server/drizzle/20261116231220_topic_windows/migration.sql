ALTER TABLE "topics" ADD COLUMN "opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_window_check" CHECK ("topics"."closes_at" > "topics"."opens_at");