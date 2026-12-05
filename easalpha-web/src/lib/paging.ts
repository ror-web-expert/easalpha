import { api, type RequestOptions } from "@/lib/api";
import type { Page } from "@/lib/types";

/** The API's largest page (Paginator::MAX). */
export const PAGE_MAX = 200;
/** Pages an export walks through before it stops and says it stopped (10,000 rows at 200 a page). */
export const EXPORT_MAX_PAGES = 50;

export interface AllPages<T> { rows: T[]; truncated: boolean; first: Page<T> | undefined }

/** Every row of a cursor-paged list, page after page, for an export: the screen shows the first page and Load more,
 *  but a PDF that printed only those rows beside totals for all of them did not add up. Stops after `maxPages`
 *  pages with truncated set, so the export can say it is not the whole list. */
export async function collectPages<T>(fetchPage: (cursor: string | undefined) => Promise<Page<T>>, maxPages = EXPORT_MAX_PAGES): Promise<AllPages<T>> {
  const rows: T[] = [];
  let cursor: string | undefined;
  let first: Page<T> | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await fetchPage(cursor);
    first ??= page;
    rows.push(...page.data);
    if (!page.next_cursor) return { rows, truncated: false, first };
    cursor = page.next_cursor;
  }
  return { rows, truncated: true, first };
}

/** collectPages over an API list with the same filters the screen uses. */
export function fetchAllPages<T, P extends Page<T> = Page<T>>(path: string, query: RequestOptions["query"] = {}, auth?: RequestOptions["auth"]): Promise<AllPages<T> & { first: P | undefined }> {
  return collectPages<T>((cursor) => api<P>(path, { query: { ...query, limit: PAGE_MAX, cursor }, auth })) as Promise<AllPages<T> & { first: P | undefined }>;
}

/** The note an export prints when it stopped short of the whole list. */
export function truncatedNote(count: number): string {
  return `Only the first ${count.toLocaleString("en-PK")} rows are printed; narrow the dates or filters to print the rest.`;
}
