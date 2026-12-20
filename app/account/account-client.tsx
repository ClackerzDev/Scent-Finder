"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  SummaryPills,
} from "@/components/preference-summary";
import { safeNextPath } from "@/lib/account/next-path";
import { authClient } from "@/lib/auth-client";
import { fetchFeedback } from "@/lib/feedback/client";
import {
  FEEDBACK_SENTIMENT_LABELS,
  type FragranceFeedbackItem,
} from "@/lib/feedback/types";
import {
  deleteAccountPreferences,
  fetchAccountPreferences,
  type SavedPreferences,
} from "@/lib/preferences/account";
import { sanitizePreferences } from "@/lib/recommendations/sanitize";
import { savePreferences } from "@/lib/recommendations/storage";
import type {
  RecommendationOptionNote,
  RecommendationOptions,
  RecommendationPreferences,
} from "@/lib/recommendations/types";

/**
 * Account and saved-brief management.
 *
 * - Signed-out visitors can create an account, sign in, verify their email, or
 *   request a password reset. Matching never requires any of this.
 * - Signed-in visitors can inspect their saved brief, load it explicitly into
 *   the browser for `/match`, or delete it after an inline confirmation.
 * - Signing out never clears answers saved locally in this browser.
 */

type AuthMode = "signin" | "signup" | "forgot";
type NoticeTone = "success" | "error" | "info";

interface Notice {
  tone: NoticeTone;
  message: string;
}

interface BriefState {
  userId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  saved: SavedPreferences | null;
}

interface FeedbackState {
  userId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  items: FragranceFeedbackItem[];
}

const LONGEVITY_LABELS: Record<string, string> = {
  moderate: "Moderate · 6–8 h",
  long: "Long · 8–10 h",
  "very-long": "Very long · 10+ h",
};

const SILLAGE_LABELS: Record<string, string> = {
  intimate: "Intimate",
  moderate: "Moderate",
  strong: "Strong",
};

const inputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20";
const labelClass =
  "block text-[10px] uppercase tracking-[0.22em] text-bone/55";
const primaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-champagne px-6 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-full border border-white/15 px-5 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";
const textButtonClass =
  "text-[10px] uppercase tracking-[0.18em] text-bone/50 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";

function verificationCallback(next: string | null): string {
  const params = new URLSearchParams({ verified: "1" });
  if (next) params.set("next", next);
  return `/account?${params.toString()}`;
}

function authErrorFields(error: unknown): {
  code: string | null;
  status: number | null;
  message: string;
} {
  let code: string | null = null;
  let status: number | null = null;
  let message = "";

  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    if (typeof record.status === "number") status = record.status;
    if (typeof record.code === "string") code = record.code;
    if (typeof record.message === "string") message = record.message;

    const body = record.error;
    if (typeof body === "object" && body !== null) {
      const bodyRecord = body as Record<string, unknown>;
      if (!code && typeof bodyRecord.code === "string") code = bodyRecord.code;
      if (typeof bodyRecord.message === "string") message = bodyRecord.message;
    }
  }

  return { code, status, message };
}

