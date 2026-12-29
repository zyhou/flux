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
  read: boolean;
  tags: string[];
};

export type Page = { items: Article[]; nextCursor?: string };

export type Filter = { siteId?: number; tag?: string; q?: string; unread?: boolean };

async function call<T = void>(path: string, method = "GET", body?: BodyInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    body,
    headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `HTTP ${res.status}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  sites: () => call<Site[]>("/sites"),
  stats: () => call<{ reads: string[] }>("/stats"),
  articles: (filter: Filter, cursor: string) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filter, cursor })) {
      if (value) params.set(key, String(value));
    }
    return call<Page>(`/articles?${params}`);
  },
  addSite: (url: string, tags: string[]) => call("/sites", "POST", JSON.stringify({ url, tags })),
  setTags: (id: number, tags: string[]) => call(`/sites/${id}/tags`, "PUT", JSON.stringify({ tags })),
  remove: (id: number) => call(`/sites/${id}`, "DELETE"),
  restore: (id: number) => call(`/sites/${id}/restore`, "POST"),
  refresh: (id: number) => call(`/sites/${id}/refresh`, "POST"),
  setRead: (id: number, read: boolean, opened = false) =>
    call(`/articles/${id}`, "PATCH", JSON.stringify({ read, opened })),
  // `before` is when the screen was loaded: articles fetched since stay unread.
  markAllRead: (filter: Filter, before: number) =>
    call("/articles/mark-read", "POST", JSON.stringify({ ...filter, before })),
  importOpml: (file: File) => call<{ count: number }>("/opml", "POST", file),
};
