CREATE TYPE "public"."audience" AS ENUM('masculine', 'feminine', 'unisex');--> statement-breakpoint
CREATE TYPE "public"."fragrance_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."note_layer" AS ENUM('top', 'heart', 'base');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."tag_kind" AS ENUM('occasion', 'season', 'vibe');--> statement-breakpoint
CREATE TABLE "brands" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrance_families" (
	"fragrance_id" integer NOT NULL,
	"family_id" integer NOT NULL,
	"weight" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "fragrance_families_fragrance_id_family_id_pk" PRIMARY KEY("fragrance_id","family_id"),
	CONSTRAINT "fragrance_families_weight_range" CHECK ("fragrance_families"."weight" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "fragrance_notes" (
	"fragrance_id" integer NOT NULL,
	"note_id" integer NOT NULL,
	"layer" "note_layer" NOT NULL,
	"strength" integer DEFAULT 3 NOT NULL,
	"is_dominant" boolean DEFAULT false NOT NULL,
	CONSTRAINT "fragrance_notes_fragrance_id_note_id_layer_pk" PRIMARY KEY("fragrance_id","note_id","layer"),
	CONSTRAINT "fragrance_notes_strength_range" CHECK ("fragrance_notes"."strength" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "fragrance_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"brand_name" text NOT NULL,
	"contact_email" text,
	"notes_text" text,
	"status" "submission_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fragrance_tags" (
	"fragrance_id" integer NOT NULL,
	"tag_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "fragrance_tags_fragrance_id_tag_id_pk" PRIMARY KEY("fragrance_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "fragrances" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"concentration" text NOT NULL,
	"audience" "audience" NOT NULL,
	"price_php" integer NOT NULL,
	"price_updated_at" date NOT NULL,
	"season" text NOT NULL,
	"longevity" text NOT NULL,
	"sillage" text NOT NULL,
	"description" text NOT NULL,
	"status" "fragrance_status" DEFAULT 'published' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fragrances_price_non_negative" CHECK ("fragrances"."price_php" >= 0)
);
--> statement-breakpoint
CREATE TABLE "note_aliases" (
	"id" serial PRIMARY KEY NOT NULL,
	"note_id" integer NOT NULL,
	"alias" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_families" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_family_members" (
	"note_id" integer NOT NULL,
	"family_id" integer NOT NULL,
	"weight" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "note_family_members_note_id_family_id_pk" PRIMARY KEY("note_id","family_id"),
	CONSTRAINT "note_family_members_weight_range" CHECK ("note_family_members"."weight" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" "tag_kind" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fragrance_families" ADD CONSTRAINT "fragrance_families_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_families" ADD CONSTRAINT "fragrance_families_family_id_note_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."note_families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_notes" ADD CONSTRAINT "fragrance_notes_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_notes" ADD CONSTRAINT "fragrance_notes_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_tags" ADD CONSTRAINT "fragrance_tags_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_tags" ADD CONSTRAINT "fragrance_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrances" ADD CONSTRAINT "fragrances_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_aliases" ADD CONSTRAINT "note_aliases_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_family_members" ADD CONSTRAINT "note_family_members_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_family_members" ADD CONSTRAINT "note_family_members_family_id_note_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."note_families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "brands_slug_idx" ON "brands" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "brands_name_idx" ON "brands" USING btree ("name");--> statement-breakpoint
CREATE INDEX "fragrance_families_family_id_idx" ON "fragrance_families" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "fragrance_notes_note_id_idx" ON "fragrance_notes" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "fragrance_submissions_status_idx" ON "fragrance_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fragrance_tags_tag_id_idx" ON "fragrance_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fragrances_slug_idx" ON "fragrances" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "fragrances_brand_id_idx" ON "fragrances" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "fragrances_name_idx" ON "fragrances" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "note_aliases_note_alias_idx" ON "note_aliases" USING btree ("note_id","alias");--> statement-breakpoint
CREATE INDEX "note_aliases_note_id_idx" ON "note_aliases" USING btree ("note_id");--> statement-breakpoint
CREATE UNIQUE INDEX "note_families_slug_idx" ON "note_families" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "note_families_name_idx" ON "note_families" USING btree ("name");--> statement-breakpoint
CREATE INDEX "note_family_members_family_id_idx" ON "note_family_members" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notes_slug_idx" ON "notes" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "notes_name_idx" ON "notes" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_slug_idx" ON "tags" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_kind_name_idx" ON "tags" USING btree ("kind","name");