function StatusMessage({
  tone,
  children,
}: {
  tone: NoticeTone;
  children: ReactNode;
}) {
  const toneClass =
    tone === "error"
      ? "border-red-400/30 bg-red-400/10 text-red-200"
      : tone === "success"
        ? "border-champagne/25 bg-champagne/[0.06] text-bone/75"
        : "border-white/10 bg-white/[0.03] text-bone/65";

  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-[11px] leading-relaxed ${toneClass}`}
    >
      {children}
    </p>
  );
}

function BriefExtras({
  preferences,
  noteBySlug,
}: {
  preferences: RecommendationPreferences;
  noteBySlug: Map<string, RecommendationOptionNote>;
}) {
  const noteName = (slug: string) => noteBySlug.get(slug)?.name ?? slug;
  const lines: string[] = [];

  if (preferences.likeNotes.length > 0) {
    lines.push(
      `Liked notes: ${preferences.likeNotes.map(noteName).join(", ")}`
    );
  }
  if (preferences.avoidNotes.length > 0) {
    lines.push(
      `Avoided notes: ${preferences.avoidNotes.map(noteName).join(", ")}`
    );
  }

  const performance: string[] = [];
  if (preferences.longevity !== "any") {
    performance.push(
      `Longevity: ${LONGEVITY_LABELS[preferences.longevity] ?? preferences.longevity}`
    );
  }
  if (preferences.sillage !== "any") {
    performance.push(
      `Projection: ${SILLAGE_LABELS[preferences.sillage] ?? preferences.sillage}`
    );
  }
  if (preferences.strictAudience) performance.push("Strict audience");

  if (lines.length === 0 && performance.length === 0) return null;

  return (
    <div className="mt-4 space-y-1.5 text-[11px] leading-relaxed text-bone/55">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {performance.length > 0 ? <p>{performance.join(" · ")}</p> : null}
    </div>
  );
}

function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return `${new Intl.DateTimeFormat("en-PH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date)} UTC`;
  } catch {
    return iso;
  }
}

function isAdminUser(user: unknown): boolean {
  // `role` is exposed on the session only so admins see a dashboard link.
  // Every admin page and API re-checks the database; this is never trusted.
  if (typeof user !== "object" || user === null) return false;
  return (user as { role?: unknown }).role === "admin";
}

export function AccountClient({ options }: { options: RecommendationOptions }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionState = authClient.useSession();
  const refetchSession = sessionState.refetch;

  const user = sessionState.data?.user ?? null;
  const userId = user?.id ?? null;
  const userEmailVerified = user?.emailVerified ?? false;

  const next = safeNextPath(searchParams.get("next"));
  const resetToken = searchParams.get("token");
  const linkError = searchParams.get("error");
  const verifiedParam = searchParams.get("verified") === "1";
  const isResetting = Boolean(resetToken);

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<Notice | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<
    string | null
  >(null);
  const [resendBusy, setResendBusy] = useState(false);

  const [brief, setBrief] = useState<BriefState>({
    userId: null,
    status: "idle",
    saved: null,
  });
  const [briefBusy, setBriefBusy] = useState<"none" | "delete">("none");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [briefNotice, setBriefNotice] = useState<Notice | null>(null);

  const [feedback, setFeedback] = useState<FeedbackState>({
    userId: null,
    status: "idle",
    items: [],
  });

  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null
  );
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    tone: NoticeTone;
    message: string;
  } | null>(null);

  const noteBySlug = useMemo(
    () => new Map(options.notes.map((note) => [note.slug, note])),
    [options.notes]
  );

  useEffect(() => {
    if (!userId || isResetting || !userEmailVerified) return;

    const controller = new AbortController();
    let active = true;

    void fetchAccountPreferences({ signal: controller.signal }).then(
      (result) => {
        if (!active) return;
        if (result.ok) {
          setBrief({
            userId,
            status: "ready",
            saved: result.data.saved,
          });
        } else if (result.code === "unauthorized") {
          setBrief({ userId, status: "idle", saved: null });
          void refetchSession();
        } else if (result.code !== "aborted") {
          setBrief({ userId, status: "error", saved: null });
        }
      }
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, isResetting, userEmailVerified, refetchSession]);

  useEffect(() => {
    if (!userId || isResetting || !userEmailVerified) return;

    const controller = new AbortController();
    let active = true;

    void fetchFeedback({ signal: controller.signal }).then((result) => {
      if (!active) return;
      if (result.ok) {
        setFeedback({ userId, status: "ready", items: result.data });
      } else if (result.code === "unauthorized") {
        setFeedback({ userId, status: "idle", items: [] });
        void refetchSession();
      } else if (result.code !== "aborted") {
        setFeedback({ userId, status: "error", items: [] });
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, isResetting, userEmailVerified, refetchSession]);

  const feedbackState: FeedbackState =
    userId && userEmailVerified && !isResetting
      ? feedback.userId === userId && feedback.status !== "idle"
        ? feedback
        : { userId, status: "loading", items: [] }
      : { userId: null, status: "idle", items: [] };

  // Treat "not fetched for this user yet" as loading without writing state
  // from an effect body. A brief fetched for a previous user is never shown.
  const briefState: BriefState =
    userId && userEmailVerified && !isResetting
      ? brief.userId === userId && brief.status !== "idle"
        ? brief
        : { userId, status: "loading", saved: null }
      : { userId: null, status: "idle", saved: null };

  const cleanAccountUrl = next
    ? `/account?next=${encodeURIComponent(next)}`
    : "/account";

  const resetFormMessages = () => {
    setFormError(null);
  };

  const switchMode = (nextMode: AuthMode) => {
    resetFormMessages();
    setFormNotice(null);
    setMode(nextMode);
  };

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setFormError("Enter your email and password.");
      return;
    }

    setAuthBusy(true);
    const { error } = await authClient.signIn.email({
      email: trimmedEmail,
      password,
      callbackURL: verificationCallback(next),
    });
    setAuthBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (
        fields.code === "EMAIL_NOT_VERIFIED" ||
        /email not verified/i.test(fields.message)
      ) {
        setPendingVerificationEmail(trimmedEmail);
        setFormNotice({
          tone: "info",
          message:
            "Verify your email before signing in. We sent a fresh verification link to your inbox.",
        });
        return;
      }
      if (fields.status === 429) {
        setFormError("Too many attempts. Wait a moment, then try again.");
        return;
      }
      if (
        fields.code === "INVALID_EMAIL_OR_PASSWORD" ||
        fields.status === 401
      ) {
        setFormError("That email and password combination is incorrect.");
        return;
      }
      setFormError("We couldn't sign you in right now. Try again.");
      return;
    }

    setPassword("");
    setPendingVerificationEmail(null);
    await refetchSession();
    if (next) {
      router.push(next);
    }
  };

  const handleSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setFormError("Enter your email address.");
      return;
    }
    if (password.length < 8) {
      setFormError("Use at least 8 characters for your password.");
      return;
    }
    if (password.length > 128) {
      setFormError("Use 128 characters or fewer for your password.");
      return;
    }

    setAuthBusy(true);
    const derivedName =
      trimmedEmail.split("@")[0]?.slice(0, 60) || "Scent Match user";
    const { error } = await authClient.signUp.email({
      email: trimmedEmail,
      password,
      name: derivedName,
      callbackURL: verificationCallback(next),
    });
    setAuthBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (fields.status === 429) {
        setFormError("Too many attempts. Wait a moment, then try again.");
        return;
      }
      if (fields.code === "PASSWORD_TOO_SHORT") {
        setFormError("Use at least 8 characters for your password.");
        return;
      }
      if (fields.code === "PASSWORD_TOO_LONG") {
        setFormError("Use 128 characters or fewer for your password.");
        return;
      }
      if (fields.code === "INVALID_EMAIL") {
        setFormError("Enter a valid email address.");
        return;
      }
      setFormError(
        "We couldn't create your account right now. Check your details and try again."
      );
      return;
    }

    setPendingVerificationEmail(trimmedEmail);
    setPassword("");
    setFormNotice({
      tone: "success",
      message:
        "Check your inbox. If that email can be used, we sent a verification link to finish setting up your account. Verify it, then sign in.",
    });
    setMode("signin");
  };

  const handleResendVerification = async () => {
    const target =
      pendingVerificationEmail ?? user?.email ?? email.trim().toLowerCase();
    if (!target) {
      setFormError("Enter your email address first.");
      return;
    }

    setResendBusy(true);
    setFormError(null);
    const { error } = await authClient.sendVerificationEmail({
      email: target,
      callbackURL: verificationCallback(next),
    });
    setResendBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (fields.status === 429) {
        setFormNotice({
          tone: "error",
          message: "Too many requests. Wait a moment, then try again.",
        });
        return;
      }
      setFormNotice({
        tone: "error",
        message: "We couldn't resend the verification email right now. Try again.",
      });
      return;
    }

    setFormNotice({
      tone: "success",
      message:
        "If that account still needs verification, we sent a new link. Check your inbox.",
    });
  };

  const handleForgotPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setFormError("Enter your email address.");
      return;
    }

    const redirectTo = `${window.location.origin}${
      next ? `/account?next=${encodeURIComponent(next)}` : "/account"
    }`;

    setAuthBusy(true);
    const { error } = await authClient.requestPasswordReset({
      email: trimmedEmail,
      redirectTo,
    });
    setAuthBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (fields.status === 429) {
        setFormError("Too many requests. Wait a moment, then try again.");
        return;
      }
      setFormError(
        "We couldn't send a reset link right now. Check the address and try again."
      );
      return;
    }

    setFormNotice({
      tone: "success",
      message:
        "If an account exists for that email, we sent a password reset link. Check your inbox.",
    });
    setMode("signin");
  };

  const handleResetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!resetToken) {
      setFormError("That reset link is missing its token. Request a new one.");
      return;
    }
    if (password.length < 8) {
      setFormError("Use at least 8 characters for your new password.");
      return;
    }
    if (password.length > 128) {
      setFormError("Use 128 characters or fewer for your new password.");
      return;
    }
    if (password !== confirmPassword) {
      setFormError("The two passwords do not match.");
      return;
    }

    setAuthBusy(true);
    const { error } = await authClient.resetPassword({
      newPassword: password,
      token: resetToken,
    });
    setAuthBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (fields.status === 429) {
        setFormError("Too many attempts. Wait a moment, then try again.");
        return;
      }
      if (
        fields.code === "INVALID_TOKEN" ||
        /invalid token/i.test(fields.message)
      ) {
        setFormError(
          "That reset link is invalid or has expired. Request a new reset link."
        );
        return;
      }
      if (fields.code === "PASSWORD_TOO_SHORT") {
        setFormError("Use at least 8 characters for your new password.");
        return;
      }
      if (fields.code === "PASSWORD_TOO_LONG") {
        setFormError("Use 128 characters or fewer for your new password.");
        return;
      }
      setFormError("We couldn't update your password right now. Try again.");
      return;
    }

    setPassword("");
    setConfirmPassword("");
    setMode("signin");
    setPendingVerificationEmail(null);
    setFormNotice({
      tone: "success",
      message: "Password updated. Sign in with your new password.",
    });
    await refetchSession();
    router.replace(cleanAccountUrl);
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setBriefNotice(null);
    const { error } = await authClient.signOut();
    setAuthBusy(false);

    if (error) {
      setBriefNotice({
        tone: "error",
        message: "We couldn't sign you out right now. Try again.",
      });
      return;
    }

    setBrief({ userId: null, status: "idle", saved: null });
    setFeedback({ userId: null, status: "idle", items: [] });
    setBriefNotice(null);
    setConfirmDelete(false);
    setDeleteConfirmEmail("");
    setDeletePassword("");
    setDeleteAccountError(null);
    setMode("signin");
    setFormNotice({
      tone: "success",
      message:
        "You're signed out. Answers saved in this browser stay on this device.",
    });
    await refetchSession();
  };

  const handleExportData = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportNotice(null);

    let response: Response;
    try {
      response = await fetch("/api/account/export", {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
    } catch {
      setExportBusy(false);
      setExportNotice({
        tone: "error",
        message:
          "We couldn't reach the server. Check your connection and try again.",
      });
      return;
    }

    if (!response.ok) {
      setExportBusy(false);
      if (response.status === 401) {
        setBrief({ userId: null, status: "idle", saved: null });
        setExportNotice({
          tone: "error",
          message:
            "Your session has ended. Sign in again to export your account data.",
        });
        void refetchSession();
        return;
      }
      if (response.status === 403) {
        setExportNotice({
          tone: "error",
          message:
            "Verify your email address before exporting your account data.",
        });
        return;
      }
      if (response.status === 429) {
        setExportNotice({
          tone: "error",
          message: "Too many requests. Wait a moment, then try again.",
        });
        return;
      }
      setExportNotice({
        tone: "error",
        message:
          "We couldn't prepare your export right now. Try again in a moment.",
      });
      return;
    }

    try {
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/i.exec(disposition);
      const filename =
        filenameMatch?.[1] &&
        /^[a-z0-9._-]+$/i.test(filenameMatch[1])
          ? filenameMatch[1]
          : "scent-match-account-export.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportNotice({
        tone: "success",
        message: "Your account export was downloaded.",
      });
    } catch {
      setExportNotice({
        tone: "error",
        message:
          "We couldn't save the export file. Try again in a moment.",
      });
    }
    setExportBusy(false);
  };

  const handleDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || deleteAccountBusy) return;
    setDeleteAccountError(null);

    const typedEmail = deleteConfirmEmail.trim().toLowerCase();
    if (typedEmail !== user.email.toLowerCase()) {
      setDeleteAccountError(
        `Type ${user.email} exactly to confirm account deletion.`
      );
      return;
    }
    if (!deletePassword) {
      setDeleteAccountError(
        "Enter your current password to delete your account."
      );
      return;
    }

    setDeleteAccountBusy(true);
    const { error } = await authClient.deleteUser({ password: deletePassword });
    setDeleteAccountBusy(false);

    if (error) {
      const fields = authErrorFields(error);
      if (
        fields.code === "LAST_ADMIN" ||
        /last active admin/i.test(fields.message)
      ) {
        setDeleteAccountError(
          fields.message ||
            "You are the last active admin. Promote another admin before deleting this account."
        );
        return;
      }
      if (
        fields.code === "INVALID_PASSWORD" ||
        /invalid password/i.test(fields.message) ||
        /password.*incorrect/i.test(fields.message)
      ) {
        setDeleteAccountError("That password is incorrect.");
        return;
      }
      if (fields.status === 429) {
        setDeleteAccountError(
          "Too many attempts. Wait a moment, then try again."
        );
        return;
      }
      if (fields.status === 401) {
        setBrief({ userId: null, status: "idle", saved: null });
        setDeleteAccountError(
          "Your session has ended. Sign in again to delete your account."
        );
        void refetchSession();
        return;
      }
      setDeleteAccountError(
        "We couldn't delete your account right now. Try again."
      );
      return;
    }

    setDeleteConfirmEmail("");
    setDeletePassword("");
    setDeleteAccountError(null);
    setBrief({ userId: null, status: "idle", saved: null });
    setFeedback({ userId: null, status: "idle", items: [] });
    setBriefNotice(null);
    setConfirmDelete(false);
    setMode("signin");
    setFormNotice({
      tone: "success",
      message:
        "Your account and saved data were deleted. Answers saved in this browser stay on this device.",
    });
    await refetchSession();
    router.replace(cleanAccountUrl);
  };

  const handleLoadIntoMatch = () => {
    if (briefState.status !== "ready" || !briefState.saved) return;
    const sanitized = sanitizePreferences(
      briefState.saved.preferences,
      options
    );
    if (!sanitized) {
      setBriefNotice({
        tone: "error",
        message: "That saved brief could not be read. Delete it and save a new one from Match.",
      });
      return;
    }
    if (!savePreferences(sanitized)) {
      setBriefNotice({
        tone: "error",
        message:
          "Your browser blocked local storage, so the brief could not be loaded into Match. You can still rebuild it there.",
      });
      return;
    }
    router.push("/match");
  };

  const handleDeleteBrief = async () => {
    if (!userId) return;
    setBriefBusy("delete");
    setBriefNotice(null);
    const result = await deleteAccountPreferences();
    setBriefBusy("none");

    if (result.ok) {
      setBrief({ userId, status: "ready", saved: null });
      setConfirmDelete(false);
      setBriefNotice({ tone: "success", message: "Saved brief deleted." });
      return;
    }
    if (result.code === "unauthorized") {
      setBrief({ userId: null, status: "idle", saved: null });
      setConfirmDelete(false);
      setFormNotice({
        tone: "error",
        message: "Your session has ended. Sign in again to manage your account.",
      });
      void refetchSession();
      return;
    }
    if (result.status === 429) {
      setBriefNotice({
        tone: "error",
        message: "Too many requests. Wait a moment, then try again.",
      });
    } else {
      setBriefNotice({
        tone: "error",
        message: "We couldn't delete your saved brief right now. Try again.",
      });
    }
  };

  const renderResetForm = () => (
    <section
      aria-labelledby="reset-heading"
      className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
    >
      <h2
        id="reset-heading"
        className="text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
      >
        Choose a new password
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-bone/55">
        Resetting your password signs you out on every device. Use at least 8
        characters.
      </p>

      <form onSubmit={handleResetPassword} className="mt-6 space-y-5" noValidate>
        <div>
          <label htmlFor="reset-password" className={labelClass}>
            New password
          </label>
          <input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`mt-2 ${inputClass}`}
            placeholder="At least 8 characters"
          />
        </div>
        <div>
          <label htmlFor="reset-confirm" className={labelClass}>
            Confirm new password
          </label>
          <input
            id="reset-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className={`mt-2 ${inputClass}`}
            placeholder="Repeat your new password"
          />
        </div>

        {formError ? (
          <StatusMessage tone="error">{formError}</StatusMessage>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={authBusy} className={primaryButtonClass}>
            {authBusy ? "Updating…" : "Update password"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPassword("");
              setConfirmPassword("");
              setFormError(null);
              setMode("forgot");
              router.replace(cleanAccountUrl);
            }}
            className={secondaryButtonClass}
          >
            Request a new link
          </button>
        </div>
      </form>
    </section>
  );

  const renderSignedOut = () => (
    <div className="mt-8 space-y-4">
      {verifiedParam ? (
        <StatusMessage tone="success">
          Email verified. Sign in to continue.
        </StatusMessage>
      ) : null}
      {linkError && !resetToken ? (
        <StatusMessage tone="error">
          That link is invalid or has expired. Sign in to request a new
          verification email, or use Forgot password to request a new reset
          link.
        </StatusMessage>
      ) : null}
      {next ? (
        <p className="text-[11px] leading-relaxed text-bone/45">
          After signing in, you&apos;ll continue where you left off.
        </p>
      ) : null}

      <section
        aria-labelledby="auth-heading"
        className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
      >
        {mode === "forgot" ? (
          <>
            <h2
              id="auth-heading"
              className="text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
            >
              Reset your password
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Enter your email address and we&apos;ll send a link to choose a
              new password.
            </p>
            <form
              onSubmit={handleForgotPassword}
              className="mt-6 space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="forgot-email" className={labelClass}>
                  Email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={`mt-2 ${inputClass}`}
                  placeholder="you@example.com"
                />
              </div>

              {formError ? (
                <StatusMessage tone="error">{formError}</StatusMessage>
              ) : null}
              {formNotice ? (
                <StatusMessage tone={formNotice.tone}>
                  {formNotice.message}
                </StatusMessage>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={authBusy}
                  className={primaryButtonClass}
                >
                  {authBusy ? "Sending…" : "Send reset link"}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className={textButtonClass}
                >
                  Back to sign in
                </button>
              </div>
            </form>
          </>
        ) : mode === "signup" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="auth-heading"
                className="text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
              >
                Create an account
              </h2>
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className={textButtonClass}
              >
                Sign in instead
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Save your brief across browsers. We&apos;ll email you a link to
              verify your address before you can sign in.
            </p>
            <form
              onSubmit={handleSignUp}
              className="mt-6 space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="signup-email" className={labelClass}>
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={`mt-2 ${inputClass}`}
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <label htmlFor="signup-password" className={labelClass}>
                  Password
                </label>
                <input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={`mt-2 ${inputClass}`}
                  placeholder="At least 8 characters"
                />
              </div>

              {formError ? (
                <StatusMessage tone="error">{formError}</StatusMessage>
              ) : null}
              {formNotice ? (
                <StatusMessage tone={formNotice.tone}>
                  {formNotice.message}
                </StatusMessage>
              ) : null}

              <button
                type="submit"
                disabled={authBusy}
                className={primaryButtonClass}
              >
                {authBusy ? "Creating account…" : "Create account"}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="auth-heading"
                className="text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
              >
                Sign in
              </h2>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={textButtonClass}
              >
                Create an account
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Sign in to see your saved brief or load it into Match.
            </p>
            <form
              onSubmit={handleSignIn}
              className="mt-6 space-y-5"
              noValidate
            >
              <div>
                <label htmlFor="signin-email" className={labelClass}>
                  Email
                </label>
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={`mt-2 ${inputClass}`}
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="signin-password" className={labelClass}>
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className={textButtonClass}
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="signin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={`mt-2 ${inputClass}`}
                  placeholder="Your password"
                />
              </div>

              {formError ? (
                <StatusMessage tone="error">{formError}</StatusMessage>
              ) : null}
              {formNotice ? (
                <StatusMessage tone={formNotice.tone}>
                  {formNotice.message}
                </StatusMessage>
              ) : null}
              {pendingVerificationEmail ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleResendVerification()}
                    disabled={resendBusy}
                    className={secondaryButtonClass}
                  >
                    {resendBusy
                      ? "Sending…"
                      : "Resend verification email"}
                  </button>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={authBusy}
                className={primaryButtonClass}
              >
                {authBusy ? "Signing in…" : "Sign in"}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );

  const renderSignedIn = () => {
    const saved = briefState.status === "ready" ? briefState.saved : null;
    const briefHeading = !userEmailVerified
      ? "Saved brief"
      : briefState.status === "ready"
        ? briefState.saved
          ? "Your account brief"
          : "No saved brief yet"
        : "Saved brief";
    const deleteEmailMatches = user
      ? deleteConfirmEmail.trim().toLowerCase() === user.email.toLowerCase()
      : false;

    return (
      <div className="mt-8 space-y-5">
        {verifiedParam ? (
          <StatusMessage tone="success">
            Email verified. You&apos;re signed in.
          </StatusMessage>
        ) : null}

        <section
          aria-labelledby="account-heading"
          className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Account
              </p>
              <h2
                id="account-heading"
                className="mt-2 break-words text-lg font-semibold text-bone"
              >
                {user?.email}
              </h2>
              <p className="mt-1 text-[11px] text-bone/45">
                {userEmailVerified ? "Email verified" : "Email not verified"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdminUser(user) ? (
                <Link href="/admin" className={secondaryButtonClass}>
                  Admin dashboard
                </Link>
              ) : null}
              <Link href="/submit" className={secondaryButtonClass}>
                Suggest a fragrance
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={authBusy}
                className={secondaryButtonClass}
              >
                {authBusy ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </div>

          {!userEmailVerified ? (
            <div className="mt-4 space-y-3">
              <StatusMessage tone="info">
                Verify your email address to finish setting up your account.
              </StatusMessage>
              <button
                type="button"
                onClick={() => void handleResendVerification()}
                disabled={resendBusy}
                className={secondaryButtonClass}
              >
                {resendBusy ? "Sending…" : "Resend verification email"}
              </button>
            </div>
          ) : null}

          {formNotice ? (
            <div className="mt-4">
              <StatusMessage tone={formNotice.tone}>
                {formNotice.message}
              </StatusMessage>
            </div>
          ) : null}

          <p className="mt-4 text-[11px] leading-relaxed text-bone/45">
            Signing out does not clear answers saved in this browser.
          </p>
        </section>

        <section
          aria-labelledby="saved-brief-heading"
          className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Saved brief
              </p>
              <h2
                id="saved-brief-heading"
                className="mt-2 text-lg font-semibold text-bone"
              >
                {briefHeading}
              </h2>
            </div>
            {saved ? (
              <p className="text-[10px] uppercase tracking-[0.16em] text-bone/40">
                Last saved {formatSavedAt(saved.updatedAt)}
              </p>
            ) : null}
          </div>

          {!userEmailVerified ? (
            <p className="mt-4 text-sm leading-relaxed text-bone/55">
              Verify your email address first. Saved briefs are available once
              your account is verified.
            </p>
          ) : null}

          {userEmailVerified && briefState.status === "loading" ? (
            <p role="status" className="mt-4 text-[11px] text-bone/45">
              Loading your saved brief…
            </p>
          ) : null}

          {userEmailVerified && briefState.status === "error" ? (
            <div className="mt-4">
              <StatusMessage tone="error">
                We couldn&apos;t load your saved brief right now. Refresh the
                page to try again.
              </StatusMessage>
            </div>
          ) : null}

          {briefState.status === "ready" && !saved ? (
            <div className="mt-4">
              <p className="text-sm leading-relaxed text-bone/55">
                Nothing is stored in your account yet. Build a brief in Match,
                then choose <span className="text-bone/80">Save to account</span>{" "}
                when you want to keep it.
              </p>
              <Link
                href="/match"
                className={`${secondaryButtonClass} mt-4`}
              >
                Open Match
              </Link>
            </div>
          ) : null}

          {saved ? (
            <>
              <div className="mt-4">
                <SummaryPills
                  preferences={saved.preferences}
                  noteBySlug={noteBySlug}
                />
              </div>
              <BriefExtras
                preferences={saved.preferences}
                noteBySlug={noteBySlug}
              />

              {briefNotice ? (
                <div className="mt-4">
                  <StatusMessage tone={briefNotice.tone}>
                    {briefNotice.message}
                  </StatusMessage>
                </div>
              ) : null}

              {confirmDelete ? (
                <div className="mt-4 rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3">
                  <p className="text-[11px] leading-relaxed text-bone/70">
                    Delete your saved brief? This cannot be undone. Answers
                    stored in this browser are not affected.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteBrief()}
                      disabled={briefBusy === "delete"}
                      className="inline-flex h-9 items-center justify-center rounded-full border border-red-300/40 bg-red-400/15 px-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-red-100 transition hover:bg-red-400/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-200 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {briefBusy === "delete"
                        ? "Deleting…"
                        : "Delete permanently"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={briefBusy === "delete"}
                      className={textButtonClass}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleLoadIntoMatch}
                    className={primaryButtonClass}
                  >
                    Load in Match
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBriefNotice(null);
                      setConfirmDelete(true);
                    }}
                    className={secondaryButtonClass}
                  >
                    Delete saved brief
                  </button>
                </div>
              )}
            </>
          ) : briefState.status === "ready" && briefNotice ? (
            <div className="mt-4">
              <StatusMessage tone={briefNotice.tone}>
                {briefNotice.message}
              </StatusMessage>
            </div>
          ) : null}
        </section>

        <section
          aria-labelledby="feedback-heading"
          className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Personal
              </p>
              <h2
                id="feedback-heading"
                className="mt-2 text-lg font-semibold text-bone"
              >
                Your feedback
              </h2>
            </div>
            {feedbackState.status === "ready" && feedbackState.items.length > 0 ? (
              <p className="text-[10px] uppercase tracking-[0.16em] text-bone/40">
                {feedbackState.items.length}{" "}
                {feedbackState.items.length === 1 ? "fragrance" : "fragrances"}
              </p>
            ) : null}
          </div>

          {!userEmailVerified ? (
            <p className="mt-4 text-sm leading-relaxed text-bone/55">
              Verify your email address first. Feedback is available once your
              account is verified.
            </p>
          ) : null}

          {userEmailVerified && feedbackState.status === "loading" ? (
            <p role="status" className="mt-4 text-[11px] text-bone/45">
              Loading your feedback…
            </p>
          ) : null}

          {userEmailVerified && feedbackState.status === "error" ? (
            <div className="mt-4">
              <StatusMessage tone="error">
                We couldn&apos;t load your feedback right now. Refresh the page
                to try again.
              </StatusMessage>
            </div>
          ) : null}

          {feedbackState.status === "ready" &&
          feedbackState.items.length === 0 ? (
            <div className="mt-4">
              <p className="text-sm leading-relaxed text-bone/55">
                No feedback yet. Open a fragrance or your Match results to
                wishlist scents, mark them tried or owned, or record a quick
                impression.
              </p>
              <Link
                href="/match"
                className={`${secondaryButtonClass} mt-4`}
              >
                Open Match
              </Link>
            </div>
          ) : null}

          {feedbackState.status === "ready" &&
          feedbackState.items.length > 0 ? (
            <ul className="mt-4 divide-y divide-white/[0.06]">
              {feedbackState.items.map((item) => {
                const tags: string[] = [];
                if (item.wishlist) tags.push("Wishlist");
                if (item.tried) tags.push("Tried");
                if (item.owned) tags.push("Owned");
                if (item.sentiment) {
                  tags.push(FEEDBACK_SENTIMENT_LABELS[item.sentiment]);
                }
                return (
                  <li
                    key={item.fragranceId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/scent/${item.slug}`}
                        className="break-words text-sm font-semibold text-bone transition hover:text-champagne"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-bone/45">
                        {item.brand}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex h-6 items-center rounded-full border border-champagne/25 bg-champagne/[0.07] px-2.5 text-[9px] uppercase tracking-[0.14em] text-champagne/90"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>

        <section
          aria-labelledby="account-data-heading"
          className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
        >
          <p className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
            Your data
          </p>
          <h2
            id="account-data-heading"
            className="mt-2 text-lg font-semibold text-bone"
          >
            Export account data
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-[1.75] text-bone/55">
            Download a JSON copy of your account details, saved brief,
            fragrance feedback, and suggestions. The export never includes your
            password, sessions, or verification tokens.
          </p>
          {userEmailVerified ? (
            <>
              <button
                type="button"
                onClick={() => void handleExportData()}
                disabled={exportBusy}
                className={`${secondaryButtonClass} mt-4`}
              >
                {exportBusy ? "Preparing export…" : "Export data (JSON)"}
              </button>
              {exportNotice ? (
                <div className="mt-4">
                  <StatusMessage tone={exportNotice.tone}>
                    {exportNotice.message}
                  </StatusMessage>
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-4 text-[11px] leading-relaxed text-bone/45">
              Verify your email address to export your account data.
            </p>
          )}
        </section>

        <section
          aria-labelledby="delete-account-heading"
          className="rounded-3xl border border-red-400/25 bg-red-400/[0.04] p-6 md:p-9"
        >
          <p className="text-[10px] uppercase tracking-[0.26em] text-red-200/70">
            Danger zone
          </p>
          <h2
            id="delete-account-heading"
            className="mt-2 text-lg font-semibold text-bone"
          >
            Delete account
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-[1.75] text-bone/55">
            Permanently delete your account, saved brief, fragrance feedback,
            suggestions, sessions, and sign-in data. This cannot be undone.
            Answers saved in this browser stay on this device.
          </p>
          {isAdminUser(user) ? (
            <p className="mt-2 text-[11px] leading-relaxed text-bone/45">
              If you are the last active admin, promote another admin before
              deleting this account.
            </p>
          ) : null}

          <form
            onSubmit={handleDeleteAccount}
            className="mt-5 space-y-4"
            noValidate
          >
            <div>
              <label htmlFor="delete-account-email" className={labelClass}>
                Type your email to confirm
              </label>
              <input
                id="delete-account-email"
                type="text"
                autoComplete="off"
                value={deleteConfirmEmail}
                onChange={(event) => {
                  setDeleteConfirmEmail(event.target.value);
                  setDeleteAccountError(null);
                }}
                className={`mt-2 ${inputClass}`}
                placeholder={user?.email ?? ""}
              />
            </div>
            <div>
              <label htmlFor="delete-account-password" className={labelClass}>
                Current password
              </label>
              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => {
                  setDeletePassword(event.target.value);
                  setDeleteAccountError(null);
                }}
                className={`mt-2 ${inputClass}`}
                placeholder="Your password"
              />
            </div>

            {deleteAccountError ? (
              <StatusMessage tone="error">{deleteAccountError}</StatusMessage>
            ) : null}

            <button
              type="submit"
              disabled={
                deleteAccountBusy ||
                !deleteEmailMatches ||
                deletePassword.length === 0
              }
              className="inline-flex h-11 items-center justify-center rounded-full border border-red-300/40 bg-red-400/15 px-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-red-100 transition hover:bg-red-400/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {deleteAccountBusy
                ? "Deleting account…"
                : "Delete account permanently"}
            </button>
          </form>
        </section>
      </div>
    );
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          Account
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
          Save your
          <span className="block text-champagne">brief.</span>
        </h1>
        <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
          Matching is always available without an account. Sign in only when
          you want to keep a saved brief across browsers.
        </p>
      </header>

      {isResetting
        ? renderResetForm()
        : sessionState.isPending
          ? (
              <div
                className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
                aria-busy="true"
                aria-label="Checking your session"
              >
                <div className="h-3 w-28 rounded bg-white/10" />
                <div className="mt-4 h-8 w-1/2 rounded bg-white/10" />
                <div className="mt-6 h-24 rounded-2xl border border-white/10 bg-white/[0.02]" />
              </div>
            )
          : user
            ? renderSignedIn()
            : renderSignedOut()}
    </main>
  );
}
