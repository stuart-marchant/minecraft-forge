/**
 * Mod discovery tools — search and browse mods on Modrinth (and optionally CurseForge).
 *
 * Phase 3: Modrinth search, details, compatibility check, categories
 * Phase 5: CurseForge integration
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ModrinthClient } from "../apis/modrinth.js";

interface OutgameContext {
  workspaceRoot: string;
  packwizBin: string;
  modrinthApi: string;
  curseforgeApiKey?: string;
  javaHome?: string;
}

export function registerModDiscoveryTools(server: McpServer, ctx: OutgameContext): void {
  const modrinth = new ModrinthClient(ctx.modrinthApi);

  server.tool(
    "search_mods",
    "Search for Minecraft mods on Modrinth. Returns names, descriptions, download counts, and categories.",
    {
      query: z.string().describe("Search query (e.g., 'optimization', 'minimap', 'tech')"),
      mcVersion: z.string().optional().describe("Filter by MC version (e.g., '1.21.4')"),
      loader: z.enum(["fabric", "neoforge", "forge", "quilt"]).optional().describe("Filter by mod loader"),
      limit: z.number().min(1).max(20).default(10).describe("Max results to return"),
    },
    async ({ query, mcVersion, loader, limit }) => {
      try {
        const facets: string[][] = [];
        facets.push(['project_type:mod']);
        if (mcVersion) facets.push([`versions:${mcVersion}`]);
        if (loader) facets.push([`categories:${loader}`]);

        const results = await modrinth.search(query, { facets, limit });
        if (results.hits.length === 0) {
          return { content: [{ type: "text", text: `No mods found for "${query}"` }] };
        }

        const formatted = results.hits.map((hit, i) => ({
          rank: i + 1,
          slug: hit.slug,
          title: hit.title,
          description: hit.description,
          downloads: hit.downloads,
          categories: hit.categories,
          client_side: hit.client_side,
          server_side: hit.server_side,
        }));

        return {
          content: [{
            type: "text",
            text: `Found ${results.total_hits} mods (showing ${formatted.length}):\n\n${JSON.stringify(formatted, null, 2)}`
          }]
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Search failed: ${msg}` }] };
      }
    }
  );

  server.tool(
    "get_mod_details",
    "Get detailed information about a specific mod, including dependencies, supported versions, and loaders.",
    {
      slug: z.string().describe("Mod slug or project ID (e.g., 'sodium', 'create')"),
    },
    async ({ slug }) => {
      try {
        const project = await modrinth.getProject(slug);
        const result = {
          slug: project.slug,
          title: project.title,
          description: project.description,
          categories: project.categories,
          downloads: project.downloads,
          client_side: project.client_side,
          server_side: project.server_side,
          game_versions: project.game_versions,
          loaders: project.loaders,
          license: project.license,
          total_versions: project.versions.length,
        };
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to get mod details: ${msg}` }] };
      }
    }
  );

  server.tool(
    "check_compatibility",
    "Check if a mod is compatible with a specific Minecraft version and mod loader.",
    {
      slug: z.string().describe("Mod slug or project ID"),
      mcVersion: z.string().describe("Minecraft version (e.g., '1.21.4')"),
      loader: z.enum(["fabric", "neoforge", "forge", "quilt"]).describe("Mod loader"),
    },
    async ({ slug, mcVersion, loader }) => {
      try {
        const versions = await modrinth.getVersions(slug, {
          gameVersions: [mcVersion],
          loaders: [loader],
        });

        if (versions.length === 0) {
          return {
            content: [{
              type: "text",
              text: `❌ No compatible version of "${slug}" found for MC ${mcVersion} + ${loader}`
            }]
          };
        }

        const latest = versions[0];
        const deps = latest.dependencies.filter(d => d.dependency_type === "required");
        const result = {
          compatible: true,
          latest_version: latest.version_number,
          published: latest.date_published,
          required_dependencies: deps.map(d => d.project_id),
          file: latest.files[0]?.filename,
        };
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Compatibility check failed: ${msg}` }] };
      }
    }
  );

  server.tool(
    "browse_categories",
    "List all available mod categories on Modrinth",
    {},
    async () => {
      try {
        const categories = await modrinth.getCategories();
        const modCategories = categories
          .filter(c => c.project_type === "mod")
          .map(c => c.name)
          .sort();
        return { content: [{ type: "text", text: `Mod categories:\n${modCategories.join(", ")}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to fetch categories: ${msg}` }] };
      }
    }
  );
}
