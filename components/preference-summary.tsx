import { formatPrice } from "@/lib/config";
import { collapseFeaturedNoteLabels } from "@/lib/recommendations/featured-notes";
import type {
  AudiencePreference,
  RecommendationOptionNote,
  RecommendationPreferences,
  SeasonPreference,
} from "@/lib/recommendations/types";

export const SEASON_LABEL: Record<SeasonPreference, string> = {
  any: "Any season",
  warm: "Warm weather",
  cool: "Cool weather",
};

export const AUDIENCES: { value: AudiencePreference; label: string }[] = [
  { value: "any", label: "No preference" },
  { value: "masculine", label: "Masculine" },
  { value: "feminine", label: "Feminine" },
  { value: "unisex", label: "Unisex" },
];

/**
 * Compact, read-only summary of the canonical preference brief. Shared by the
 * match flow and the account page so both describe a saved brief identically.
 */
export function SummaryPills({
  preferences,
  noteBySlug,
}: {
  preferences: RecommendationPreferences;
  noteBySlug: Map<string, RecommendationOptionNote>;
}) {
  const loved = collapseFeaturedNoteLabels(
    preferences.loveNotes.map((slug) => ({
      slug,
      name: noteBySlug.get(slug)?.name ?? slug,
    }))
  ).map((note) => note.label);

  const pills: {
    label: string;
    tone: "love" | "must" | "avoid" | "meta";
  }[] = [
    ...preferences.families.map((family) => ({
      label: family,
      tone: "love" as const,
    })),
    ...loved.map((label) => ({ label, tone: "love" as const })),
    ...preferences.requiredFamilies.map((family) => ({
      label: `Must: ${family}`,
      tone: "must" as const,
    })),
    ...preferences.requiredNotes.map((slug) => ({
      label: `Must: ${noteBySlug.get(slug)?.name ?? slug}`,
      tone: "must" as const,
    })),
    ...preferences.avoidFamilies.map((family) => ({
      label: `Avoid: ${family}`,
      tone: "avoid" as const,
    })),
  ];

  if (preferences.occasions.length > 0) {
    pills.push({ label: preferences.occasions.join(" · "), tone: "meta" });
  }
  pills.push({ label: SEASON_LABEL[preferences.season], tone: "meta" });
  pills.push({
    label:
      preferences.budgetPhp === undefined
        ? "No budget limit"
        : `Up to ${formatPrice(preferences.budgetPhp)}`,
    tone: "meta",
  });
  pills.push({
    label:
      AUDIENCES.find((option) => option.value === preferences.audience)
        ?.label ?? preferences.audience,
    tone: "meta",
  });
  if (preferences.avoidNotes.length > 0) {
    pills.push({
      label: `${preferences.avoidNotes.length} avoid note${
        preferences.avoidNotes.length === 1 ? "" : "s"
      }`,
      tone: "avoid",
    });
  }

  const toneClass = (tone: (typeof pills)[number]["tone"]) => {
    if (tone === "love") {
      return "border-champagne/30 bg-champagne/10 text-champagne";
    }
    if (tone === "must") {
      return "border-champagne bg-champagne text-ink";
    }
    if (tone === "avoid") {
      return "border-amber-300/35 bg-amber-300/[0.06] text-amber-100/80";
    }
    return "border-white/10 bg-white/[0.02] text-bone/60";
  };

  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((pill, index) => (
        <span
          key={`${pill.tone}-${index}`}
          className={`rounded-full border px-3 py-1 text-[10px] uppercase tracking-[0.12em] ${toneClass(
            pill.tone
          )}`}
        >
          {pill.label}
        </span>
      ))}
    </div>
  );
}
