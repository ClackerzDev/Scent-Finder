import { listCatalog } from "@/lib/dal/catalog";
import { FinderClient } from "./finder-client";

export default async function FinderPage() {
  const catalog = await listCatalog();
  const noteCount = new Set(catalog.flatMap((scent) => scent.allNotes)).size;

  return <FinderClient catalog={catalog} noteCount={noteCount} />;
}
