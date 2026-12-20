import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  NOTE_FAMILIES,
  OCCASIONS,
  type NoteFamily,
  type NoteLayer,
  type Occasion,
} from "../catalog/types";
import type { Database } from "../db/client";
import {
  brands,
  fragranceFamilies,
  fragranceNotes,
  fragrances,
  fragranceTags,
  noteFamilies,
  notes,
  tags,
} from "../db/schema";
import { writeAdminAudit, type AdminTransaction } from "./audit";
import { SEASON_LABEL_BY_CODE, slugifyBrandName } from "./catalog";
import type { AdminFragranceInput } from "./schema";
import type {
  AdminCatalogOptions,
  AdminFragranceListItem,
  AdminFragrancePage,
  AdminFragranceRecord,
} from "./types";

export const ADMIN_CATALOG_PAGE_SIZE = 20;

export interface AdminFragranceListQuery {
  q?: string;
  status?: string;
  source?: string;
  page?: number;
  pageSize?: number;
}

export type AdminCatalogErrorCode =
  | "not_found"
  | "slug_taken"
  | "brand_exists"
  | "invalid_brand_name"
  | "unknown_brand"
  | "unknown_references";

export interface AdminValidationIssue {
  path: string;
  message: string;
}

export type AdminFragranceWriteResult =
  | { ok: true; id: number; slug: string }
  | {
      ok: false;
      code: AdminCatalogErrorCode;
      message: string;
      issues?: AdminValidationIssue[];
    };

const LAYER_RANK: Record<NoteLayer, number> = { top: 0, heart: 1, base: 2 };

function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function clampPage(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.floor(value));
}

function clampPageSize(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return ADMIN_CATALOG_PAGE_SIZE;
  }
  return Math.min(100, Math.max(1, Math.floor(value)));
}

function isFragranceStatus(value: string): value is "draft" | "published" | "archived" {
  return value === "draft" || value === "published" || value === "archived";
}

function isCatalogSource(value: string): value is "seed" | "admin" {
  return value === "seed" || value === "admin";
}

function issue(path: string, message: string): AdminValidationIssue {
  return { path, message };
}

export async function getAdminCatalogOptions(
  db: Database
): Promise<AdminCatalogOptions> {
  const [brandRows, noteRows] = await Promise.all([
    db
      .select({ slug: brands.slug, name: brands.name })
      .from(brands)
      .orderBy(asc(brands.name)),
    db
      .select({ slug: notes.slug, name: notes.name })
      .from(notes)
      .orderBy(asc(notes.name)),
  ]);

  return {
    brands: brandRows,
    notes: noteRows,
    families: [...NOTE_FAMILIES],
    occasions: OCCASIONS.filter(
      (occasion): occasion is Occasion => occasion !== "All"
    ),
  };
}

export async function listAdminFragrances(
  db: Database,
  query: AdminFragranceListQuery = {}
): Promise<AdminFragrancePage> {
  const search = query.q?.trim() ?? "";
  const pageSize = clampPageSize(query.pageSize);
  const requestedPage = clampPage(query.page);
  const conditions = [];

  if (search.length > 0) {
    const pattern = likePattern(search);
    conditions.push(
      or(
        ilike(fragrances.name, pattern),
        ilike(fragrances.slug, pattern),
        ilike(brands.name, pattern)
      )
    );
  }
  if (query.status && isFragranceStatus(query.status)) {
    conditions.push(eq(fragrances.status, query.status));
  }
  if (query.source && isCatalogSource(query.source)) {
    conditions.push(eq(fragrances.catalogSource, query.source));
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db
    .select({ value: count() })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(where);
  const total = Number(totalRow?.value ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);

  const rows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      brandName: brands.name,
      status: fragrances.status,
      catalogSource: fragrances.catalogSource,
      pricePhp: fragrances.pricePhp,
      audience: fragrances.audience,
      updatedAt: fragrances.updatedAt,
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(where)
    .orderBy(desc(fragrances.updatedAt), desc(fragrances.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items: AdminFragranceListItem[] = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    brandName: row.brandName,
    status: row.status,
    catalogSource: row.catalogSource,
    pricePhp: row.pricePhp,
    audience: row.audience,
    updatedAt: row.updatedAt.toISOString(),
  }));

  return { items, total, page, pageSize, pageCount };
}

