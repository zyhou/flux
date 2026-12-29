export type Site = {
  id: number;
  feedUrl: string;
  title: string;
  tags: string[];
  unread: number;
  lastError: string;
  lastFetchedAt: string | null;
  lastItemAt: string | null;
  inactive: boolean;
  pending: boolean;
  hasIcon: boolean;
};

export type Article = {
  id: number;
  siteId: number;
  siteTitle: string;
  url: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  /** Orders the lists: the arrival of a new article, else its publication date. */
  listedAt: string;
  read: boolean;
  tags: string[];
};

export type Page = { items: Article[]; nextCursor?: string };

export type Filter = { siteId?: number; tag?: string; q?: string; unread?: boolean };

type Options = { method?: string; body?: BodyInit; signal?: AbortSignal };

async function call<T = void>(path: string, { method = "GET", body, signal }: Options = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    body,
    signal: signal ?? null,
    headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined,
  });
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    const message = typeof data === "object" && data && "error" in data ? data.error : null;
    throw new Error(typeof message === "string" ? message : `HTTP ${res.status}`);
  }
  // The one place where the server's answer is trusted to have the expected shape.
  // oxlint-disable-next-line typescript/consistent-type-assertions
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  sites: (signal?: AbortSignal) => call<Site[]>("/sites", { signal }),
  stats: (signal?: AbortSignal) => call<{ reads: string[] }>("/stats", { signal }),
  articles: (filter: Filter, cursor: string, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filter, cursor })) {
      if (value) params.set(key, String(value));
    }
    return call<Page>(`/articles?${params}`, { signal });
  },
  addSite: (url: string, tags: string[]) => call("/sites", { method: "POST", body: JSON.stringify({ url, tags }) }),
  setTags: (id: number, tags: string[]) => call(`/sites/${id}/tags`, { method: "PUT", body: JSON.stringify({ tags }) }),
  remove: (id: number) => call(`/sites/${id}`, { method: "DELETE" }),
  restore: (id: number) => call(`/sites/${id}/restore`, { method: "POST" }),
  refresh: (id: number) => call(`/sites/${id}/refresh`, { method: "POST" }),
  setRead: (id: number, read: boolean, opened = false) =>
    call(`/articles/${id}`, { method: "PATCH", body: JSON.stringify({ read, opened }) }),
  // `before` is when the screen was loaded: articles fetched since stay unread.
  markAllRead: (filter: Filter, before: number) =>
    call("/articles/mark-read", { method: "POST", body: JSON.stringify({ ...filter, before }) }),
  importOpml: (file: File) => call<{ count: number }>("/opml", { method: "POST", body: file }),
};
