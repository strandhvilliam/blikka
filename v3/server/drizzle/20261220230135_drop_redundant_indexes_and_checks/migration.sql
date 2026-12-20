ALTER TABLE "rounds" DROP CONSTRAINT "rounds_scope_check";--> statement-breakpoint
ALTER TABLE "contact_sheets" DROP CONSTRAINT "contact_sheets_paper_size_check";--> statement-breakpoint
DROP INDEX "votes_ballot_id_idx";--> statement-breakpoint
DROP INDEX "contact_sheets_competition_id_idx";--> statement-breakpoint
DROP INDEX "competition_sponsors_competition_id_idx";