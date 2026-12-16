CREATE TYPE "public"."family_preference_sentiment" AS ENUM('love', 'avoid', 'required');--> statement-breakpoint
CREATE TYPE "public"."note_preference_sentiment" AS ENUM('love', 'like', 'avoid', 'required');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_family_preferences" (
	"user_id" text NOT NULL,
	"family_id" integer NOT NULL,
	"sentiment" "family_preference_sentiment" NOT NULL,
	CONSTRAINT "user_family_preferences_user_id_family_id_pk" PRIMARY KEY("user_id","family_id")
);
--> statement-breakpoint
CREATE TABLE "user_note_preferences" (
	"user_id" text NOT NULL,
	"note_id" integer NOT NULL,
	"sentiment" "note_preference_sentiment" NOT NULL,
	CONSTRAINT "user_note_preferences_user_id_note_id_pk" PRIMARY KEY("user_id","note_id")
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"season" text DEFAULT 'any' NOT NULL,
	"budget_php" integer,
	"audience" text DEFAULT 'any' NOT NULL,
	"strict_audience" boolean DEFAULT false NOT NULL,
	"longevity" text DEFAULT 'any' NOT NULL,
	"sillage" text DEFAULT 'any' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_budget_range" CHECK ("user_preferences"."budget_php" is null or ("user_preferences"."budget_php" >= 1 and "user_preferences"."budget_php" <= 1000000))
);
--> statement-breakpoint
CREATE TABLE "user_tag_preferences" (
	"user_id" text NOT NULL,
	"tag_id" integer NOT NULL,
	CONSTRAINT "user_tag_preferences_user_id_tag_id_pk" PRIMARY KEY("user_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_family_preferences" ADD CONSTRAINT "user_family_preferences_user_id_user_preferences_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_preferences"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_family_preferences" ADD CONSTRAINT "user_family_preferences_family_id_note_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."note_families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_note_preferences" ADD CONSTRAINT "user_note_preferences_user_id_user_preferences_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_preferences"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_note_preferences" ADD CONSTRAINT "user_note_preferences_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tag_preferences" ADD CONSTRAINT "user_tag_preferences_user_id_user_preferences_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_preferences"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tag_preferences" ADD CONSTRAINT "user_tag_preferences_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_provider_account_idx" ON "accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_idx" ON "sessions" USING btree ("token");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_family_preferences_family_id_idx" ON "user_family_preferences" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "user_note_preferences_note_id_idx" ON "user_note_preferences" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "user_tag_preferences_tag_id_idx" ON "user_tag_preferences" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");