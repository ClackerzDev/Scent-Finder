import { describe, expect, it } from "vitest";
import { seedCatalog } from "../../data/seed/catalog";
import {
  FEATURED_NOTES,
  addFeaturedSelection,
  canAddFeaturedSelection,
  collapseFeaturedNoteLabels,
  featuredSelectionState,
  hasNonFeaturedSelection,
  removeFeaturedSelection,
  resolveFeaturedNotes,
} from "./featured-notes";

const catalogNotes = seedCatalog.notes;

describe("featured quiz notes", () => {
  it("references only note slugs that exist in the curated seed", () => {
    const known = new Set(catalogNotes.map((note) => note.slug));

    for (const definition of FEATURED_NOTES) {
      expect(definition.noteSlugs.length).toBeGreaterThan(0);
      for (const slug of definition.noteSlugs) {
        expect(known.has(slug), `${definition.label} is missing ${slug}`).toBe(
          true
        );
      }
    }
  });

  it("resolves the five cards against the live note list", () => {
    const cards = resolveFeaturedNotes(catalogNotes);

    expect(cards.map((card) => card.label)).toEqual([
      "Vanilla",
      "Citrus",
      "Rose",
      "Sandalwood",
      "Oud",
    ]);
    expect(cards[1].memberSlugs).toEqual([
      "bergamot",
      "lemon",
      "grapefruit",
      "orange",
      "mandarin",
    ]);
  });

  it("hides cards whose members are not in the catalog", () => {
    const cards = resolveFeaturedNotes([
      { slug: "vanilla" },
      { slug: "bergamot" },
      { slug: "iris" },
    ]);

    expect(cards.map((card) => card.label)).toEqual(["Vanilla", "Citrus"]);
    expect(cards[1].memberSlugs).toEqual(["bergamot"]);
  });

  it("tracks none, partial, and complete group selections", () => {
    const [vanilla, citrus] = resolveFeaturedNotes(catalogNotes);

    expect(featuredSelectionState(vanilla, [])).toEqual({
      state: "none",
      selectedCount: 0,
      totalCount: 1,
    });
    expect(featuredSelectionState(citrus, ["bergamot"])).toEqual({
      state: "partial",
      selectedCount: 1,
      totalCount: 5,
    });
    expect(
      featuredSelectionState(citrus, [
        "bergamot",
        "lemon",
        "grapefruit",
        "orange",
        "mandarin",
      ])
    ).toEqual({ state: "complete", selectedCount: 5, totalCount: 5 });
  });

  it("adds every missing member and removes the whole group", () => {
    const citrus = resolveFeaturedNotes(catalogNotes)[1];

    const added = addFeaturedSelection(citrus, ["bergamot"]);
    expect(added).toEqual([
      "bergamot",
      "lemon",
      "grapefruit",
      "orange",
      "mandarin",
    ]);

    expect(removeFeaturedSelection(citrus, [...added, "vanilla"])).toEqual([
      "vanilla",
    ]);
  });

  it("does not add a group that would cross the selection limit", () => {
    const citrus = resolveFeaturedNotes(catalogNotes)[1];
    const selected = Array.from({ length: 9 }, (_, index) => `note-${index}`);

    expect(canAddFeaturedSelection(citrus, selected, 10)).toBe(false);
    expect(canAddFeaturedSelection(citrus, ["bergamot"], 10)).toBe(true);
  });

  it("detects notes outside the five cards", () => {
    const cards = resolveFeaturedNotes(catalogNotes);

    expect(hasNonFeaturedSelection(cards, ["rose", "vanilla"])).toBe(false);
    expect(hasNonFeaturedSelection(cards, ["rose", "iris"])).toBe(true);
  });

  it("collapses group members into one label and keeps other notes", () => {
    const labels = collapseFeaturedNoteLabels([
      { slug: "vanilla", name: "Vanilla" },
      { slug: "bergamot", name: "Bergamot" },
      { slug: "lemon", name: "Lemon" },
      { slug: "iris", name: "Iris" },
    ]);

    expect(labels).toEqual([
      { key: "featured:vanilla", label: "Vanilla" },
      { key: "featured:citrus", label: "Citrus" },
      { key: "note:iris", label: "Iris" },
    ]);
  });

  it("preserves plain notes when no featured member is selected", () => {
    expect(
      collapseFeaturedNoteLabels([
        { slug: "iris", name: "Iris" },
        { slug: "violet", name: "Violet" },
      ])
    ).toEqual([
      { key: "note:iris", label: "Iris" },
      { key: "note:violet", label: "Violet" },
    ]);
  });
});
