CREATE TYPE "public"."fragrance_feedback_sentiment" AS ENUM('love', 'like', 'dislike');--> statement-breakpoint
CREATE TABLE "user_fragrance_feedback" (
	"user_id" text NOT NULL,
	"fragrance_id" integer NOT NULL,
	"wishlist" boolean DEFAULT false NOT NULL,
	"tried" boolean DEFAULT false NOT NULL,
	"owned" boolean DEFAULT false NOT NULL,
	"sentiment" "fragrance_feedback_sentiment",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_fragrance_feedback_user_id_fragrance_id_pk" PRIMARY KEY("user_id","fragrance_id"),
	CONSTRAINT "user_fragrance_feedback_has_signal" CHECK ("user_fragrance_feedback"."wishlist" or "user_fragrance_feedback"."tried" or "user_fragrance_feedback"."owned" or "user_fragrance_feedback"."sentiment" is not null)
);
--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD COLUMN "reviewed_by_user_id" text;--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "user_fragrance_feedback" ADD CONSTRAINT "user_fragrance_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_fragrance_feedback" ADD CONSTRAINT "user_fragrance_feedback_fragrance_id_fragrances_id_fk" FOREIGN KEY ("fragrance_id") REFERENCES "public"."fragrances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_fragrance_feedback_fragrance_id_idx" ON "user_fragrance_feedback" USING btree ("fragrance_id");--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD CONSTRAINT "fragrance_submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fragrance_submissions" ADD CONSTRAINT "fragrance_submissions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fragrance_submissions_user_id_idx" ON "fragrance_submissions" USING btree ("user_id");