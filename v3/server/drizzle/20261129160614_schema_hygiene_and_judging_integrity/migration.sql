SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_slug_unique";--> statement-breakpoint
DROP INDEX "participants_guest_token_hash_idx";--> statement-breakpoint
ALTER TABLE "organization_members" DROP CONSTRAINT "organization_members_organization_id_user_id_pk";--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "access_token_expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "refresh_token_expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "competitions" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "competitions" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "competitions" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "competitions" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "competitions" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "judging_rounds" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "judging_rounds" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "judging_rounds" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "judging_rounds" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "judging_rounds" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "judging_voters" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_voters" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_invitations" ALTER COLUMN "expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_invitations" ALTER COLUMN "accepted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_invitations" ALTER COLUMN "revoked_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_invitations" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_invitations" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "organization_members" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_members" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "organization_members" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "otp_sends" ALTER COLUMN "window_start" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "verification" ALTER COLUMN "expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "verification" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "verification" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "verification" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "verification" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "judging_entries" ADD COLUMN "number" integer;--> statement-breakpoint
UPDATE "judging_entries" e SET "number" = ranked.n FROM (SELECT "round_id", "submission_id", row_number() OVER (PARTITION BY "round_id" ORDER BY "submission_id") AS n FROM "judging_entries") ranked WHERE e."round_id" = ranked."round_id" AND e."submission_id" = ranked."submission_id";--> statement-breakpoint
ALTER TABLE "judging_entries" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD COLUMN "round_id" uuid;--> statement-breakpoint
UPDATE "judging_votes" v SET "round_id" = jv."round_id" FROM "judging_voters" jv WHERE jv."id" = v."voter_id";--> statement-breakpoint
ALTER TABLE "judging_votes" ALTER COLUMN "round_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_members" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "source" text DEFAULT 'self' NOT NULL;--> statement-breakpoint
UPDATE "participants" SET "source" = 'organizer' WHERE "registered_at" IS NULL OR "created_at" < "registered_at";--> statement-breakpoint
ALTER TABLE "judging_voters" ADD CONSTRAINT "judging_voters_round_id_id_unique" UNIQUE("round_id","id");--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_round_id_judging_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."judging_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_round_voter_fk" FOREIGN KEY ("round_id","voter_id") REFERENCES "public"."judging_voters"("round_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_round_entry_fk" FOREIGN KEY ("round_id","submission_id") REFERENCES "public"."judging_entries"("round_id","submission_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "competitions_slug_unique" ON "competitions" USING btree ("slug") WHERE "competitions"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "judging_entries_round_id_number_unique" ON "judging_entries" USING btree ("round_id","number");--> statement-breakpoint
CREATE INDEX "judging_rounds_topic_id_idx" ON "judging_rounds" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "judging_rounds_class_id_idx" ON "judging_rounds" USING btree ("class_id");--> statement-breakpoint
CREATE INDEX "judging_rounds_division_id_idx" ON "judging_rounds" USING btree ("division_id");--> statement-breakpoint
CREATE INDEX "judging_rounds_source_round_id_idx" ON "judging_rounds" USING btree ("source_round_id");--> statement-breakpoint
CREATE INDEX "judging_votes_round_id_idx" ON "judging_votes" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "organization_invitations_invited_by_idx" ON "organization_invitations" USING btree ("invited_by");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_org_user_live_unique" ON "organization_members" USING btree ("organization_id","user_id") WHERE "organization_members"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "participants_guest_token_hash_unique" ON "participants" USING btree ("guest_token_hash") WHERE "participants"."guest_token_hash" is not null;--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_number_check" CHECK ("judging_entries"."number" >= 1);--> statement-breakpoint
ALTER TABLE "judging_voters" ADD CONSTRAINT "judging_voters_kind_check" CHECK (("judging_voters"."participant_id" is not null and "judging_voters"."token_hash" is null) or ("judging_voters"."participant_id" is null and "judging_voters"."name" is not null and "judging_voters"."email" is not null));--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_source_check" CHECK ("participants"."source" in ('self', 'organizer'));--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_position_check" CHECK ("topics"."position" >= 1);