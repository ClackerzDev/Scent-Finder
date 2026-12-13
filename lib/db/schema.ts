import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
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
 * Phase 1 skeleton only: there is no submission UI or auth yet. The table exists
 * so the first migration owns the shape, but nothing reads or writes it.
 */
export const fragranceSubmissions = pgTable(
  "fragrance_submissions",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    brandName: text("brand_name").notNull(),
    contactEmail: text("contact_email"),
    notesText: text("notes_text"),
    status: submissionStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("fragrance_submissions_status_idx").on(table.status)]
);

export type BrandRow = typeof brands.$inferSelect;
export type FragranceRow = typeof fragrances.$inferSelect;
export type NoteRow = typeof notes.$inferSelect;
