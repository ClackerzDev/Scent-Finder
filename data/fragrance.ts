// 1. Strict union types prevent typos like "Daliy" or "Oudd"
export type Occasion = "Daily" | "Office" | "Night Out" | "Formal";

export type NoteFamily =
  | "Fresh"
  | "Warm/Sweet"
  | "Floral"
  | "Woody/Musky"
  | "Oud";

// 2. Blueprint (Interface) for every fragrance object
export interface Fragrance {
  id: number;
  name: string;
  brand: string;
  occasion: Occasion;
  notes: NoteFamily[];
  allNotes: string[];
}

// 3. Exported filter arrays for your UI buttons
export const OCCASIONS: ("All" | Occasion)[] = [
  "All",
  "Daily",
  "Office",
  "Night Out",
  "Formal",
];

export const NOTE_FAMILIES: NoteFamily[] = [
  "Fresh",
  "Warm/Sweet",
  "Floral",
  "Woody/Musky",
  "Oud",
];

// 4. Typed dataset
export const FRAGRANCES: Fragrance[] = [
  {
    id: 1,
    name: "Blue Talisman",
    brand: "Ex Nihilo",
    occasion: "Daily",
    notes: ["Fresh", "Woody/Musky"],
    allNotes: ["Pear", "Bergamot", "Ginger", "Ambrofix", "Musk"],
  },
  {
    id: 2,
    name: "Side Effect",
    brand: "Initio",
    occasion: "Night Out",
    notes: ["Warm/Sweet", "Woody/Musky"],
    allNotes: ["Rum", "Vanilla", "Tobacco", "Cinnamon"],
  },
  {
    id: 3,
    name: "Oud Wood",
    brand: "Tom Ford",
    occasion: "Formal",
    notes: ["Woody/Musky", "Oud"],
    allNotes: ["Oud", "Sandalwood", "Cardamom", "Vetiver", "Vanilla"],
  },
  {
    id: 4,
    name: "Y Eau de Parfum",
    brand: "YSL",
    occasion: "Daily",
    notes: ["Fresh", "Warm/Sweet"],
    allNotes: ["Apple", "Ginger", "Sage", "Amberwood", "Tonka Bean"],
  },
  {
    id: 5,
    name: "L'Homme",
    brand: "Prada",
    occasion: "Office",
    notes: ["Floral", "Woody/Musky"],
    allNotes: ["Iris", "Neroli", "Amber", "Cedar"],
  },
];