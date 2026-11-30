DROP INDEX "organization_invitations_open_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "organization_invitations_open_unique" ON "organization_invitations" ("organization_id","email") WHERE "accepted_at" is null and "revoked_at" is null;--> statement-breakpoint
DROP INDEX "organization_members_one_owner";--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_one_owner" ON "organization_members" ("organization_id") WHERE "role" = 'owner' and "deleted_at" is null;--> statement-breakpoint
DROP INDEX "participants_competition_id_user_id_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "participants_competition_id_user_id_unique" ON "participants" ("competition_id","user_id") WHERE "user_id" is not null and "deleted_at" is null;--> statement-breakpoint
DROP INDEX "participants_competition_id_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "participants_competition_id_email_unique" ON "participants" ("competition_id","email") WHERE ("deleted_at" is null);--> statement-breakpoint
DROP INDEX "judging_voters_round_id_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "judging_voters_round_id_email_unique" ON "judging_voters" ("round_id","email") WHERE "participant_id" is null and "revoked_at" is null;--> statement-breakpoint
DROP INDEX "judging_votes_one_favorite";--> statement-breakpoint
CREATE UNIQUE INDEX "judging_votes_one_favorite" ON "judging_votes" ("voter_id") WHERE "favorite";--> statement-breakpoint
DROP INDEX "participants_competition_id_reference_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "participants_competition_id_reference_unique" ON "participants" ("competition_id","reference") WHERE ("deleted_at" is null);--> statement-breakpoint
DROP INDEX "competitions_slug_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "competitions_slug_unique" ON "competitions" ("slug") WHERE ("deleted_at" is null);--> statement-breakpoint
DROP INDEX "organization_members_org_user_live_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_org_user_live_unique" ON "organization_members" ("organization_id","user_id") WHERE ("deleted_at" is null);--> statement-breakpoint
DROP INDEX "participants_guest_token_hash_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "participants_guest_token_hash_unique" ON "participants" ("guest_token_hash") WHERE "guest_token_hash" is not null;--> statement-breakpoint
ALTER TABLE "judging_voters" RENAME CONSTRAINT "judging_voters_tokenHash_unique" TO "judging_voters_token_hash_key";--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_window_check", ADD CONSTRAINT "competitions_window_check" CHECK ("closes_at" > "opens_at");--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_minutes_per_topic_check", ADD CONSTRAINT "competitions_minutes_per_topic_check" CHECK ("minutes_per_topic" is null or ("topics_in_sequence" and "minutes_per_topic" between 1 and 1440));--> statement-breakpoint
ALTER TABLE "topics" DROP CONSTRAINT "topics_window_check", ADD CONSTRAINT "topics_window_check" CHECK ("closes_at" > "opens_at");--> statement-breakpoint
ALTER TABLE "classes" DROP CONSTRAINT "classes_range_check", ADD CONSTRAINT "classes_range_check" CHECK ("first_position" >= 1 and "topic_count" >= 1);--> statement-breakpoint
ALTER TABLE "judging_rounds" DROP CONSTRAINT "judging_rounds_method_check", ADD CONSTRAINT "judging_rounds_method_check" CHECK (("method" = 'pick' and "max_votes" between 1 and 100 and "scale" is null) or ("method" = 'rating' and "scale" in (5, 10) and "max_votes" is null and not "favorite"));--> statement-breakpoint
ALTER TABLE "judging_rounds" DROP CONSTRAINT "judging_rounds_voters_check", ADD CONSTRAINT "judging_rounds_voters_check" CHECK ("voters" in ('jury', 'participants'));--> statement-breakpoint
ALTER TABLE "judging_rounds" DROP CONSTRAINT "judging_rounds_window_check", ADD CONSTRAINT "judging_rounds_window_check" CHECK ("closes_at" is null or ("opens_at" is not null and "closes_at" > "opens_at"));--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_reference_prefix_check", ADD CONSTRAINT "competitions_reference_prefix_check" CHECK ("reference_prefix" ~ '^[A-Z]{1,5}$');--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_reference_digits_check", ADD CONSTRAINT "competitions_reference_digits_check" CHECK ("reference_digits" in (3, 4, 5));--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT "competitions_reference_mode_check", ADD CONSTRAINT "competitions_reference_mode_check" CHECK ("reference_mode" in ('assigned', 'typed'));--> statement-breakpoint
ALTER TABLE "topics" DROP CONSTRAINT "topics_position_check", ADD CONSTRAINT "topics_position_check" CHECK ("position" >= 1);--> statement-breakpoint
ALTER TABLE "judging_entries" DROP CONSTRAINT "judging_entries_number_check", ADD CONSTRAINT "judging_entries_number_check" CHECK ("number" >= 1);--> statement-breakpoint
ALTER TABLE "judging_voters" DROP CONSTRAINT "judging_voters_kind_check", ADD CONSTRAINT "judging_voters_kind_check" CHECK (("participant_id" is not null and "token_hash" is null) or ("participant_id" is null and "name" is not null and "email" is not null));--> statement-breakpoint
ALTER TABLE "participants" DROP CONSTRAINT "participants_source_check", ADD CONSTRAINT "participants_source_check" CHECK ("source" in ('self', 'organizer'));