export async function getAdminFragrance(
  db: Database,
  id: number
): Promise<AdminFragranceRecord | null> {
  if (!Number.isInteger(id) || id <= 0) return null;

  const [row] = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      brandSlug: brands.slug,
      brandName: brands.name,
      concentration: fragrances.concentration,
      audience: fragrances.audience,
      pricePhp: fragrances.pricePhp,
      priceUpdatedAt: fragrances.priceUpdatedAt,
      status: fragrances.status,
      catalogSource: fragrances.catalogSource,
      season: fragrances.season,
      seasonCode: fragrances.seasonCode,
      longevity: fragrances.longevity,
      longevityLevel: fragrances.longevityLevel,
      sillage: fragrances.sillage,
      sillageLevel: fragrances.sillageLevel,
      description: fragrances.description,
      createdAt: fragrances.createdAt,
      updatedAt: fragrances.updatedAt,
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(eq(fragrances.id, id))
    .limit(1);

  if (!row) return null;

  const [familyRows, tagRows, noteRows] = await Promise.all([
    db
      .select({ family: noteFamilies.name, weight: fragranceFamilies.weight })
      .from(fragranceFamilies)
      .innerJoin(noteFamilies, eq(fragranceFamilies.familyId, noteFamilies.id))
      .where(eq(fragranceFamilies.fragranceId, id))
      .orderBy(desc(fragranceFamilies.weight), asc(noteFamilies.sortOrder)),
    db
      .select({ name: tags.name })
      .from(fragranceTags)
      .innerJoin(tags, eq(fragranceTags.tagId, tags.id))
      .where(and(eq(fragranceTags.fragranceId, id), eq(tags.kind, "occasion")))
      .orderBy(asc(fragranceTags.sortOrder)),
    db
      .select({
        noteSlug: notes.slug,
        noteName: notes.name,
        layer: fragranceNotes.layer,
        strength: fragranceNotes.strength,
        dominant: fragranceNotes.isDominant,
      })
      .from(fragranceNotes)
      .innerJoin(notes, eq(fragranceNotes.noteId, notes.id))
      .where(eq(fragranceNotes.fragranceId, id)),
  ]);

  const noteRowsSorted = [...noteRows].sort(
    (left, right) =>
      LAYER_RANK[left.layer] - LAYER_RANK[right.layer] ||
      right.strength - left.strength ||
      left.noteName.localeCompare(right.noteName)
  );

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brandSlug: row.brandSlug,
    brandName: row.brandName,
    concentration: row.concentration,
    audience: row.audience,
    pricePhp: row.pricePhp,
    priceUpdatedAt: row.priceUpdatedAt,
    status: row.status,
    catalogSource: row.catalogSource,
    season: row.season,
    seasonCode: row.seasonCode,
    longevity: row.longevity,
    longevityLevel: row.longevityLevel,
    sillage: row.sillage,
    sillageLevel: row.sillageLevel,
    description: row.description,
    occasions: tagRows
      .map((tag) => tag.name)
      .filter((name): name is Occasion =>
        (OCCASIONS as readonly string[]).includes(name) && name !== "All"
      ),
    families: familyRows.map((family) => ({
      family: family.family as NoteFamily,
      weight: family.weight,
    })),
    notes: noteRowsSorted,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface ResolvedReferences {
  noteIdBySlug: Map<string, number>;
  familyIdByName: Map<string, number>;
  tagIdByName: Map<string, number>;
}

/**
 * Read-only reference resolution. Called before any brand/fragrance write so a
 * validation failure returns cleanly without leaving partial inserts behind.
 */
async function resolveReferences(
  tx: AdminTransaction,
  input: AdminFragranceInput
): Promise<
  | { ok: true; refs: ResolvedReferences }
  | { ok: false; issues: AdminValidationIssue[] }
> {
  const noteSlugs = [...new Set(input.notes.map((row) => row.noteSlug))];
  const familyNames = input.families.map((row) => row.family);
  const occasionNames = input.occasions;

  const [noteRows, familyRows, tagRows] = await Promise.all([
    noteSlugs.length > 0
      ? tx
          .select({ id: notes.id, slug: notes.slug })
          .from(notes)
          .where(inArray(notes.slug, noteSlugs))
      : Promise.resolve([]),
    familyNames.length > 0
      ? tx
          .select({ id: noteFamilies.id, name: noteFamilies.name })
          .from(noteFamilies)
          .where(inArray(noteFamilies.name, familyNames))
      : Promise.resolve([]),
    occasionNames.length > 0
      ? tx
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .where(
            and(
              eq(tags.kind, "occasion"),
              inArray(tags.name, occasionNames)
            )
          )
      : Promise.resolve([]),
  ]);

  const noteIdBySlug = new Map(noteRows.map((row) => [row.slug, row.id]));
  const familyIdByName = new Map(
    familyRows.map((row) => [row.name, row.id])
  );
  const tagIdByName = new Map(tagRows.map((row) => [row.name, row.id]));

  const issues: AdminValidationIssue[] = [];
  for (const slug of noteSlugs) {
    if (!noteIdBySlug.has(slug)) {
      issues.push(
        issue("notes", `Note "${slug}" is not in the catalog any more. Refresh and choose again.`)
      );
    }
  }
  for (const family of familyNames) {
    if (!familyIdByName.has(family)) {
      issues.push(issue("families", `Family "${family}" is not available.`));
    }
  }
  for (const occasion of occasionNames) {
    if (!tagIdByName.has(occasion)) {
      issues.push(
        issue("occasions", `Occasion "${occasion}" is not available.`)
      );
    }
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, refs: { noteIdBySlug, familyIdByName, tagIdByName } };
}

async function resolveBrandId(
  tx: AdminTransaction,
  input: AdminFragranceInput
): Promise<
  | { ok: true; brandId: number }
  | {
      ok: false;
      code: "unknown_brand" | "brand_exists" | "invalid_brand_name";
      message: string;
      issues: AdminValidationIssue[];
    }
> {
  if (input.brandSlug !== null) {
    const [brand] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(eq(brands.slug, input.brandSlug))
      .limit(1);
    if (!brand) {
      return {
        ok: false,
        code: "unknown_brand",
        message: "That brand no longer exists. Refresh and choose a brand again.",
        issues: [issue("brandSlug", "Unknown brand.")],
      };
    }
    return { ok: true, brandId: brand.id };
  }

  const name = (input.newBrandName ?? "").trim();
  const slug = slugifyBrandName(name);
  if (!slug) {
    return {
      ok: false,
      code: "invalid_brand_name",
      message: "Enter a brand name that contains letters or numbers.",
      issues: [
        issue("newBrandName", "Brand name needs at least one letter or number."),
      ],
    };
  }

  const [bySlug, byName] = await Promise.all([
    tx
      .select({ id: brands.id })
      .from(brands)
      .where(eq(brands.slug, slug))
      .limit(1),
    tx
      .select({ id: brands.id })
      .from(brands)
      .where(sql`lower(${brands.name}) = lower(${name})`)
      .limit(1),
  ]);
  if (bySlug.length > 0 || byName.length > 0) {
    return {
      ok: false,
      code: "brand_exists",
      message:
        "A brand with that name or slug already exists. Choose it from the list instead.",
      issues: [issue("newBrandName", "This brand already exists.")],
    };
  }

  const [created] = await tx
    .insert(brands)
    .values({ slug, name })
    .returning({ id: brands.id });
  if (!created) throw new Error("Brand insert did not return an id.");
  return { ok: true, brandId: created.id };
}

async function writeFragranceChildren(
  tx: AdminTransaction,
  fragranceId: number,
  input: AdminFragranceInput,
  refs: ResolvedReferences
): Promise<void> {
  await tx.insert(fragranceFamilies).values(
    input.families.map((row) => {
      const familyId = refs.familyIdByName.get(row.family);
      if (familyId === undefined) throw new Error(`Missing family ${row.family}`);
      return { fragranceId, familyId, weight: row.weight };
    })
  );

  await tx.insert(fragranceTags).values(
    input.occasions.map((occasion, index) => {
      const tagId = refs.tagIdByName.get(occasion);
      if (tagId === undefined) throw new Error(`Missing occasion ${occasion}`);
      return { fragranceId, tagId, sortOrder: index };
    })
  );

  await tx.insert(fragranceNotes).values(
    input.notes.map((row) => {
      const noteId = refs.noteIdBySlug.get(row.noteSlug);
      if (noteId === undefined) throw new Error(`Missing note ${row.noteSlug}`);
      return {
        fragranceId,
        noteId,
        layer: row.layer,
        strength: row.strength,
        isDominant: row.dominant,
      };
    })
  );
}

function fragranceBaseValues(
  brandId: number,
  input: AdminFragranceInput,
  now: Date
) {
  return {
    brandId,
    slug: input.slug,
    name: input.name,
    concentration: input.concentration,
    audience: input.audience,
    pricePhp: input.pricePhp,
    priceUpdatedAt: input.priceUpdatedAt,
    season: SEASON_LABEL_BY_CODE[input.seasonCode],
    seasonCode: input.seasonCode,
    longevity: input.longevity,
    longevityLevel: input.longevityLevel,
    sillage: input.sillage,
    sillageLevel: input.sillageLevel,
    description: input.description,
    status: input.status,
    // Anything saved from the dashboard is owned by admins, so db:seed will
    // not overwrite or delete it later.
    catalogSource: "admin" as const,
    updatedAt: now,
  };
}

export async function createAdminFragrance(
  db: Database,
  actor: { id: string; email: string },
  input: AdminFragranceInput
): Promise<AdminFragranceWriteResult> {
  return db.transaction(async (tx) => {
    const [duplicate] = await tx
      .select({ id: fragrances.id })
      .from(fragrances)
      .where(eq(fragrances.slug, input.slug))
      .limit(1);
    if (duplicate) {
      return {
        ok: false,
        code: "slug_taken",
        message: `The slug "${input.slug}" is already in use. Choose another.`,
        issues: [issue("slug", "That slug is already in use.")],
      };
    }

    const resolved = await resolveReferences(tx, input);
    if (!resolved.ok) {
      return {
        ok: false,
        code: "unknown_references",
        message:
          "Some selected notes, families, or occasions are no longer in the catalog. Refresh the page and choose again.",
        issues: resolved.issues,
      };
    }

    const brandResult = await resolveBrandId(tx, input);
    if (!brandResult.ok) return brandResult;

    const now = new Date();
    const [created] = await tx
      .insert(fragrances)
      .values({
        ...fragranceBaseValues(brandResult.brandId, input, now),
        createdAt: now,
      })
      .returning({ id: fragrances.id });
    if (!created) throw new Error("Fragrance insert did not return an id.");

    await writeFragranceChildren(tx, created.id, input, resolved.refs);
    await writeAdminAudit(tx, actor, {
      action: "catalog.create",
      entityType: "fragrance",
      entityId: String(created.id),
      summary: `Created fragrance "${input.name}" (${input.slug}).`,
      metadata: {
        slug: input.slug,
        status: input.status,
        catalogSource: "admin",
      },
    });

    return { ok: true, id: created.id, slug: input.slug };
  });
}

export async function updateAdminFragrance(
  db: Database,
  actor: { id: string; email: string },
  id: number,
  input: AdminFragranceInput
): Promise<AdminFragranceWriteResult> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: fragrances.id,
        catalogSource: fragrances.catalogSource,
      })
      .from(fragrances)
      .where(eq(fragrances.id, id))
      .limit(1)
      .for("update");
    if (!existing) {
      return {
        ok: false,
        code: "not_found",
        message: "That fragrance no longer exists.",
      };
    }

    const [duplicate] = await tx
      .select({ id: fragrances.id })
      .from(fragrances)
      .where(and(eq(fragrances.slug, input.slug), ne(fragrances.id, id)))
      .limit(1);
    if (duplicate) {
      return {
        ok: false,
        code: "slug_taken",
        message: `The slug "${input.slug}" is already in use. Choose another.`,
        issues: [issue("slug", "That slug is already in use.")],
      };
    }

    const resolved = await resolveReferences(tx, input);
    if (!resolved.ok) {
      return {
        ok: false,
        code: "unknown_references",
        message:
          "Some selected notes, families, or occasions are no longer in the catalog. Refresh the page and choose again.",
        issues: resolved.issues,
      };
    }

    const brandResult = await resolveBrandId(tx, input);
    if (!brandResult.ok) return brandResult;

    const now = new Date();
    const [updated] = await tx
      .update(fragrances)
      .set(fragranceBaseValues(brandResult.brandId, input, now))
      .where(eq(fragrances.id, id))
      .returning({ id: fragrances.id });
    if (!updated) throw new Error("Fragrance update did not return an id.");

    await tx
      .delete(fragranceNotes)
      .where(eq(fragranceNotes.fragranceId, id));
    await tx
      .delete(fragranceFamilies)
      .where(eq(fragranceFamilies.fragranceId, id));
    await tx
      .delete(fragranceTags)
      .where(eq(fragranceTags.fragranceId, id));

    await writeFragranceChildren(tx, id, input, resolved.refs);
    await writeAdminAudit(tx, actor, {
      action: "catalog.update",
      entityType: "fragrance",
      entityId: String(id),
      summary: `Updated fragrance "${input.name}" (${input.slug}).`,
      metadata: {
        slug: input.slug,
        status: input.status,
        catalogSource: "admin",
        previousCatalogSource: existing.catalogSource,
      },
    });

    return { ok: true, id, slug: input.slug };
  });
}
