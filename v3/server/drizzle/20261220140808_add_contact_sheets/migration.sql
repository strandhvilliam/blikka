CREATE TABLE "contact_sheets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"paper_size" text DEFAULT 'a4' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"batch_id" uuid,
	"object_key" text,
	"byte_size" integer,
	"photo_count" integer DEFAULT 0 NOT NULL,
	"page_count" integer,
	"error" text,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_sheets_paper_size_check" CHECK ("paper_size" in ('a4', 'a3')),
	CONSTRAINT "contact_sheets_status_check" CHECK ("status" in ('pending', 'rendering', 'ready', 'failed')),
	CONSTRAINT "contact_sheets_byte_size_check" CHECK ("byte_size" is null or "byte_size" > 0),
	CONSTRAINT "contact_sheets_photo_count_check" CHECK ("photo_count" >= 0),
	CONSTRAINT "contact_sheets_page_count_check" CHECK ("page_count" is null or "page_count" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "contact_sheets_participant_paper_unique" ON "contact_sheets" ("participant_id","paper_size");--> statement-breakpoint
CREATE INDEX "contact_sheets_competition_id_idx" ON "contact_sheets" ("competition_id");--> statement-breakpoint
CREATE INDEX "contact_sheets_competition_status_idx" ON "contact_sheets" ("competition_id","status");--> statement-breakpoint
ALTER TABLE "contact_sheets" ADD CONSTRAINT "contact_sheets_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "contact_sheets" ADD CONSTRAINT "contact_sheets_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");