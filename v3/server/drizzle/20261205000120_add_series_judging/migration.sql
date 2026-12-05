SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_round_entry_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_submission_id_submissions_id_fk";--> statement-breakpoint
DROP INDEX "judging_votes_submission_id_idx";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_voter_id_submission_id_pk";--> statement-breakpoint
ALTER TABLE "judging_entries" DROP CONSTRAINT "judging_entries_round_id_submission_id_pk";--> statement-breakpoint
ALTER TABLE "judging_entries" ADD COLUMN "id" uuid DEFAULT uuidv7() NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_entries" ADD COLUMN "participant_id" uuid;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD COLUMN "target" text DEFAULT 'photo' NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD COLUMN "entry_id" uuid;--> statement-breakpoint
UPDATE "judging_votes" v SET "entry_id" = e."id" FROM "judging_entries" e WHERE e."round_id" = v."round_id" AND e."submission_id" = v."submission_id";--> statement-breakpoint
ALTER TABLE "judging_votes" ALTER COLUMN "entry_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_entries" ADD PRIMARY KEY ("id");--> statement-breakpoint
ALTER TABLE "judging_votes" ADD PRIMARY KEY ("voter_id","entry_id");--> statement-breakpoint
ALTER TABLE "judging_votes" DROP COLUMN "submission_id";--> statement-breakpoint
ALTER TABLE "judging_entries" ALTER COLUMN "submission_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_round_id_id_unique" UNIQUE("round_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "judging_entries_round_id_submission_id_unique" ON "judging_entries" ("round_id","submission_id") WHERE "submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "judging_entries_round_id_participant_id_unique" ON "judging_entries" ("round_id","participant_id") WHERE "participant_id" is not null;--> statement-breakpoint
CREATE INDEX "judging_entries_participant_id_idx" ON "judging_entries" ("participant_id");--> statement-breakpoint
CREATE INDEX "judging_votes_entry_id_idx" ON "judging_votes" ("entry_id");--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_entry_id_judging_entries_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "judging_entries"("id");--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_round_entry_fk" FOREIGN KEY ("round_id","entry_id") REFERENCES "judging_entries"("round_id","id");--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_target_check" CHECK (("submission_id" is not null and "participant_id" is null) or ("submission_id" is null and "participant_id" is not null));--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_target_check" CHECK ("target" in ('photo', 'series'));--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_target_topic_check" CHECK ("target" = 'photo' or "topic_id" is null);
