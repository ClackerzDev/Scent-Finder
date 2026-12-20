import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Catalog schema.
 *
 * Shape follows DEVLOG section 6. One deliberate revision: a fragrance's family
 * profile is curated per fragrance (`fragranceFamilies`) instead of being summed
 * from note-level families. With five broad families a single note often belongs
 * to two of them, and summing overstates breadth (Oud Wood would read as Fresh
 * because of cardamom). The note-level map still exists for note-level scoring.
 */

export const noteLayerEnum = pgEnum("note_layer", ["top", "heart", "base"]);
export const audienceEnum = pgEnum("audience", [
  "masculine",
  "feminine",
  "unisex",
]);
export const fragranceStatusEnum = pgEnum("fragrance_status", [
  "draft",
  "published",
  "archived",
]);
export const tagKindEnum = pgEnum("tag_kind", ["occasion", "season", "vibe"]);
export const seasonCodeEnum = pgEnum("season_code", ["all", "warm", "cool"]);
export const submissionStatusEnum = pgEnum("submission_status", [
  "pending",
  "approved",
  "rejected",
]);
export const notePreferenceSentimentEnum = pgEnum("note_preference_sentiment", [
  "love",
  "like",
  "avoid",
  "required",
]);
export const familyPreferenceSentimentEnum = pgEnum(
  "family_preference_sentiment",
  ["love", "avoid", "required"]
);
export const userRoleEnum = pgEnum("user_role", ["user", "admin"]);
export const catalogSourceEnum = pgEnum("catalog_source", ["seed", "admin"]);
export const fragranceFeedbackSentimentEnum = pgEnum(
  "fragrance_feedback_sentiment",
  ["love", "like", "dislike"]
);

export const brands = pgTable(
  "brands",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("brands_slug_idx").on(table.slug),
    uniqueIndex("brands_name_idx").on(table.name),
  ]
);

export const fragrances = pgTable(
  "fragrances",
  {
    id: serial("id").primaryKey(),
    brandId: integer("brand_id")
      .notNull()
      .references(() => brands.id, { onDelete: "restrict" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    concentration: text("concentration").notNull(),
    audience: audienceEnum("audience").notNull(),
    pricePhp: integer("price_php").notNull(),
    priceUpdatedAt: date("price_updated_at", { mode: "string" }).notNull(),
    season: text("season").notNull(),
    longevity: text("longevity").notNull(),
    sillage: text("sillage").notNull(),
    /**
     * Machine-scoreable copy of the display strings above. The text columns stay
     * because they are what people read on cards and detail pages; these columns
     * exist so the recommender never has to parse prose.
     */
    seasonCode: seasonCodeEnum("season_code").notNull().default("all"),
    longevityLevel: integer("longevity_level").notNull().default(3),
    sillageLevel: integer("sillage_level").notNull().default(3),
    description: text("description").notNull(),
    status: fragranceStatusEnum("status").notNull().default("published"),
    /**
     * Who owns the row: `seed` rows follow data/seed/catalog.ts; `admin` rows
     * (and edited rows once saved from the dashboard) are left alone by the
     * seeder. `seedDatabase` only updates/deletes `seed` rows.
     */
    catalogSource: catalogSourceEnum("catalog_source").notNull().default("seed"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("fragrances_slug_idx").on(table.slug),
    index("fragrances_brand_id_idx").on(table.brandId),
    index("fragrances_name_idx").on(table.name),
    check("fragrances_price_non_negative", sql`${table.pricePhp} >= 0`),
    check(
      "fragrances_longevity_level_range",
      sql`${table.longevityLevel} between 1 and 5`
    ),
    check(
      "fragrances_sillage_level_range",
      sql`${table.sillageLevel} between 1 and 5`
    ),
  ]
);

export const notes = pgTable(
  "notes",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
  },
  (table) => [
    uniqueIndex("notes_slug_idx").on(table.slug),
    uniqueIndex("notes_name_idx").on(table.name),
  ]
);

export const noteAliases = pgTable(
  "note_aliases",
  {
    id: serial("id").primaryKey(),
    noteId: integer("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (table) => [
    uniqueIndex("note_aliases_note_alias_idx").on(table.noteId, table.alias),
    index("note_aliases_note_id_idx").on(table.noteId),
  ]
);

export const noteFamilies = pgTable(
  "note_families",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    uniqueIndex("note_families_slug_idx").on(table.slug),
    uniqueIndex("note_families_name_idx").on(table.name),
  ]
);

export const noteFamilyMembers = pgTable(
  "note_family_members",
  {
    noteId: integer("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    familyId: integer("family_id")
      .notNull()
      .references(() => noteFamilies.id, { onDelete: "cascade" }),
    weight: integer("weight").notNull().default(1),
  },
  (table) => [
    primaryKey({ columns: [table.noteId, table.familyId] }),
    index("note_family_members_family_id_idx").on(table.familyId),
    check(
      "note_family_members_weight_range",
      sql`${table.weight} between 1 and 5`
    ),
  ]
);

export const fragranceNotes = pgTable(
  "fragrance_notes",
  {
    fragranceId: integer("fragrance_id")
      .notNull()
      .references(() => fragrances.id, { onDelete: "cascade" }),
    noteId: integer("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "restrict" }),
    layer: noteLayerEnum("layer").notNull(),
    strength: integer("strength").notNull().default(3),
    isDominant: boolean("is_dominant").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.fragranceId, table.noteId, table.layer] }),
    index("fragrance_notes_note_id_idx").on(table.noteId),
    check(
      "fragrance_notes_strength_range",
      sql`${table.strength} between 1 and 5`
    ),
  ]
);

export const tags = pgTable(
  "tags",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: tagKindEnum("kind").notNull(),
  },
  (table) => [
    uniqueIndex("tags_slug_idx").on(table.slug),
    uniqueIndex("tags_kind_name_idx").on(table.kind, table.name),
  ]
);

