SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "competition_sponsors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"sponsor_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"show_on_welcome" boolean DEFAULT true NOT NULL,
	"show_on_finished" boolean DEFAULT true NOT NULL,
	"show_on_portal" boolean DEFAULT true NOT NULL,
	"show_on_contact_sheet" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competition_sponsors_position_check" CHECK ("position" >= 1)
);
--> statement-breakpoint
CREATE TABLE "sponsors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"website_url" text,
	"logo_key" text,
	"logo_content_type" text,
	"logo_etag" text,
	"dark_logo_key" text,
	"dark_logo_content_type" text,
	"dark_logo_etag" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "sponsor_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "competition_sponsors_comp_sponsor_unique" ON "competition_sponsors" ("competition_id","sponsor_id");--> statement-breakpoint
CREATE INDEX "competition_sponsors_competition_id_idx" ON "competition_sponsors" ("competition_id");--> statement-breakpoint
CREATE INDEX "competition_sponsors_sponsor_id_idx" ON "competition_sponsors" ("sponsor_id");--> statement-breakpoint
CREATE INDEX "topics_sponsor_id_idx" ON "topics" ("sponsor_id");--> statement-breakpoint
CREATE INDEX "sponsors_organization_id_idx" ON "sponsors" ("organization_id");--> statement-breakpoint
ALTER TABLE "competition_sponsors" ADD CONSTRAINT "competition_sponsors_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "competition_sponsors" ADD CONSTRAINT "competition_sponsors_sponsor_id_sponsors_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id");--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_sponsor_id_sponsors_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id");--> statement-breakpoint
ALTER TABLE "sponsors" ADD CONSTRAINT "sponsors_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");