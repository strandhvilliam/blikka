ALTER TABLE "participants" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "note_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "note_updated_by" uuid;--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_note_updated_by_user_id_fkey" FOREIGN KEY ("note_updated_by") REFERENCES "user"("id") ON DELETE SET NULL;