export const fragranceTags = pgTable(
  "fragrance_tags",
  {
    fragranceId: integer("fragrance_id")
      .notNull()
      .references(() => fragrances.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    /** 0 is the primary occasion shown on a card. */
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.fragranceId, table.tagId] }),
    index("fragrance_tags_tag_id_idx").on(table.tagId),
  ]
);

export const fragranceFamilies = pgTable(
  "fragrance_families",
  {
    fragranceId: integer("fragrance_id")
      .notNull()
      .references(() => fragrances.id, { onDelete: "cascade" }),
    familyId: integer("family_id")
      .notNull()
      .references(() => noteFamilies.id, { onDelete: "cascade" }),
    weight: integer("weight").notNull().default(1),
  },
  (table) => [
    primaryKey({ columns: [table.fragranceId, table.familyId] }),
    index("fragrance_families_family_id_idx").on(table.familyId),
    check(
      "fragrance_families_weight_range",
      sql`${table.weight} between 1 and 5`
    ),
  ]
);

/**
 * User-submitted fragrance suggestions. Signed-in, verified members create
 * rows; admins review them. `contact_email` is a Phase 1 column kept for
 * compatibility and is not written by the Phase 4B submission flow (the
 * submitter is identified by `user_id`). Deleting an account removes its
 * suggestions; a reviewer's deletion only clears the reviewer reference.
 */
export const fragranceSubmissions = pgTable(
  "fragrance_submissions",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    brandName: text("brand_name").notNull(),
    contactEmail: text("contact_email"),
    notesText: text("notes_text"),
    status: submissionStatusEnum("status").notNull().default("pending"),
    reviewedByUserId: text("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("fragrance_submissions_status_idx").on(table.status),
    index("fragrance_submissions_user_id_idx").on(table.userId),
  ]
);

/**
 * Better Auth core tables.
 *
 * Better Auth owns these rows; application code only reads the user id from a
 * verified session. Table names are plural while Better Auth model names stay
 * singular, so the Drizzle adapter receives an explicit model -> table map in
 * `lib/auth.ts`.
 */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  /** Application-level admin gate. Every admin route re-reads this column. */
  role: userRoleEnum("role").notNull().default("user"),
  banned: boolean("banned").notNull().default(false),
  banReason: text("ban_reason"),
  bannedAt: timestamp("banned_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}, (table) => [uniqueIndex("users_email_idx").on(table.email)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
}, (table) => [
  uniqueIndex("sessions_token_idx").on(table.token),
  index("sessions_user_id_idx").on(table.userId),
]);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}, (table) => [
  index("accounts_user_id_idx").on(table.userId),
  uniqueIndex("accounts_provider_account_idx").on(
    table.providerId,
    table.accountId
  ),
]);

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}, (table) => [index("verifications_identifier_idx").on(table.identifier)]);

