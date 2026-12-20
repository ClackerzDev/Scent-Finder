/**
 * Query-string helpers for admin list pages. Pure and header-free so both the
 * server screens and tests can use them.
 */

export type AdminSearchParams = {
  [key: string]: string | string[] | undefined;
};

export function firstSearchParam(
  params: AdminSearchParams,
  key: string
): string {
  const value = params[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const first = value.find((item) => typeof item === "string");
    return first ?? "";
  }
  return "";
}

export function parseAdminPage(value: string): number {
  if (!/^[1-9]\d{0,5}$/.test(value.trim())) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

export function parseAdminListQuery(
  params: AdminSearchParams,
  options: { statuses?: readonly string[]; sources?: readonly string[] } = {}
): { q: string; status: string; source: string; page: number } {
  const q = firstSearchParam(params, "q").trim().slice(0, 120);
  const rawStatus = firstSearchParam(params, "status").trim();
  const rawSource = firstSearchParam(params, "source").trim();
  return {
    q,
    status:
      options.statuses && options.statuses.includes(rawStatus) ? rawStatus : "",
    source:
      options.sources && options.sources.includes(rawSource) ? rawSource : "",
    page: parseAdminPage(firstSearchParam(params, "page")),
  };
}

export function buildAdminPageHref(
  basePath: string,
  query: Record<string, string | number | undefined>,
  page: number
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  if (page > 1) search.set("page", String(page));
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
