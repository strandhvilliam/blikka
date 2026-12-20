CREATE TABLE "exports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"competition_id" uuid NOT NULL,
	"created_by" uuid,
	"token_hash" text UNIQUE,
	"scope" text DEFAULT 'all' NOT NULL,
	"scope_id" uuid,
	"layout" text DEFAULT 'by_participant' NOT NULL,
	"anonymize" boolean DEFAULT false NOT NULL,
	"include_contact_sheets" boolean DEFAULT false NOT NULL,
	"include_metadata_csv" boolean DEFAULT true NOT NULL,
	"total_files" integer DEFAULT 0 NOT NULL,
	"total_bytes" bigint DEFAULT 0 NOT NULL,
	"page_count" integer DEFAULT 0 NOT NULL,
	"page_size" integer DEFAULT 200 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_accessed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exports_scope_check" CHECK ("scope" in ('all', 'class', 'topic', 'round', 'participant')),
	CONSTRAINT "exports_scope_id_check" CHECK (("scope" = 'all' and "scope_id" is null) or ("scope" <> 'all' and "scope_id" is not null)),
	CONSTRAINT "exports_layout_check" CHECK ("layout" in ('by_participant', 'by_topic')),
	CONSTRAINT "exports_token_check" CHECK ("revoked_at" is null or "token_hash" is null),
	CONSTRAINT "exports_counts_check" CHECK ("total_files" >= 0 and "total_bytes" >= 0 and "page_count" >= 0 and "page_size" >= 1)
);
--> statement-breakpoint
CREATE INDEX "exports_competition_id_idx" ON "exports" ("competition_id");--> statement-breakpoint
ALTER TABLE "exports" ADD CONSTRAINT "exports_competition_id_competitions_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id");--> statement-breakpoint
ALTER TABLE "exports" ADD CONSTRAINT "exports_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;