/**
 * Saved preference briefs.
 *
 * One saved brief per user, stored relationally: scalar answers live on
 * `user_preferences`, and note/family/occasion choices are child rows keyed by
 * catalog ids. The canonical API/localStorage shape is reconstructed in the DAL
 * and is the only shape the application passes around.
 */
export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  season: text("season").notNull().default("any"),
  budgetPhp: integer("budget_php"),
  audience: text("audience").notNull().default("any"),
  strictAudience: boolean("strict_audience").notNull().default(false),
  longevity: text("longevity").notNull().default("any"),
  sillage: text("sillage").notNull().default("any"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}, (table) => [
  check("user_preferences_budget_range", sql`${table.budgetPhp} is null or (${table.budgetPhp} >= 1 and ${table.budgetPhp} <= 1000000)`),
]);

export const userNotePreferences = pgTable("user_note_preferences", {
  userId: text("user_id")
    .notNull()
    .references(() => userPreferences.userId, { onDelete: "cascade" }),
  noteId: integer("note_id")
    .notNull()
    .references(() => notes.id, { onDelete: "cascade" }),
  sentiment: notePreferenceSentimentEnum("sentiment").notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.noteId] }),
  index("user_note_preferences_note_id_idx").on(table.noteId),
]);

export const userFamilyPreferences = pgTable("user_family_preferences", {
  userId: text("user_id")
    .notNull()
    .references(() => userPreferences.userId, { onDelete: "cascade" }),
  familyId: integer("family_id")
    .notNull()
    .references(() => noteFamilies.id, { onDelete: "cascade" }),
  sentiment: familyPreferenceSentimentEnum("sentiment").notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.familyId] }),
  index("user_family_preferences_family_id_idx").on(table.familyId),
]);

export const userTagPreferences = pgTable("user_tag_preferences", {
  userId: text("user_id")
    .notNull()
    .references(() => userPreferences.userId, { onDelete: "cascade" }),
  tagId: integer("tag_id")
    .notNull()
    .references(() => tags.id, { onDelete: "cascade" }),
}, (table) => [
  primaryKey({ columns: [table.userId, table.tagId] }),
  index("user_tag_preferences_tag_id_idx").on(table.tagId),
]);

/**
 * Personal fragrance feedback: wishlist / tried / owned flags plus an optional
 * sentiment. One row per (user, fragrance). At least one signal must be set;
 * clearing every signal deletes the row. Rows cascade when the account or
 * fragrance is deleted.
 */
export const userFragranceFeedback = pgTable(
  "user_fragrance_feedback",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fragranceId: integer("fragrance_id")
      .notNull()
      .references(() => fragrances.id, { onDelete: "cascade" }),
    wishlist: boolean("wishlist").notNull().default(false),
    tried: boolean("tried").notNull().default(false),
    owned: boolean("owned").notNull().default(false),
    sentiment: fragranceFeedbackSentimentEnum("sentiment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.fragranceId] }),
    index("user_fragrance_feedback_fragrance_id_idx").on(table.fragranceId),
    check(
      "user_fragrance_feedback_has_signal",
      sql`${table.wishlist} or ${table.tried} or ${table.owned} or ${table.sentiment} is not null`
    ),
  ]
);

/**
 * Immutable trail of admin mutations. Actor email is snapshotted so the log
 * stays readable if an admin account is later deleted; deleted target users are
 * referenced by id only, never by email, so account deletion is not undone by
 * an audit row. Metadata must never contain credentials, sessions, or saved
 * brief answers.
 */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: serial("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("admin_audit_log_created_at_idx").on(table.createdAt),
    index("admin_audit_log_actor_user_id_idx").on(table.actorUserId),
  ]
);

export type BrandRow = typeof brands.$inferSelect;
export type FragranceRow = typeof fragrances.$inferSelect;
export type NoteRow = typeof notes.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type UserPreferencesRow = typeof userPreferences.$inferSelect;
