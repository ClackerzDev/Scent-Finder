"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendAdminJson, type AdminApiIssue } from "@/lib/admin/client";
import {
  AUDIENCE_OPTIONS,
  LONGEVITY_PRESETS,
  SEASON_LABEL_BY_CODE,
  SILLAGE_PRESETS,
  STATUS_OPTIONS,
} from "@/lib/admin/catalog";
import type { AdminFragranceInput } from "@/lib/admin/schema";
import type {
  AdminCatalogOptions,
  AdminFragranceRecord,
  AdminSubmissionPrefill,
} from "@/lib/admin/types";
import {
  adminHintClass,
  adminInputClass,
  adminLabelClass,
  adminPanelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
  adminTextareaClass,
} from "@/lib/admin/ui";
import type {
  Audience,
  NoteFamily,
  NoteLayer,
  Occasion,
  SeasonCode,
} from "@/lib/catalog/types";

type BrandMode = "existing" | "new";
type Status = "draft" | "published" | "archived";

interface NoteRowState {
  noteSlug: string;
  layer: NoteLayer;
  strength: number;
  dominant: boolean;
}

interface FamilyWeightState {
  family: NoteFamily;
  weight: number;
}

interface FormState {
  slug: string;
  name: string;
  brandMode: BrandMode;
  brandSlug: string;
  newBrandName: string;
  concentration: string;
  audience: Audience;
  pricePhp: string;
  priceUpdatedAt: string;
  status: Status;
  seasonCode: SeasonCode;
  longevity: string;
  longevityLevel: number;
  sillage: string;
  sillageLevel: number;
  description: string;
  occasions: Occasion[];
  families: FamilyWeightState[];
  notes: NoteRowState[];
}

interface PresetOption {
  label: string;
  level: number;
}

const LAYER_OPTIONS: { value: NoteLayer; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "heart", label: "Heart" },
  { value: "base", label: "Base" },
];

function presetKey(option: PresetOption): string {
  return `${option.level}|${option.label}`;
}

function withCurrentOption(
  presets: readonly PresetOption[],
  label: string,
  level: number
): PresetOption[] {
  const options = presets.map((preset) => ({ ...preset }));
  if (!options.some((option) => option.label === label && option.level === level)) {
    return [{ label, level }, ...options];
  }
  return options;
}

function slugifySubmissionPart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function initialState(
  record: AdminFragranceRecord | null,
  today: string,
  prefill?: AdminSubmissionPrefill | null,
  options?: AdminCatalogOptions
): FormState {
  if (record) {
    return {
      slug: record.slug,
      name: record.name,
      brandMode: "existing",
      brandSlug: record.brandSlug,
      newBrandName: "",
      concentration: record.concentration,
      audience: record.audience,
      pricePhp: String(record.pricePhp),
      priceUpdatedAt: record.priceUpdatedAt.slice(0, 10),
      status: record.status,
      seasonCode: record.seasonCode,
      longevity: record.longevity,
      longevityLevel: record.longevityLevel,
      sillage: record.sillage,
      sillageLevel: record.sillageLevel,
      description: record.description,
      occasions: [...record.occasions],
      families: record.families.map((row) => ({
        family: row.family,
        weight: row.weight,
      })),
      notes: record.notes.map((row) => ({
        noteSlug: row.noteSlug,
        layer: row.layer,
        strength: row.strength,
        dominant: row.dominant,
      })),
    };
  }

  const base: FormState = {
    slug: "",
    name: "",
    brandMode: "existing",
    brandSlug: "",
    newBrandName: "",
    concentration: "Eau de Parfum",
    audience: "unisex",
    pricePhp: "",
    priceUpdatedAt: today,
    status: "draft",
    seasonCode: "all",
    longevity: LONGEVITY_PRESETS[1].label,
    longevityLevel: LONGEVITY_PRESETS[1].level,
    sillage: SILLAGE_PRESETS[1].label,
    sillageLevel: SILLAGE_PRESETS[1].level,
    description: "",
    occasions: [],
    families: [],
    notes: [],
  };

  if (!prefill) return base;

  const trimmedName = prefill.name.trim().slice(0, 120);
  const trimmedBrand = prefill.brandName.trim().slice(0, 80);
  const existingBrand = options?.brands.find(
    (brand) => brand.name.trim().toLowerCase() === trimmedBrand.toLowerCase()
  );
  const slugParts = [
    slugifySubmissionPart(trimmedBrand),
    slugifySubmissionPart(trimmedName),
  ].filter(Boolean);
  const suggestedSlug = slugParts.join("-").slice(0, 120).replace(/-+$/g, "");

  return {
    ...base,
    slug: suggestedSlug,
    name: trimmedName,
    brandMode: existingBrand ? "existing" : "new",
    brandSlug: existingBrand?.slug ?? "",
    newBrandName: existingBrand ? "" : trimmedBrand,
  };
}

