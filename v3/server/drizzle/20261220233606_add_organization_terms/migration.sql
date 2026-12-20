SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "organization_terms_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"content_en" text DEFAULT '' NOT NULL,
	"content_sv" text DEFAULT '' NOT NULL,
	"content_hash" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_terms_versions_version_check" CHECK ("version" >= 1),
	CONSTRAINT "organization_terms_versions_non_empty_check" CHECK (length(trim("content_en")) > 0 or length(trim("content_sv")) > 0)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "active_terms_version_id" uuid;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "organizer_terms_version_id" uuid;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "platform_terms_version" text;--> statement-breakpoint
CREATE UNIQUE INDEX "organization_terms_versions_org_version_unique" ON "organization_terms_versions" ("organization_id","version");--> statement-breakpoint
CREATE INDEX "organization_terms_versions_org_id_idx" ON "organization_terms_versions" ("organization_id");--> statement-breakpoint
CREATE INDEX "participants_organizer_terms_version_id_idx" ON "participants" ("organizer_terms_version_id");--> statement-breakpoint
ALTER TABLE "organization_terms_versions" ADD CONSTRAINT "organization_terms_versions_u5ZN2MaF5DZi_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "organization_terms_versions" ADD CONSTRAINT "organization_terms_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_0B6d1DuRld0a_fkey" FOREIGN KEY ("active_terms_version_id") REFERENCES "organization_terms_versions"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_M2PukMmtzCmB_fkey" FOREIGN KEY ("organizer_terms_version_id") REFERENCES "organization_terms_versions"("id") ON DELETE SET NULL;