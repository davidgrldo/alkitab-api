export interface Translation {
  id: string;
  name: string;
  language: string;
  edition?: string;
  source_url?: string;
  license?: string;
  review_status?: string;
  review_counts?: Record<string, number>;
  generated_at?: string;
  source_commit?: string;
  origin?: "local" | "proxy";
  capabilities?: string[];
}

export interface Book { id: string; name: string; abbr: string; testament: "OT" | "NT"; chapters: number }
export interface BookCoverage { book: string; chapters: number[]; verses: number }
export interface Coverage {
  version: string;
  known: boolean;
  origin: "local" | "proxy";
  books?: BookCoverage[];
  chapter_count: number;
  verse_count: number;
}
export interface Verse {
  verse: number; content: string; type: "content" | "title" | "note"; order: number;
  to?: number; holds?: Ref[]; alias_of?: Ref;
}
export interface Ref { book: string; chapter: number; verse: number }
export interface Chapter {
  version: string;
  book: string;
  chapter: number;
  verses: Verse[];
  prev?: Ref;
  next?: Ref;
  also?: Record<string, Chapter>;
}
export interface VerseHit { version: string; book: string; chapter: number; verse: Verse; snippet?: string; score?: number }
export interface SearchResponse { hits: VerseHit[]; total: number; offset: number }
export interface PlanInfo { id: string; name: string; days: number; scope: string; chapters: number }
export interface Reading { book: string; chapter: number }
export interface PlanDay { plan: string; day: number; days: number; readings: Reading[]; date?: string; start_date?: string }
export interface MultiChapterPassage {
  version: string;
  book: string;
  chapters: Array<{ chapter: number; verses: Verse[] }>;
  prev?: Ref;
  next?: Ref;
}

export interface SearchOptions {
  q: string;
  version?: string;
  mode?: "phrase" | "all" | "any";
  normalize?: boolean;
  whole?: boolean;
  book?: string;
  testament?: "OT" | "NT";
  limit?: number;
  offset?: number;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = "ApiError"; this.status = status }
}

export class AlkitabClient {
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;
  constructor(baseUrl: string, fetcher: typeof fetch = fetch) { this.baseUrl = baseUrl; this.fetcher = fetcher }

  private async get<T>(path: string, query: object = {}): Promise<T> {
    const url = new URL(path, this.baseUrl.endsWith("/") ? this.baseUrl : `${this.baseUrl}/`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
    }
    const response = await this.fetcher(url);
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { error?: string };
      throw new ApiError(response.status, payload.error ?? response.statusText);
    }
    return await response.json() as T;
  }

  translations(): Promise<{ translations: Translation[] }> { return this.get("v1/translations") }
  coverage(version: string): Promise<Coverage> { return this.get(`v1/${encodeURIComponent(version)}/coverage`) }
  books(version: string, locale?: "en" | "id"): Promise<{ books: Book[] }> {
    return this.get(`v1/${encodeURIComponent(version)}/books`, { locale });
  }
  chapter(version: string, book: string, chapter: number, also: string[] = []): Promise<Chapter> {
    return this.get(`v1/${encodeURIComponent(version)}/${encodeURIComponent(book)}/${chapter}`, { also: also.length ? also.join(",") : undefined });
  }
  verses(version: string, book: string, chapter: number, verse: string, also: string[] = []): Promise<Chapter> {
    return this.get(`v1/${encodeURIComponent(version)}/${encodeURIComponent(book)}/${chapter}/${encodeURIComponent(verse)}`, { also: also.length ? also.join(",") : undefined });
  }
  passage(version: string, q: string): Promise<Chapter | MultiChapterPassage> { return this.get("v1/passage", { version, q }) }
  search(options: SearchOptions): Promise<SearchResponse> { return this.get("v1/search", options) }
  daily(options: { version?: string; date?: string; tz?: string; book?: string; testament?: "OT" | "NT" } = {}): Promise<VerseHit> {
    return this.get("v1/daily", options);
  }
  random(options: { version?: string; seed?: number; book?: string; testament?: "OT" | "NT" } = {}): Promise<VerseHit> {
    return this.get("v1/random", options);
  }
  plans(): Promise<{ plans: PlanInfo[] }> { return this.get("v1/plans") }
  planDay(id: string, day: number): Promise<PlanDay> { return this.get(`v1/plans/${encodeURIComponent(id)}/days/${day}`) }
  planDate(id: string, date: string, start: string): Promise<PlanDay> {
    return this.get(`v1/plans/${encodeURIComponent(id)}/dates/${encodeURIComponent(date)}`, { start });
  }
  async metrics(): Promise<string> {
    const url = new URL("metrics", this.baseUrl.endsWith("/") ? this.baseUrl : `${this.baseUrl}/`);
    const response = await this.fetcher(url);
    if (!response.ok) throw new ApiError(response.status, response.statusText);
    return response.text();
  }
}
