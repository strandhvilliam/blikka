-- Split the one name at its last space: no space puts it all in the first name, with the last name empty.
ALTER TABLE "participants" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "last_name" text;--> statement-breakpoint
UPDATE "participants" SET
  "first_name" = CASE WHEN strpos("name", ' ') = 0 THEN "name"
    ELSE rtrim(left("name", length("name") - strpos(reverse("name"), ' '))) END,
  "last_name" = CASE WHEN strpos("name", ' ') = 0 THEN ''
    ELSE right("name", strpos(reverse("name"), ' ') - 1) END;--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "first_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "last_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "participants" DROP COLUMN "name";
