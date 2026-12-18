CREATE TABLE "validation_findings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"rule" text NOT NULL,
	"code" text NOT NULL,
	"severity" text NOT NULL,
	"outcome" text NOT NULL,
	"topic_ids" jsonb DEFAULT '[]' NOT NULL,
	"photo_ids" jsonb DEFAULT '[]' NOT NULL,
	"details" jsonb DEFAULT '{}' NOT NULL,
	"overruled_at" timestamp with time zone,
	"overruled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "validation_findings_severity_check" CHECK ("severity" in ('warning', 'error')),
	CONSTRAINT "validation_findings_outcome_check" CHECK ("outcome" in ('failed', 'not_run'))
);
--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "validation_rules" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "validation_status" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "validation_flag_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "header_hash" text;--> statement-breakpoint
CREATE INDEX "validation_findings_participant_id_idx" ON "validation_findings" ("participant_id");--> statement-breakpoint
CREATE INDEX "validation_findings_competition_id_idx" ON "validation_findings" ("competition_id");--> statement-breakpoint
ALTER TABLE "validation_findings" ADD CONSTRAINT "validation_findings_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "validation_findings" ADD CONSTRAINT "validation_findings_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "validation_findings" ADD CONSTRAINT "validation_findings_overruled_by_user_id_fkey" FOREIGN KEY ("overruled_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_validation_status_check" CHECK ("validation_status" in ('none', 'passed', 'unverified', 'flagged'));--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_validation_flag_count_check" CHECK ("validation_flag_count" >= 0);