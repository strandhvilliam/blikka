DROP INDEX "contact_sheets_participant_paper_unique";--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "contact_sheet_config" jsonb;--> statement-breakpoint
ALTER TABLE "contact_sheets" ADD COLUMN "config_hash" text;--> statement-breakpoint
ALTER TABLE "contact_sheets" ADD COLUMN "config_snapshot" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_sheets_participant_unique" ON "contact_sheets" ("participant_id");--> statement-breakpoint
ALTER TABLE "contact_sheets" DROP CONSTRAINT "contact_sheets_paper_size_check", ADD CONSTRAINT "contact_sheets_paper_size_check" CHECK ("paper_size" in ('classic', 'a3', '305x425', 'a4', 'editorial_4x5', 'landscape_3x2', 'square_1x1', 'wide_16x9', 'custom'));