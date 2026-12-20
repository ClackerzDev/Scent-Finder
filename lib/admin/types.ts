import type {
  Audience,
  NoteFamily,
  NoteLayer,
  Occasion,
  SeasonCode,
} from "../catalog/types";

/** Serializable shapes shared by admin server pages, API routes, and client UI. */

export type AdminRole = "user" | "admin";
export type CatalogSource = "seed" | "admin";
export type FragranceStatus = "draft" | "published" | "archived";

export interface AdminIdentity {
  id: string;
  email: string;
  name: string;
}

export interface AdminSubmissionPrefill {
  id: number;
  name: string;
  brandName: string;
  notesText: string | null;
}

export interface AdminCatalogOptions {
  brands: { slug: string; name: string }[];
  notes: { slug: string; name: string }[];
  families: readonly NoteFamily[];
  occasions: readonly Occasion[];
}

export interface AdminFragranceRecord {
  id: number;
  slug: string;
  name: string;
  brandSlug: string;
  brandName: string;
  concentration: string;
  audience: Audience;
  pricePhp: number;
  priceUpdatedAt: string;
  status: FragranceStatus;
  catalogSource: CatalogSource;
  season: string;
  seasonCode: SeasonCode;
  longevity: string;
  longevityLevel: number;
  sillage: string;
  sillageLevel: number;
  description: string;
  occasions: Occasion[];
  families: { family: NoteFamily; weight: number }[];
  notes: {
    noteSlug: string;
    noteName: string;
    layer: NoteLayer;
    strength: number;
    dominant: boolean;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminFragranceListItem {
  id: number;
  slug: string;
  name: string;
  brandName: string;
  status: FragranceStatus;
  catalogSource: CatalogSource;
  pricePhp: number;
  audience: Audience;
  updatedAt: string;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role: AdminRole;
  banned: boolean;
  banReason: string | null;
  createdAt: string;
  briefUpdatedAt: string | null;
}

export interface AdminAuditItem {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
}

export interface AdminOverview {
  counts: {
    users: number;
    verifiedUsers: number;
    bannedUsers: number;
    admins: number;
    usersWithBrief: number;
    fragrances: number;
    publishedFragrances: number;
    draftFragrances: number;
    archivedFragrances: number;
    adminFragrances: number;
    pendingSubmissions: number;
  };
  recentUsers: {
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    banned: boolean;
    emailVerified: boolean;
    createdAt: string;
    briefUpdatedAt: string | null;
  }[];
  recentAudit: AdminAuditItem[];
}

export interface AdminUserPage {
  items: AdminUserListItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface AdminFragrancePage {
  items: AdminFragranceListItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export type AdminUserActionInput =
  | { action: "promote" }
  | { action: "demote" }
  | { action: "ban"; reason?: string }
  | { action: "unban" };
