import "server-only";
import type { Database } from "../db/client";
import { adminAuditLog } from "../db/schema";
import type { AdminIdentity } from "./types";

export type AdminTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

export interface AdminAuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only audit row written in the same transaction as the mutation it
 * describes. Never pass credentials, session tokens, or saved-brief answers in
 * metadata.
 */
export async function writeAdminAudit(
  tx: AdminTransaction,
  actor: Pick<AdminIdentity, "id" | "email">,
  entry: AdminAuditEntry
): Promise<void> {
  await tx.insert(adminAuditLog).values({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    summary: entry.summary,
    metadata: entry.metadata ?? null,
  });
}
