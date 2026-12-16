CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"participant_id" uuid NOT NULL,
	"object_key" text NOT NULL UNIQUE,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"etag" text NOT NULL,
	"exif" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photos_byte_size_check" CHECK ("byte_size" > 0)
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "photo_id" uuid;--> statement-breakpoint
CREATE INDEX "photos_participant_id_idx" ON "photos" ("participant_id");--> statement-breakpoint
CREATE INDEX "submissions_photo_id_idx" ON "submissions" ("photo_id");--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_photo_id_photos_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photos"("id");