function FieldIssue({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1.5 text-[11px] leading-relaxed text-red-300">{message}</p>;
}

export function AdminFragranceForm({
  mode,
  options,
  record,
  today,
  prefill = null,
}: {
  mode: "create" | "edit";
  options: AdminCatalogOptions;
  record: AdminFragranceRecord | null;
  today: string;
  prefill?: AdminSubmissionPrefill | null;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() =>
    initialState(record, today, prefill, options)
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<{
    message: string;
    issues: AdminApiIssue[];
    signInRequired: boolean;
  } | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [error]);

  const longevityOptions = useMemo(
    () =>
      withCurrentOption(
        LONGEVITY_PRESETS,
        form.longevity,
        form.longevityLevel
      ),
    [form.longevity, form.longevityLevel]
  );
  const sillageOptions = useMemo(
    () =>
      withCurrentOption(SILLAGE_PRESETS, form.sillage, form.sillageLevel),
    [form.sillage, form.sillageLevel]
  );

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice(null);
  };

  const issueFor = (path: string): string | undefined => {
    const match = error?.issues.find(
      (issue) =>
        issue.path === path ||
        issue.path.startsWith(`${path}.`) ||
        issue.path.startsWith(`${path}[`)
    );
    return match?.message;
  };

  const toggleOccasion = (occasion: Occasion) => {
    setForm((current) => {
      const selected = current.occasions.includes(occasion);
      return {
        ...current,
        occasions: selected
          ? current.occasions.filter((item) => item !== occasion)
          : [...current.occasions, occasion],
      };
    });
  };

  const toggleFamily = (family: NoteFamily) => {
    setForm((current) => {
      const existing = current.families.find((row) => row.family === family);
      return {
        ...current,
        families: existing
          ? current.families.filter((row) => row.family !== family)
          : [...current.families, { family, weight: 3 }],
      };
    });
  };

  const setFamilyWeight = (family: NoteFamily, weight: number) => {
    setForm((current) => ({
      ...current,
      families: current.families.map((row) =>
        row.family === family ? { ...row, weight } : row
      ),
    }));
  };

  const addNoteRow = () => {
    setForm((current) => {
      if (current.notes.length >= 40) return current;
      const used = new Set(current.notes.map((row) => row.noteSlug));
      const nextNote = options.notes.find((note) => !used.has(note.slug));
      if (!nextNote) return current;
      return {
        ...current,
        notes: [
          ...current.notes,
          {
            noteSlug: nextNote.slug,
            layer: "top",
            strength: 3,
            dominant: false,
          },
        ],
      };
    });
    setNotice(null);
  };

  const updateNoteRow = (
    index: number,
    patch: Partial<NoteRowState>
  ) => {
    setForm((current) => ({
      ...current,
      notes: current.notes.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row
      ),
    }));
    setNotice(null);
  };

  const removeNoteRow = (index: number) => {
    setForm((current) => ({
      ...current,
      notes: current.notes.filter((_, rowIndex) => rowIndex !== index),
    }));
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const trimmedPrice = form.pricePhp.trim();
    const priceNumber = Number(trimmedPrice);
    const localIssues: AdminApiIssue[] = [];

    if (!/^\d+$/.test(trimmedPrice) || !Number.isSafeInteger(priceNumber) || priceNumber < 1) {
      localIssues.push({
        path: "pricePhp",
        message: "Enter the price as a whole peso amount of at least 1.",
      });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.priceUpdatedAt)) {
      localIssues.push({
        path: "priceUpdatedAt",
        message: "Choose the date the price was checked.",
      });
    }
    if (form.brandMode === "existing" && !form.brandSlug) {
      localIssues.push({
        path: "brandSlug",
        message: "Choose an existing brand or add a new one.",
      });
    }
    if (form.brandMode === "new" && form.newBrandName.trim().length === 0) {
      localIssues.push({
        path: "newBrandName",
        message: "Enter a name for the new brand.",
      });
    }

    if (localIssues.length > 0) {
      setNotice(null);
      setError({
        message: localIssues[0].message,
        issues: localIssues,
        signInRequired: false,
      });
      return;
    }

    const payload: AdminFragranceInput = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      brandSlug: form.brandMode === "existing" ? form.brandSlug || null : null,
      newBrandName:
        form.brandMode === "new" ? form.newBrandName.trim() || null : null,
      concentration: form.concentration.trim(),
      audience: form.audience,
      pricePhp: priceNumber,
      priceUpdatedAt: form.priceUpdatedAt,
      status: form.status,
      seasonCode: form.seasonCode,
      longevity: form.longevity.trim(),
      longevityLevel: form.longevityLevel,
      sillage: form.sillage.trim(),
      sillageLevel: form.sillageLevel,
      description: form.description.trim(),
      occasions: form.occasions,
      families: form.families.map((row) => ({
        family: row.family,
        weight: row.weight,
      })),
      notes: form.notes.map((row) => ({
        noteSlug: row.noteSlug,
        layer: row.layer,
        strength: row.strength,
        dominant: row.dominant,
      })),
    };

    setBusy(true);
    setNotice(null);
    setError(null);
    const result = await sendAdminJson<{
      ok: true;
      fragrance: { id: number; slug: string };
    }>(
      mode === "create" && !record
        ? "/api/admin/fragrances"
        : `/api/admin/fragrances/${record?.id}`,
      mode === "create" && !record ? "POST" : "PATCH",
      payload
    );
    setBusy(false);

    if (!result.ok) {
      const signInRequired =
        result.error.status === 401 ||
        (result.error.status === 403 && result.error.code === "forbidden");
      setError({
        message: result.error.message,
        issues: result.error.issues,
        signInRequired,
      });
      return;
    }

    if (mode === "create" && !record) {
      router.push(`/admin/fragrances/${result.data.fragrance.id}?saved=created`);
      return;
    }

    setNotice("Changes saved. The catalog cache was refreshed.");
    router.refresh();
  };

  const nextPath =
    mode === "edit" && record
      ? `/admin/fragrances/${record.id}`
      : prefill
        ? `/admin/fragrances/new?submission=${prefill.id}`
        : "/admin/fragrances/new";
  const signInHref = `/account?next=${encodeURIComponent(nextPath)}`;
  const existingBrandError =
    form.brandMode === "existing"
      ? issueFor("brandSlug")
      : issueFor("newBrandName") ?? issueFor("brandSlug");

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-champagne/25 bg-champagne/[0.06] px-4 py-3 text-[11px] leading-relaxed text-bone/75"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <div
          ref={errorRef}
          role="alert"
          className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-[11px] leading-relaxed text-red-200"
        >
          <p>{error.message}</p>
          {error.issues.length > 1 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4">
              {error.issues.slice(1).map((issue, index) => (
                <li key={`${issue.path}-${index}`}>
                  {issue.path ? `${issue.path}: ` : ""}
                  {issue.message}
                </li>
              ))}
            </ul>
          ) : null}
          {error.signInRequired ? (
            <Link
              href={signInHref}
              className="mt-2 inline-flex text-[10px] uppercase tracking-[0.18em] text-champagne underline underline-offset-4"
            >
              Sign in as admin
            </Link>
          ) : null}
        </div>
      ) : null}

      <section className={adminPanelClass}>
        <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Identity
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="fragrance-slug" className={adminLabelClass}>
              Slug
            </label>
            <input
              id="fragrance-slug"
              type="text"
              value={form.slug}
              onChange={(event) => update("slug", event.target.value)}
              maxLength={120}
              placeholder="brand-fragrance-name"
              aria-invalid={Boolean(issueFor("slug"))}
              className={`mt-2 ${adminInputClass}`}
            />
            <p className={adminHintClass}>
              Lowercase letters, numbers, and single hyphens. Used in the URL.
            </p>
            <FieldIssue message={issueFor("slug")} />
          </div>
          <div>
            <label htmlFor="fragrance-name" className={adminLabelClass}>
              Name
            </label>
            <input
              id="fragrance-name"
              type="text"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              maxLength={120}
              placeholder="Fragrance name"
              aria-invalid={Boolean(issueFor("name"))}
              className={`mt-2 ${adminInputClass}`}
            />
            <FieldIssue message={issueFor("name")} />
          </div>
        </div>

        <div className="mt-5">
          <p className={adminLabelClass}>Brand</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Brand source">
            <button
              type="button"
              aria-pressed={form.brandMode === "existing"}
              onClick={() => update("brandMode", "existing")}
              className={
                form.brandMode === "existing"
                  ? adminPrimaryButtonClass.replace("h-10", "h-9")
                  : adminSecondaryButtonClass.replace("h-10", "h-9")
              }
            >
              Existing brand
            </button>
            <button
              type="button"
              aria-pressed={form.brandMode === "new"}
              onClick={() => update("brandMode", "new")}
              className={
                form.brandMode === "new"
                  ? adminPrimaryButtonClass.replace("h-10", "h-9")
                  : adminSecondaryButtonClass.replace("h-10", "h-9")
              }
            >
              New brand
            </button>
          </div>

          {form.brandMode === "existing" ? (
            <div className="mt-3">
              <label htmlFor="fragrance-brand" className={adminLabelClass}>
                Choose an existing brand
              </label>
              <select
                id="fragrance-brand"
                value={form.brandSlug}
                onChange={(event) => update("brandSlug", event.target.value)}
                aria-invalid={Boolean(existingBrandError)}
                className={`mt-2 ${adminInputClass}`}
              >
                <option value="">Select a brand…</option>
                {options.brands.map((brand) => (
                  <option key={brand.slug} value={brand.slug}>
                    {brand.name} ({brand.slug})
                  </option>
                ))}
              </select>
              <FieldIssue message={existingBrandError} />
            </div>
          ) : (
            <div className="mt-3">
              <label htmlFor="fragrance-new-brand" className={adminLabelClass}>
                New brand name
              </label>
              <input
                id="fragrance-new-brand"
                type="text"
                value={form.newBrandName}
                onChange={(event) => update("newBrandName", event.target.value)}
                maxLength={80}
                placeholder="Brand display name"
                aria-invalid={Boolean(existingBrandError)}
                className={`mt-2 ${adminInputClass}`}
              />
              <p className={adminHintClass}>
                Creates the brand in the same transaction. A name or slug that
                already exists is rejected — choose it from the existing list.
              </p>
              <FieldIssue message={existingBrandError} />
            </div>
          )}
        </div>
      </section>

      <section className={adminPanelClass}>
        <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Details &amp; price
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="fragrance-concentration" className={adminLabelClass}>
              Concentration
            </label>
            <input
              id="fragrance-concentration"
              type="text"
              value={form.concentration}
              onChange={(event) => update("concentration", event.target.value)}
              maxLength={80}
              placeholder="Eau de Parfum"
              className={`mt-2 ${adminInputClass}`}
            />
            <FieldIssue message={issueFor("concentration")} />
          </div>
          <div>
            <label htmlFor="fragrance-audience" className={adminLabelClass}>
              Audience
            </label>
            <select
              id="fragrance-audience"
              value={form.audience}
              onChange={(event) =>
                update("audience", event.target.value as Audience)
              }
              className={`mt-2 ${adminInputClass}`}
            >
              {AUDIENCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="fragrance-price" className={adminLabelClass}>
              Price (PHP)
            </label>
            <input
              id="fragrance-price"
              type="text"
              inputMode="numeric"
              value={form.pricePhp}
              onChange={(event) => update("pricePhp", event.target.value)}
              placeholder="e.g. 4500"
              aria-invalid={Boolean(issueFor("pricePhp"))}
              className={`mt-2 ${adminInputClass}`}
            />
            <p className={adminHintClass}>
              Whole pesos. Displayed as an indicative estimate.
            </p>
            <FieldIssue message={issueFor("pricePhp")} />
          </div>
          <div>
            <label htmlFor="fragrance-price-date" className={adminLabelClass}>
              Price checked on
            </label>
            <input
              id="fragrance-price-date"
              type="date"
              value={form.priceUpdatedAt}
              onChange={(event) =>
                update("priceUpdatedAt", event.target.value)
              }
              aria-invalid={Boolean(issueFor("priceUpdatedAt"))}
              className={`mt-2 ${adminInputClass}`}
            />
            <FieldIssue message={issueFor("priceUpdatedAt")} />
          </div>
          <div>
            <label htmlFor="fragrance-status" className={adminLabelClass}>
              Status
            </label>
            <select
              id="fragrance-status"
              value={form.status}
              onChange={(event) =>
                update("status", event.target.value as Status)
              }
              className={`mt-2 ${adminInputClass}`}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className={adminHintClass}>
              Only published fragrances appear in the public catalog and
              matching.
            </p>
          </div>
          <div>
            <label htmlFor="fragrance-season" className={adminLabelClass}>
              Season
            </label>
            <select
              id="fragrance-season"
              value={form.seasonCode}
              onChange={(event) =>
                update("seasonCode", event.target.value as SeasonCode)
              }
              className={`mt-2 ${adminInputClass}`}
            >
              {(
                Object.keys(SEASON_LABEL_BY_CODE) as SeasonCode[]
              ).map((code) => (
                <option key={code} value={code}>
                  {SEASON_LABEL_BY_CODE[code]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className={adminPanelClass}>
        <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Performance
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="fragrance-longevity" className={adminLabelClass}>
              Longevity
            </label>
            <select
              id="fragrance-longevity"
              value={presetKey({
                label: form.longevity,
                level: form.longevityLevel,
              })}
              onChange={(event) => {
                const chosen = longevityOptions.find(
                  (option) => presetKey(option) === event.target.value
                );
                if (!chosen) return;
                setForm((current) => ({
                  ...current,
                  longevity: chosen.label,
                  longevityLevel: chosen.level,
                }));
                setNotice(null);
              }}
              className={`mt-2 ${adminInputClass}`}
            >
              {longevityOptions.map((option) => (
                <option key={presetKey(option)} value={presetKey(option)}>
                  {option.label} · level {option.level}
                </option>
              ))}
            </select>
            <p className={adminHintClass}>
              Presets set both the display label and the 1–5 level used by
              matching.
            </p>
            <FieldIssue
              message={
                issueFor("longevity") ?? issueFor("longevityLevel")
              }
            />
          </div>
          <div>
            <label htmlFor="fragrance-sillage" className={adminLabelClass}>
              Sillage
            </label>
            <select
              id="fragrance-sillage"
              value={presetKey({
                label: form.sillage,
                level: form.sillageLevel,
              })}
              onChange={(event) => {
                const chosen = sillageOptions.find(
                  (option) => presetKey(option) === event.target.value
                );
                if (!chosen) return;
                setForm((current) => ({
                  ...current,
                  sillage: chosen.label,
                  sillageLevel: chosen.level,
                }));
                setNotice(null);
              }}
              className={`mt-2 ${adminInputClass}`}
            >
              {sillageOptions.map((option) => (
                <option key={presetKey(option)} value={presetKey(option)}>
                  {option.label} · level {option.level}
                </option>
              ))}
            </select>
            <FieldIssue
              message={issueFor("sillage") ?? issueFor("sillageLevel")}
            />
          </div>
        </div>
      </section>

      <section className={adminPanelClass}>
        <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Description &amp; occasions
        </h2>
        <div className="mt-4">
          <label htmlFor="fragrance-description" className={adminLabelClass}>
            Original description
          </label>
          <textarea
            id="fragrance-description"
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            maxLength={2000}
            rows={4}
            placeholder="Write an original summary of how this fragrance smells and wears. At least 20 characters."
            aria-invalid={Boolean(issueFor("description"))}
            className={`mt-2 ${adminTextareaClass}`}
          />
          <p className={adminHintClass}>
            Write this yourself. Do not copy descriptions from Fragrantica,
            Parfumo, or retailers.
          </p>
          <FieldIssue message={issueFor("description")} />
        </div>

        <fieldset className="mt-5">
          <legend className={adminLabelClass}>Occasions</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {options.occasions.map((occasion) => {
              const active = form.occasions.includes(occasion);
              return (
                <label
                  key={occasion}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-[11px] transition ${
                    active
                      ? "border-champagne/60 bg-champagne/10 text-bone"
                      : "border-white/12 text-bone/65 hover:border-bone/35"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleOccasion(occasion)}
                    className="h-3.5 w-3.5 accent-champagne"
                  />
                  {occasion}
                </label>
              );
            })}
          </div>
          <FieldIssue message={issueFor("occasions")} />
        </fieldset>
      </section>

      <section className={adminPanelClass}>
        <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Family profile
        </h2>
        <p className="mt-2 text-[11px] leading-relaxed text-bone/45">
          Pick one to five families and a weight from 1 to 5. These describe
          the fragrance itself, not its individual notes.
        </p>
        <div className="mt-4 grid gap-2">
          {options.families.map((family) => {
            const selected = form.families.find(
              (row) => row.family === family
            );
            return (
              <div
                key={family}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5"
              >
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-[12px] text-bone/80">
                  <input
                    type="checkbox"
                    checked={Boolean(selected)}
                    onChange={() => toggleFamily(family)}
                    className="h-4 w-4 accent-champagne"
                  />
                  {family}
                </label>
                {selected ? (
                  <label className="flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-bone/50">
                    Weight
                    <select
                      aria-label={`${family} weight`}
                      value={selected.weight}
                      onChange={(event) =>
                        setFamilyWeight(family, Number(event.target.value))
                      }
                      className="h-9 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[12px] text-bone focus:border-champagne/50 focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((weight) => (
                        <option key={weight} value={weight}>
                          {weight}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            );
          })}
        </div>
        <FieldIssue message={issueFor("families")} />
      </section>

      <section className={adminPanelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
              Note pyramid
            </h2>
            <p className="mt-2 text-[11px] leading-relaxed text-bone/45">
              Pick 3 to 40 unique catalog notes. Include at least one top,
              heart, and base note, and mark at least one note as dominant.
            </p>
          </div>
          <button
            type="button"
            onClick={addNoteRow}
            disabled={
              form.notes.length >= 40 ||
              form.notes.length >= options.notes.length
            }
            className={adminSecondaryButtonClass}
          >
            Add note
          </button>
        </div>

        {options.notes.length === 0 ? (
          <p className="mt-4 text-sm leading-relaxed text-bone/55">
            No catalog notes are available. Seed the catalog before adding
            fragrances.
          </p>
        ) : form.notes.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-[11px] text-bone/45">
            No notes yet. Add at least three notes across top, heart, and base.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {form.notes.map((row, index) => {
              const usedElsewhere = new Set(
                form.notes
                  .filter((_, rowIndex) => rowIndex !== index)
                  .map((other) => other.noteSlug)
              );
              return (
                <div
                  key={index}
                  className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 md:grid-cols-[1.5fr_0.8fr_0.8fr_auto_auto] md:items-center"
                >
                  <div>
                    <label
                      htmlFor={`note-${index}-slug`}
                      className="block text-[9px] uppercase tracking-[0.18em] text-bone/45"
                    >
                      Note {index + 1}
                    </label>
                    <select
                      id={`note-${index}-slug`}
                      value={row.noteSlug}
                      onChange={(event) =>
                        updateNoteRow(index, { noteSlug: event.target.value })
                      }
                      className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[12px] text-bone focus:border-champagne/50 focus:outline-none"
                    >
                      {options.notes
                        .filter(
                          (note) =>
                            note.slug === row.noteSlug ||
                            !usedElsewhere.has(note.slug)
                        )
                        .map((note) => (
                          <option key={note.slug} value={note.slug}>
                            {note.name} ({note.slug})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`note-${index}-layer`}
                      className="block text-[9px] uppercase tracking-[0.18em] text-bone/45"
                    >
                      Layer
                    </label>
                    <select
                      id={`note-${index}-layer`}
                      value={row.layer}
                      onChange={(event) =>
                        updateNoteRow(index, {
                          layer: event.target.value as NoteLayer,
                        })
                      }
                      className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[12px] text-bone focus:border-champagne/50 focus:outline-none"
                    >
                      {LAYER_OPTIONS.map((layer) => (
                        <option key={layer.value} value={layer.value}>
                          {layer.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`note-${index}-strength`}
                      className="block text-[9px] uppercase tracking-[0.18em] text-bone/45"
                    >
                      Strength
                    </label>
                    <select
                      id={`note-${index}-strength`}
                      value={row.strength}
                      onChange={(event) =>
                        updateNoteRow(index, {
                          strength: Number(event.target.value),
                        })
                      }
                      className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[12px] text-bone focus:border-champagne/50 focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((strength) => (
                        <option key={strength} value={strength}>
                          {strength}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-bone/55 md:mt-4">
                    <input
                      type="checkbox"
                      checked={row.dominant}
                      onChange={(event) =>
                        updateNoteRow(index, {
                          dominant: event.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-champagne"
                    />
                    Dominant
                  </label>
                  <button
                    type="button"
                    onClick={() => removeNoteRow(index)}
                    className="justify-self-start text-[10px] uppercase tracking-[0.16em] text-red-200/75 transition hover:text-red-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne md:mt-4"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <FieldIssue message={issueFor("notes")} />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className={adminPrimaryButtonClass}
        >
          {busy
            ? "Saving…"
            : mode === "create" && !record
              ? "Create fragrance"
              : "Save changes"}
        </button>
        <Link href="/admin/fragrances" className={adminTextButtonClass}>
          Back to catalog
        </Link>
      </div>
    </form>
  );
}
