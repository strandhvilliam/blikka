CREATE TABLE "judging_entries" (
	"round_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	CONSTRAINT "judging_entries_round_id_submission_id_pk" PRIMARY KEY("round_id","submission_id")
);
--> statement-breakpoint
CREATE TABLE "judging_rounds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"competition_id" uuid NOT NULL,
	"name" text NOT NULL,
	"method" text NOT NULL,
	"max_votes" integer,
	"favorite" boolean DEFAULT false NOT NULL,
	"scale" integer,
	"voters" text NOT NULL,
	"topic_id" uuid,
	"class_id" uuid,
	"division_id" uuid,
	"source_round_id" uuid,
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "judging_rounds_method_check" CHECK (("judging_rounds"."method" = 'pick' and "judging_rounds"."max_votes" between 1 and 100 and "judging_rounds"."scale" is null) or ("judging_rounds"."method" = 'rating' and "judging_rounds"."scale" in (5, 10) and "judging_rounds"."max_votes" is null and not "judging_rounds"."favorite")),
	CONSTRAINT "judging_rounds_voters_check" CHECK ("judging_rounds"."voters" in ('jury', 'participants')),
	CONSTRAINT "judging_rounds_window_check" CHECK ("judging_rounds"."closes_at" is null or ("judging_rounds"."opens_at" is not null and "judging_rounds"."closes_at" > "judging_rounds"."opens_at"))
);
--> statement-breakpoint
CREATE TABLE "judging_voters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"round_id" uuid NOT NULL,
	"participant_id" uuid,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"token_hash" text,
	"submitted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judging_voters_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "judging_votes" (
	"voter_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"value" smallint NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judging_votes_voter_id_submission_id_pk" PRIMARY KEY("voter_id","submission_id")
);
--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_round_id_judging_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."judging_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_entries" ADD CONSTRAINT "judging_entries_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_rounds" ADD CONSTRAINT "judging_rounds_source_round_id_judging_rounds_id_fk" FOREIGN KEY ("source_round_id") REFERENCES "public"."judging_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_voters" ADD CONSTRAINT "judging_voters_round_id_judging_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."judging_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_voters" ADD CONSTRAINT "judging_voters_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_voter_id_judging_voters_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."judging_voters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judging_votes" ADD CONSTRAINT "judging_votes_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "judging_entries_submission_id_idx" ON "judging_entries" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "judging_rounds_competition_id_idx" ON "judging_rounds" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "judging_voters_round_id_idx" ON "judging_voters" USING btree ("round_id");--> statement-breakpoint
CREATE UNIQUE INDEX "judging_voters_round_id_participant_id_unique" ON "judging_voters" USING btree ("round_id","participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "judging_voters_round_id_email_unique" ON "judging_voters" USING btree ("round_id","email") WHERE "judging_voters"."participant_id" is null and "judging_voters"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "judging_votes_submission_id_idx" ON "judging_votes" USING btree ("submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "judging_votes_one_favorite" ON "judging_votes" USING btree ("voter_id") WHERE "judging_votes"."favorite";