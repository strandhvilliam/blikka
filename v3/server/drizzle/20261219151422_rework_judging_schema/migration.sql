CREATE TABLE "ballots" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"round_id" uuid NOT NULL,
	"juror_id" uuid,
	"participant_id" uuid,
	"topic_id" uuid,
	"class_id" uuid,
	"division_id" uuid,
	"submitted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ballots_voter_check" CHECK (("juror_id" is not null and "participant_id" is null)
        or ("juror_id" is null and "participant_id" is not null)),
	CONSTRAINT "ballots_slice_check" CHECK ((case when "topic_id" is not null then 1 else 0 end
        + case when "class_id" is not null then 1 else 0 end
        + case when "division_id" is not null then 1 else 0 end) <= 1)
);
--> statement-breakpoint
CREATE TABLE "jurors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"note" text,
	"token_hash" text UNIQUE,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jurors_token_check" CHECK ("revoked_at" is null or "token_hash" is null)
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target" text DEFAULT 'photo' NOT NULL,
	"split_by" text DEFAULT 'none' NOT NULL,
	"voters" text NOT NULL,
	"method" text NOT NULL,
	"max_votes" integer,
	"favorite" boolean DEFAULT false NOT NULL,
	"scale" integer,
	"topic_id" uuid,
	"class_id" uuid,
	"division_id" uuid,
	"source_round_id" uuid,
	"entry_ids" uuid[],
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "rounds_target_check" CHECK ("target" in ('photo', 'series')),
	CONSTRAINT "rounds_split_by_check" CHECK ("split_by" in ('none', 'topic', 'class', 'division')),
	CONSTRAINT "rounds_target_topic_check" CHECK ("target" = 'photo' or ("split_by" <> 'topic' and "topic_id" is null)),
	CONSTRAINT "rounds_split_filter_check" CHECK (not ("split_by" = 'topic' and "topic_id" is not null)
        and not ("split_by" = 'class' and "class_id" is not null)
        and not ("split_by" = 'division' and "division_id" is not null)),
	CONSTRAINT "rounds_source_check" CHECK (("source_round_id" is null and "entry_ids" is null)
        or ("source_round_id" is not null and "entry_ids" is not null and cardinality("entry_ids") >= 1 and "split_by" = 'none' and "topic_id" is null and "class_id" is null and "division_id" is null)),
	CONSTRAINT "rounds_method_check" CHECK (("method" = 'pick' and "max_votes" between 1 and 100 and "scale" is null)
        or ("method" = 'rating' and "scale" in (5, 10) and "max_votes" is null)),
	CONSTRAINT "rounds_voters_check" CHECK ("voters" in ('jury', 'participants')),
	CONSTRAINT "rounds_window_check" CHECK ("closes_at" is null or ("opens_at" is not null and "closes_at" > "opens_at"))
);
--> statement-breakpoint
CREATE TABLE "votes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ballot_id" uuid NOT NULL,
	"submission_id" uuid,
	"participant_id" uuid,
	"value" smallint NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votes_target_check" CHECK (("submission_id" is not null and "participant_id" is null)
        or ("submission_id" is null and "participant_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "judging_entries" DROP CONSTRAINT "judging_entries_round_id_judging_rounds_id_fk";--> statement-breakpoint
ALTER TABLE "judging_voters" DROP CONSTRAINT "judging_voters_round_id_judging_rounds_id_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_voter_id_judging_voters_id_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_round_id_judging_rounds_id_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_round_voter_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_round_entry_fk";--> statement-breakpoint
ALTER TABLE "judging_votes" DROP CONSTRAINT "judging_votes_entry_id_judging_entries_id_fkey";--> statement-breakpoint
DROP TABLE "judging_entries";--> statement-breakpoint
DROP TABLE "judging_rounds";--> statement-breakpoint
DROP TABLE "judging_voters";--> statement-breakpoint
DROP TABLE "judging_votes";--> statement-breakpoint
ALTER TABLE "validation_findings" ALTER COLUMN "details" DROP DEFAULT;--> statement-breakpoint
CREATE INDEX "ballots_round_id_idx" ON "ballots" ("round_id");--> statement-breakpoint
CREATE INDEX "ballots_juror_id_idx" ON "ballots" ("juror_id");--> statement-breakpoint
CREATE INDEX "ballots_participant_id_idx" ON "ballots" ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ballots_juror_slice_unique" ON "ballots" ("round_id","juror_id",coalesce("topic_id", "class_id", "division_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "juror_id" is not null and "revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "ballots_participant_slice_unique" ON "ballots" ("round_id","participant_id",coalesce("topic_id", "class_id", "division_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "participant_id" is not null;--> statement-breakpoint
CREATE INDEX "jurors_competition_id_idx" ON "jurors" ("competition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "jurors_competition_id_email_unique" ON "jurors" ("competition_id","email") WHERE ("revoked_at" is null);--> statement-breakpoint
CREATE INDEX "rounds_competition_id_idx" ON "rounds" ("competition_id");--> statement-breakpoint
CREATE INDEX "rounds_topic_id_idx" ON "rounds" ("topic_id");--> statement-breakpoint
CREATE INDEX "rounds_class_id_idx" ON "rounds" ("class_id");--> statement-breakpoint
CREATE INDEX "rounds_division_id_idx" ON "rounds" ("division_id");--> statement-breakpoint
CREATE INDEX "rounds_source_round_id_idx" ON "rounds" ("source_round_id");--> statement-breakpoint
CREATE INDEX "votes_ballot_id_idx" ON "votes" ("ballot_id");--> statement-breakpoint
CREATE INDEX "votes_submission_id_idx" ON "votes" ("submission_id");--> statement-breakpoint
CREATE INDEX "votes_participant_id_idx" ON "votes" ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "votes_ballot_submission_unique" ON "votes" ("ballot_id","submission_id") WHERE "submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "votes_ballot_participant_unique" ON "votes" ("ballot_id","participant_id") WHERE "participant_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "votes_one_favorite" ON "votes" ("ballot_id") WHERE "favorite";--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_round_id_rounds_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_juror_id_jurors_id_fkey" FOREIGN KEY ("juror_id") REFERENCES "jurors"("id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_topic_id_topics_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_class_id_classes_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_division_id_divisions_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id");--> statement-breakpoint
ALTER TABLE "jurors" ADD CONSTRAINT "jurors_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_topic_id_topics_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_class_id_classes_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_division_id_divisions_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_source_round_id_rounds_id_fkey" FOREIGN KEY ("source_round_id") REFERENCES "rounds"("id");--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_ballot_id_ballots_id_fkey" FOREIGN KEY ("ballot_id") REFERENCES "ballots"("id");--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_submission_id_submissions_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id");--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");