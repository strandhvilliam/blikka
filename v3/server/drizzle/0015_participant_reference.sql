ALTER TABLE "participants" ADD COLUMN "reference" integer;--> statement-breakpoint
UPDATE "participants" SET "reference" = "numbered"."reference" FROM (
	SELECT "id", row_number() OVER (PARTITION BY "competition_id" ORDER BY "created_at", "id")::integer AS "reference" FROM "participants"
) AS "numbered" WHERE "numbered"."id" = "participants"."id";--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "reference" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "participants_competition_id_reference_unique" ON "participants" USING btree ("competition_id","reference") WHERE "participants"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "participants_competition_id_reference_idx" ON "participants" USING btree ("competition_id","reference");