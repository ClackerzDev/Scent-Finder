"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendAdminJson } from "@/lib/admin/client";
import { formatAdminTimestamp } from "@/lib/admin/format";
import type {
  AdminUserActionInput,
  AdminUserListItem,
} from "@/lib/admin/types";
import {
  adminDangerButtonClass,
  adminInputClass,
  adminPillClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";

type Notice = {
  tone: "success" | "error";
  message: string;
  signInRequired?: boolean;
};

export function AdminUsersTable({
  items,
  currentAdminId,
}: {
  items: AdminUserListItem[];
  currentAdminId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [banTargetId, setBanTargetId] = useState<string | null>(null);
  const [banReason, setBanReason] = useState("");
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const isSignInError = (status: number, code: string | null): boolean =>
    status === 401 || (status === 403 && code === "forbidden");

  const runAction = async (
    item: AdminUserListItem,
    input: AdminUserActionInput,
    successMessage: string
  ) => {
    if (busy) return;
    setBusy(item.id);
    setNotice(null);
    const result = await sendAdminJson<{ ok: boolean; changed: boolean }>(
      `/api/admin/users/${encodeURIComponent(item.id)}`,
      "PATCH",
      input
    );
    setBusy(null);

    if (!result.ok) {
      setNotice({
        tone: "error",
        message: result.error.message,
        signInRequired: isSignInError(result.error.status, result.error.code),
      });
      if (result.error.status === 404 || result.error.status === 409) {
        router.refresh();
      }
      return;
    }

    setBanTargetId(null);
    setBanReason("");
    if (input.action === "demote" && item.id === currentAdminId) {
      router.push("/account");
      return;
    }
    setNotice({
      tone: "success",
      message: result.data.changed
        ? successMessage
        : "No change was needed for that account.",
    });
    router.refresh();
  };

  const deleteUser = async (item: AdminUserListItem) => {
    if (busy) return;
    setBusy(item.id);
    setNotice(null);
    const result = await sendAdminJson<{ ok: boolean; changed: boolean }>(
      `/api/admin/users/${encodeURIComponent(item.id)}`,
      "DELETE"
    );
    setBusy(null);

    if (!result.ok) {
      setNotice({
        tone: "error",
        message: result.error.message,
        signInRequired: isSignInError(result.error.status, result.error.code),
      });
      if (result.error.status === 404 || result.error.status === 409) {
        router.refresh();
      }
      return;
    }

    setDeleteTargetId(null);
    setBanTargetId(null);
    setNotice({ tone: "success", message: `Deleted ${item.email}.` });
    router.refresh();
  };

  return (
    <div>
      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`mb-4 rounded-xl border px-4 py-3 text-[11px] leading-relaxed ${
            notice.tone === "error"
              ? "border-red-400/30 bg-red-400/10 text-red-200"
              : "border-champagne/25 bg-champagne/[0.06] text-bone/75"
          }`}
        >
          <p>{notice.message}</p>
          {notice.signInRequired ? (
            <Link
              href="/account?next=/admin/users"
              className="mt-2 inline-flex text-[10px] uppercase tracking-[0.18em] text-champagne underline underline-offset-4"
            >
              Sign in as admin
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-[12px]">
          <thead>
            <tr className="border-b border-white/10 text-[9px] uppercase tracking-[0.18em] text-bone/40">
              <th className="pb-3 pr-4 font-medium">Account</th>
              <th className="pb-3 pr-4 font-medium">Role</th>
              <th className="pb-3 pr-4 font-medium">Status</th>
              <th className="pb-3 pr-4 font-medium">Saved brief</th>
              <th className="pb-3 pr-4 font-medium">Joined</th>
              <th className="pb-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isSelf = item.id === currentAdminId;
              const canPromote = item.emailVerified && !item.banned;
              const rowBusy = busy === item.id;
              const anyBusy = busy !== null;
              return (
                <UserRows
                  key={item.id}
                  item={item}
                  isSelf={isSelf}
                  canPromote={canPromote}
                  rowBusy={rowBusy}
                  anyBusy={anyBusy}
                  banTargetId={banTargetId}
                  banReason={banReason}
                  deleteTargetId={deleteTargetId}
                  onBanReasonChange={setBanReason}
                  onStartBan={() => {
                    setDeleteTargetId(null);
                    setBanReason("");
                    setBanTargetId(item.id);
                  }}
                  onCancelBan={() => {
                    setBanTargetId(null);
                    setBanReason("");
                  }}
                  onConfirmBan={() =>
                    void runAction(
                      item,
                      {
                        action: "ban",
                        ...(banReason.trim()
                          ? { reason: banReason.trim() }
                          : {}),
                      },
                      `Banned ${item.email} and ended their sessions.`
                    )
                  }
                  onUnban={() =>
                    void runAction(
                      item,
                      { action: "unban" },
                      `Lifted the ban on ${item.email}.`
                    )
                  }
                  onPromote={() =>
                    void runAction(
                      item,
                      { action: "promote" },
                      `Promoted ${item.email} to admin.`
                    )
                  }
                  onDemote={() =>
                    void runAction(
                      item,
                      { action: "demote" },
                      isSelf
                        ? "Your admin role was removed."
                        : `Demoted ${item.email} to user.`
                    )
                  }
                  onStartDelete={() => {
                    setBanTargetId(null);
                    setDeleteTargetId(item.id);
                  }}
                  onCancelDelete={() => setDeleteTargetId(null)}
                  onConfirmDelete={() => void deleteUser(item)}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UserRows({
  item,
  isSelf,
  canPromote,
  rowBusy,
  anyBusy,
  banTargetId,
  banReason,
  deleteTargetId,
  onBanReasonChange,
  onStartBan,
  onCancelBan,
  onConfirmBan,
  onUnban,
  onPromote,
  onDemote,
  onStartDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  item: AdminUserListItem;
  isSelf: boolean;
  canPromote: boolean;
  rowBusy: boolean;
  anyBusy: boolean;
  banTargetId: string | null;
  banReason: string;
  deleteTargetId: string | null;
  onBanReasonChange: (value: string) => void;
  onStartBan: () => void;
  onCancelBan: () => void;
  onConfirmBan: () => void;
  onUnban: () => void;
  onPromote: () => void;
  onDemote: () => void;
  onStartDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  const banOpen = banTargetId === item.id;
  const deleteOpen = deleteTargetId === item.id;

  return (
    <>
      <tr className="border-b border-white/[0.06] align-top last:border-0">
        <td className="py-3.5 pr-4">
          <p className="break-all text-bone/85">{item.email}</p>
          <p className="mt-0.5 text-[11px] text-bone/45">{item.name}</p>
          {isSelf ? (
            <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-champagne/70">
              You
            </p>
          ) : null}
        </td>
        <td className="py-3.5 pr-4">
          <span
            className={adminPillClass(
              item.role === "admin" ? "accent" : "neutral"
            )}
          >
            {item.role}
          </span>
        </td>
        <td className="py-3.5 pr-4">
          <div className="flex flex-wrap gap-1.5">
            <span
              className={adminPillClass(
                item.emailVerified ? "success" : "warning"
              )}
            >
              {item.emailVerified ? "Verified" : "Unverified"}
            </span>
            {item.banned ? (
              <span className={adminPillClass("danger")}>Banned</span>
            ) : null}
          </div>
          {item.banned && item.banReason ? (
            <p className="mt-1.5 max-w-[180px] break-words text-[10px] leading-relaxed text-bone/40">
              Reason: {item.banReason}
            </p>
          ) : null}
        </td>
        <td className="whitespace-nowrap py-3.5 pr-4 text-[11px] text-bone/50">
          {item.briefUpdatedAt ? "Saved" : "None"}
        </td>
        <td className="whitespace-nowrap py-3.5 pr-4 text-[11px] text-bone/50">
          {formatAdminTimestamp(item.createdAt)}
        </td>
        <td className="py-3.5">
          {isSelf ? (
            <p className="max-w-[220px] text-[11px] leading-relaxed text-bone/45">
              Manage your own account from{" "}
              <Link
                href="/account"
                className="text-bone/70 underline underline-offset-4 hover:text-bone"
              >
                Account
              </Link>
              .
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {item.role === "user" ? (
                <button
                  type="button"
                  onClick={onPromote}
                  disabled={anyBusy || !canPromote}
                  title={
                    canPromote
                      ? undefined
                      : "Verify the email and lift any ban before promoting."
                  }
                  className={adminSecondaryButtonClass.replace("h-10", "h-8")}
                >
                  {rowBusy ? "Working…" : "Promote"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onDemote}
                  disabled={anyBusy}
                  className={adminSecondaryButtonClass.replace("h-10", "h-8")}
                >
                  {rowBusy ? "Working…" : "Demote"}
                </button>
              )}

              {item.banned ? (
                <button
                  type="button"
                  onClick={onUnban}
                  disabled={anyBusy}
                  className={adminSecondaryButtonClass.replace("h-10", "h-8")}
                >
                  {rowBusy ? "Working…" : "Unban"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartBan}
                  disabled={anyBusy || banOpen}
                  className={adminSecondaryButtonClass.replace("h-10", "h-8")}
                >
                  Ban
                </button>
              )}

              <button
                type="button"
                onClick={onStartDelete}
                disabled={anyBusy || deleteOpen}
                className={`${adminDangerButtonClass.replace("h-10", "h-8")}`}
              >
                Delete
              </button>
            </div>
          )}
        </td>
      </tr>

      {banOpen ? (
        <tr className="border-b border-white/[0.06]">
          <td colSpan={6} className="px-4 py-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!anyBusy) onConfirmBan();
              }}
              className="rounded-xl border border-red-400/25 bg-red-400/[0.05] p-4"
            >
              <label
                htmlFor={`ban-reason-${item.id}`}
                className="block text-[10px] uppercase tracking-[0.2em] text-bone/60"
              >
                Ban {item.email}
              </label>
              <p className="mt-1.5 text-[11px] leading-relaxed text-bone/50">
                Banning immediately signs this account out on every device and
                blocks new sign-ins. The optional reason is stored in the audit
                log.
              </p>
              <input
                id={`ban-reason-${item.id}`}
                type="text"
                value={banReason}
                onChange={(event) => onBanReasonChange(event.target.value)}
                maxLength={200}
                placeholder="Reason (optional)"
                className={`mt-3 ${adminInputClass}`}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={anyBusy}
                  className={adminDangerButtonClass}
                >
                  {rowBusy ? "Banning…" : "Confirm ban"}
                </button>
                <button
                  type="button"
                  onClick={onCancelBan}
                  disabled={anyBusy}
                  className={adminTextButtonClass}
                >
                  Cancel
                </button>
              </div>
            </form>
          </td>
        </tr>
      ) : null}

      {deleteOpen ? (
        <tr className="border-b border-white/[0.06]">
          <td colSpan={6} className="px-4 py-4">
            <div className="rounded-xl border border-red-400/25 bg-red-400/[0.05] p-4">
              <p className="text-[11px] leading-relaxed text-bone/75">
                Permanently delete{" "}
                <span className="break-all text-bone">{item.email}</span>?
                Their saved brief, feedback, suggestions, sessions, and sign-in
                accounts are removed. This cannot be undone.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onConfirmDelete}
                  disabled={anyBusy}
                  className={adminDangerButtonClass}
                >
                  {rowBusy ? "Deleting…" : "Delete permanently"}
                </button>
                <button
                  type="button"
                  onClick={onCancelDelete}
                  disabled={anyBusy}
                  className={adminTextButtonClass}
                >
                  Cancel
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
