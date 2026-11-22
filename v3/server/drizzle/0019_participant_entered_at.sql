ALTER TABLE "participants" ADD COLUMN "entered_at" timestamp with time zone;--> statement-breakpoint
UPDATE "participants" SET "entered_at" = "created_at";
