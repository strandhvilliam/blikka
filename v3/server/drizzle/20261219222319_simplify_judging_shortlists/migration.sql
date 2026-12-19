CREATE TABLE "ballot_stars" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ballot_id" uuid NOT NULL,
	"submission_id" uuid,
	"participant_id" uuid,
	"stars" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ballot_stars_target_check" CHECK (("submission_id" is not null and "participant_id" is null)
        or ("submission_id" is null and "participant_id" is not null)),
	CONSTRAINT "ballot_stars_range_check" CHECK ("stars" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_split_filter_check";--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_method_check";--> statement-breakpoint
DROP INDEX "votes_one_favorite";--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "shortlist_size" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "ranking" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "votes" ADD COLUMN "rank" smallint;--> statement-breakpoint
UPDATE "rounds" SET "shortlist_size" = LEAST(100, GREATEST(1, COALESCE("max_votes", 1))), "ranking" = CASE WHEN LEAST(100, GREATEST(1, COALESCE("max_votes", 1))) > 1 AND "favorite" THEN 'favorite' ELSE 'none' END;--> statement-breakpoint
UPDATE "votes" v SET "rank" = 1 FROM "ballots" b JOIN "rounds" r ON r."id" = b."round_id" WHERE v."ballot_id" = b."id" AND v."favorite" = true AND r."ranking" = 'favorite';--> statement-breakpoint
UPDATE "rounds" SET "topic_id" = null, "class_id" = null, "division_id" = null WHERE "source_round_id" is null AND ("topic_id" is not null OR "class_id" is not null OR "division_id" is not null);--> statement-breakpoint
UPDATE "rounds" SET "class_id" = null, "division_id" = null WHERE "source_round_id" is not null AND "topic_id" is not null;--> statement-breakpoint
UPDATE "rounds" SET "division_id" = null WHERE "source_round_id" is not null AND "class_id" is not null;--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "method";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "max_votes";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "favorite";--> statement-breakpoint
ALTER TABLE "rounds" DROP COLUMN "scale";--> statement-breakpoint
ALTER TABLE "votes" DROP COLUMN "value";--> statement-breakpoint
ALTER TABLE "votes" DROP COLUMN "favorite";--> statement-breakpoint
ALTER TABLE "jurors" DROP COLUMN "note";--> statement-breakpoint
ALTER TABLE "jurors" DROP COLUMN "expires_at";--> statement-breakpoint
CREATE INDEX "ballot_stars_ballot_id_idx" ON "ballot_stars" ("ballot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ballot_stars_ballot_submission_unique" ON "ballot_stars" ("ballot_id","submission_id") WHERE "submission_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ballot_stars_ballot_participant_unique" ON "ballot_stars" ("ballot_id","participant_id") WHERE "participant_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "votes_ballot_rank_unique" ON "votes" ("ballot_id","rank") WHERE "rank" is not null;--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD CONSTRAINT "ballot_stars_ballot_id_ballots_id_fkey" FOREIGN KEY ("ballot_id") REFERENCES "ballots"("id");--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD CONSTRAINT "ballot_stars_submission_id_submissions_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id");--> statement-breakpoint
ALTER TABLE "ballot_stars" ADD CONSTRAINT "ballot_stars_participant_id_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_shortlist_check" CHECK ("shortlist_size" between 1 and 100 and "ranking" in ('none', 'favorite', 'ranked') and ("shortlist_size" > 1 or "ranking" = 'none'));--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_rank_check" CHECK ("rank" is null or "rank" >= 1);--> statement-breakpoint
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_source_check", ADD CONSTRAINT "rounds_source_check" CHECK (("source_round_id" is null and "entry_ids" is null and "topic_id" is null and "class_id" is null and "division_id" is null)
        or ("source_round_id" is not null and "entry_ids" is not null and cardinality("entry_ids") >= 1 and "split_by" = 'none' and (case when "topic_id" is not null then 1 else 0 end + case when "class_id" is not null then 1 else 0 end + case when "division_id" is not null then 1 else 0 end) <= 1));