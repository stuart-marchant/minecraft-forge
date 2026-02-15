/**
 * Modrinth API v2 client.
 *
 * Docs: https://docs.modrinth.com/
 * Base URL: https://api.modrinth.com/v2
 * Rate limit: 300 requests/minute (respect X-Ratelimit-Remaining header)
 */

export interface ModrinthSearchResult {
  slug: string;
  title: string;
  description: string;
  categories: string[];
  client_side: string;
  server_side: string;
  project_type: string;
  downloads: number;
  icon_url: string;
  versions: string[];
}

export interface ModrinthProject {
  slug: string;
  title: string;
  description: string;
  body: string;
  categories: string[];
  client_side: string;
  server_side: string;
  downloads: number;
  versions: string[];
  game_versions: string[];
  loaders: string[];
  license: { id: string; name: string };
}

export interface ModrinthVersion {
  id: string;
  project_id: string;
  version_number: string;
  name: string;
  game_versions: string[];
  loaders: string[];
  dependencies: Array<{
    version_id: string | null;
    project_id: string;
    dependency_type: "required" | "optional" | "incompatible" | "embedded";
  }>;
  files: Array<{ url: string; filename: string; size: number }>;
  date_published: string;
}

export class ModrinthClient {
  private baseUrl: string;
  private userAgent = "minecraft-forge/0.1.0 (MCP server for Claude Code)";

  constructor(baseUrl: string = "https://api.modrinth.com/v2") {
    this.baseUrl = baseUrl;
  }

  private async fetch<T>(path: string, params?: Record<string, string>): Promise<T> {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }
    console.error(`[modrinth] GET ${url}`);
    const res = await globalThis.fetch(url.toString(), {
      headers: { "User-Agent": this.userAgent },
    });
    if (!res.ok) {
      throw new Error(`Modrinth API error: ${res.status} ${res.statusText}`);
    }
    return res.json() as Promise<T>;
  }

  async search(
    query: string,
    options?: {
      facets?: string[][];
      limit?: number;
      offset?: number;
    }
  ): Promise<{ hits: ModrinthSearchResult[]; total_hits: number }> {
    const params: Record<string, string> = { query };
    if (options?.limit) params.limit = String(options.limit);
    if (options?.offset) params.offset = String(options.offset);
    if (options?.facets) params.facets = JSON.stringify(options.facets);
    return this.fetch("/search", params);
  }

  async getProject(slugOrId: string): Promise<ModrinthProject> {
    return this.fetch(`/project/${encodeURIComponent(slugOrId)}`);
  }

  async getVersions(
    slugOrId: string,
    options?: { gameVersions?: string[]; loaders?: string[] }
  ): Promise<ModrinthVersion[]> {
    const params: Record<string, string> = {};
    if (options?.gameVersions) params.game_versions = JSON.stringify(options.gameVersions);
    if (options?.loaders) params.loaders = JSON.stringify(options.loaders);
    return this.fetch(`/project/${encodeURIComponent(slugOrId)}/version`, params);
  }

  async getCategories(): Promise<Array<{ name: string; project_type: string }>> {
    return this.fetch("/tag/category");
  }
}
