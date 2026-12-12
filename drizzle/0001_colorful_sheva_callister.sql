CREATE TYPE "public"."season_code" AS ENUM('all', 'warm', 'cool');--> statement-breakpoint
ALTER TABLE "fragrances" ADD COLUMN "season_code" "season_code" DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "fragrances" ADD COLUMN "longevity_level" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "fragrances" ADD COLUMN "sillage_level" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "fragrances" ADD CONSTRAINT "fragrances_longevity_level_range" CHECK ("fragrances"."longevity_level" between 1 and 5);--> statement-breakpoint
ALTER TABLE "fragrances" ADD CONSTRAINT "fragrances_sillage_level_range" CHECK ("fragrances"."sillage_level" between 1 and 5);--> statement-breakpoint
-- Backfill the new scoreable columns from the existing display strings so a
-- migrated environment does not score every fragrance as "all season, level 3"
-- until the next seed. New seed data supplies explicit values.
UPDATE "fragrances" SET "season_code" = CASE
  WHEN "season" = 'Warm weather' THEN 'warm'::"public"."season_code"
  WHEN "season" = 'Cool weather' THEN 'cool'::"public"."season_code"
  ELSE 'all'::"public"."season_code"
END;--> statement-breakpoint
UPDATE "fragrances" SET "longevity_level" = CASE
  WHEN "longevity" LIKE 'Very long%' THEN 4
  WHEN "longevity" LIKE 'Long%' THEN 3
  WHEN "longevity" LIKE 'Moderate%' THEN 2
  ELSE 3
END;--> statement-breakpoint
UPDATE "fragrances" SET "sillage_level" = CASE
  WHEN "sillage" = 'Strong' THEN 4
  WHEN "sillage" = 'Moderate' THEN 3
  WHEN "sillage" = 'Intimate' THEN 2
  ELSE 3
END;