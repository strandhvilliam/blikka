ALTER TABLE "participants" RENAME COLUMN "entered_at" TO "registered_at";--> statement-breakpoint
CREATE INDEX "participants_guest_token_hash_idx" ON "participants" USING btree ("guest_token_hash");