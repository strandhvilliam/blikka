SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "slug" text;--> statement-breakpoint
WITH base AS (
  SELECT
    id,
    COALESCE(
      NULLIF(
        TRIM(BOTH '-' FROM LEFT(REGEXP_REPLACE(
          TRANSLATE(LOWER(name), 'åäöæøéèêëáàâãíìîïóòôõúùûüñç', 'aaoaoeeeeaaaaiiiioooouuuunc'),
          '[^a-z0-9]+',
          '-',
          'g'
        ), 60)),
        ''
      ),
      'org'
    ) AS raw_slug,
    deleted_at
  FROM "organizations"
),
numbered AS (
  SELECT
    id,
    raw_slug,
    deleted_at,
    ROW_NUMBER() OVER (
      PARTITION BY raw_slug, (deleted_at IS NULL)
      ORDER BY id
    ) AS rn
  FROM base
)
UPDATE "organizations" o
SET "slug" = CASE
  WHEN n.deleted_at IS NULL AND n.rn > 1 THEN n.raw_slug || '-' || RIGHT(REPLACE(n.id::text, '-', ''), 8)
  ELSE n.raw_slug
END
FROM numbered n
WHERE o.id = n.id AND o."slug" IS NULL;--> statement-breakpoint
ALTER TABLE "organizations" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_slug_unique" ON "organizations" ("slug") WHERE ("deleted_at" is null);