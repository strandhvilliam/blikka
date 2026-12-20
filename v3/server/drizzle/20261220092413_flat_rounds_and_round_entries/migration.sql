SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DELETE FROM "ballot_stars";--> statement-breakpoint
DELETE FROM "votes";--> statement-breakpoint
DELETE FROM "ballots";--> statement-breakpoint
DELETE FROM "rounds";--> statement-breakpoint
CREATE TABLE "round_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"round_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"submission_id" uuid,
	"entry_number" integer NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "round_entries_numbers_check" CHECK ("entry_number" >= 1 and "position" >= 1)
);
--> statement-breakpoint
CREATE TABLE "round_jurors" (
	"round_id" uuid,
	"juror_id" uuid,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "round_jurors_pkey" PRIMARY KEY("round_id","juror_id")
);
--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP CONSTRAINT "ballot_stars_submission_id_submissions_id_fkey";--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP CONSTRAINT "ballot_stars_participant_id_participants_id_fkey";--> statement-breakpoint
ALTER TABLE "votes" DROP CONSTRAINT "votes_submission_id_submissions_id_fkey";--> statement-breakpoint
ALTER TABLE "votes" DROP CONSTRAINT "votes_participant_id_participants_id_fkey";--> statement-breakpoint
ALTER TABLE "ballots" DROP CONSTRAINT "ballots_topic_id_topics_id_fkey";--> statement-breakpoint
ALTER TABLE "ballots" DROP CONSTRAINT "ballots_class_id_classes_id_fkey";--> statement-breakpoint
ALTER TABLE "ballots" DROP CONSTRAINT "ballots_division_id_divisions_id_fkey";--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_split_by_check";--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_target_topic_check";--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_source_check";--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_window_check";--> statement-breakpoint
ALTER TABLE "ballots" DROP CONSTRAINT "ballots_slice_check";--> statement-breakpoint
ALTER TABLE "votes" DROP CONSTRAINT "votes_target_check";--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP CONSTRAINT "ballot_stars_target_check";--> statement-breakpoint
DROP INDEX "ballot_stars_ballot_id_idx";--> statement-breakpoint
DROP INDEX "ballot_stars_ballot_submission_unique";--> statement-breakpoint
DROP INDEX "ballot_stars_ballot_participant_unique";--> statement-breakpoint
DROP INDEX "ballots_juror_slice_unique";--> statement-breakpoint
DROP INDEX "ballots_participant_slice_unique";--> statement-breakpoint
DROP INDEX "votes_submission_id_idx";--> statement-breakpoint
DROP INDEX "votes_participant_id_idx";--> statement-breakpoint
DROP INDEX "votes_ballot_submission_unique";--> statement-breakpoint
DROP INDEX "votes_ballot_participant_unique";--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD COLUMN "entry_id" uuid;--> statement-breakpoint
ALTER TABLE "ballots" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "jurors" ADD COLUMN "invited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jurors" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "position" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "scope" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "votes" ADD COLUMN "entry_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP COLUMN "id";--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP COLUMN "submission_id";--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP COLUMN "participant_id";--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "ballots" DROP COLUMN "topic_id";--> statement-breakpoint
ALTER TABLE "ballots" DROP COLUMN "class_id";--> statement-breakpoint
ALTER TABLE "ballots" DROP COLUMN "division_id";--> statement-breakpoint
ALTER TABLE "ballots" DROP COLUMN "revoked_at";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "split_by";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "entry_ids";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "opens_at";--> statement-breakpoint
ALTER TABLE "votes" DROP COLUMN "submission_id";--> statement-breakpoint
ALTER TABLE "votes" DROP COLUMN "participant_id";--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD PRIMARY KEY ("ballot_id","entry_id");--> statement-breakpoint
ALTER TABLE "jurors" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
DROP INDEX "jurors_competition_id_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "jurors_competition_id_email_unique" ON "jurors" ("competition_id","email") WHERE "email" is not null and "revoked_at" is null;--> statement-breakpoint
CREATE INDEX "ballot_stars_entry_id_idx" ON "ballot_stars" ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ballots_round_juror_unique" ON "ballots" ("round_id","juror_id") WHERE "juror_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ballots_round_participant_unique" ON "ballots" ("round_id","participant_id") WHERE "participant_id" is not null;--> statement-breakpoint
CREATE INDEX "round_entries_round_id_position_idx" ON "round_entries" ("round_id","position");--> statement-breakpoint
CREATE INDEX "round_entries_participant_id_idx" ON "round_entries" ("participant_id");--> statement-breakpoint
CREATE INDEX "round_entries_submission_id_idx" ON "round_entries" ("submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entries_round_id_entry_number_unique" ON "round_entries" ("round_id","entry_number");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entries_round_submission_unique" ON "round_entries" ("round_id","submission_id") WHERE "submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "round_entries_round_participant_unique" ON "round_entries" ("round_id","participant_id") WHERE ("submission_id" is null);--> statement-breakpoint
CREATE INDEX "round_jurors_juror_id_idx" ON "round_jurors" ("juror_id");--> statement-breakpoint
CREATE INDEX "votes_entry_id_idx" ON "votes" ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "votes_ballot_entry_unique" ON "votes" ("ballot_id","entry_id");--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD CONSTRAINT "ballot_stars_entry_id_round_entries_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "round_entries"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_round_id_rounds_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_submission_id_submissions_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id");--> statement-breakpoint
ALTER TABLE "round_jurors" ADD CONSTRAINT "round_jurors_round_id_rounds_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "round_jurors" ADD CONSTRAINT "round_jurors_juror_id_jurors_id_fkey" FOREIGN KEY ("juror_id") REFERENCES "jurors"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_entry_id_round_entries_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "round_entries"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ballots" DROP CONSTRAINT "ballots_round_id_rounds_id_fkey", ADD CONSTRAINT "ballots_round_id_rounds_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "votes" DROP CONSTRAINT "votes_ballot_id_ballots_id_fkey", ADD CONSTRAINT "votes_ballot_id_ballots_id_fkey" FOREIGN KEY ("ballot_id") REFERENCES "ballots"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ballot_stars" DROP CONSTRAINT "ballot_stars_ballot_id_ballots_id_fkey", ADD CONSTRAINT "ballot_stars_ballot_id_ballots_id_fkey" FOREIGN KEY ("ballot_id") REFERENCES "ballots"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_position_check" CHECK ("position" >= 1);--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_status_check" CHECK ("status" in ('draft', 'open', 'closed'));--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_scope_check" CHECK ("scope" in ('all', 'topic', 'class', 'custom'));--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_scope_refs_check" CHECK (("scope" = 'topic' and "topic_id" is not null and "class_id" is null and "target" = 'photo')
        or ("scope" = 'class' and "class_id" is not null and "topic_id" is null and "target" = 'series')
        or ("scope" in ('all', 'custom') and "topic_id" is null and "class_id" is null));