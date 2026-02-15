/**
 * Packwiz CLI wrapper tools.
 *
 * Wraps the packwiz Go binary for modpack management.
 * All commands execute in a specific pack directory (cwd).
 *
 * Phase 3: Implement all tools below.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const execFileAsync = promisify(execFile);

interface OutgameContext {
  workspaceRoot: string;
  packwizBin: string;
  modrinthApi: string;
  curseforgeApiKey?: string;
  javaHome?: string;
}

/**
 * Run a packwiz command in a specific pack directory.
 */
async function runPackwiz(
  bin: string,
  args: string[],
  cwd: string
): Promise<{ stdout: string; stderr: string }> {
  console.error(`[packwiz] Running: ${bin} ${args.join(" ")} (cwd: ${cwd})`);
  try {
    const result = await execFileAsync(bin, args, { cwd, timeout: 60000 });
    return result;
  } catch (err: any) {
    throw new Error(`packwiz command failed: ${err.stderr || err.message}`);
  }
}

export function registerPackwizTools(server: McpServer, ctx: OutgameContext): void {
  const packsDir = path.join(ctx.workspaceRoot, "packs");

  server.tool(
    "pack_init",
    "Create a new modpack with packwiz",
    {
      name: z.string().describe("Modpack name (also used as directory name)"),
      mcVersion: z.string().describe("Minecraft version (e.g., '1.21.4')"),
      loader: z.enum(["fabric", "neoforge", "forge", "quilt"]).default("fabric").describe("Mod loader"),
    },
    async ({ name, mcVersion, loader }) => {
      const packDir = path.join(packsDir, name.toLowerCase().replace(/\s+/g, "-"));
      const { mkdirSync } = await import("node:fs");
      mkdirSync(packDir, { recursive: true });

      const args = ["init", "--name", name, "--mc-version", mcVersion, `--${loader}-latest`];
      const result = await runPackwiz(ctx.packwizBin, args, packDir);
      return { content: [{ type: "text", text: `Created modpack "${name}" at ${packDir}\n${result.stdout}` }] };
    }
  );

  server.tool(
    "pack_add_mod",
    "Add a mod to a modpack from Modrinth or CurseForge",
    {
      pack: z.string().describe("Pack directory name (under packs/)"),
      slug: z.string().describe("Mod slug or project ID"),
      source: z.enum(["modrinth", "curseforge"]).default("modrinth").describe("Mod source"),
    },
    async ({ pack, slug, source }) => {
      const packDir = path.join(packsDir, pack);
      const args = [source, "install", slug];
      const result = await runPackwiz(ctx.packwizBin, args, packDir);
      return { content: [{ type: "text", text: `Added ${slug} from ${source}\n${result.stdout}` }] };
    }
  );

  server.tool(
    "pack_remove_mod",
    "Remove a mod from a modpack",
    {
      pack: z.string().describe("Pack directory name (under packs/)"),
      slug: z.string().describe("Mod slug to remove"),
    },
    async ({ pack, slug }) => {
      const packDir = path.join(packsDir, pack);
      const result = await runPackwiz(ctx.packwizBin, ["remove", slug], packDir);
      return { content: [{ type: "text", text: `Removed ${slug}\n${result.stdout}` }] };
    }
  );

  server.tool(
    "pack_list_mods",
    "List all mods in a modpack",
    {
      pack: z.string().describe("Pack directory name (under packs/)"),
    },
    async ({ pack }) => {
      const packDir = path.join(packsDir, pack);
      const result = await runPackwiz(ctx.packwizBin, ["list"], packDir);
      return { content: [{ type: "text", text: result.stdout || "No mods installed." }] };
    }
  );

  server.tool(
    "pack_update_mods",
    "Update all mods in a modpack to their latest compatible versions",
    {
      pack: z.string().describe("Pack directory name (under packs/)"),
    },
    async ({ pack }) => {
      const packDir = path.join(packsDir, pack);
      const result = await runPackwiz(ctx.packwizBin, ["update", "--all"], packDir);
      return { content: [{ type: "text", text: result.stdout || "All mods up to date." }] };
    }
  );

  server.tool(
    "pack_export",
    "Export a modpack to CurseForge or Modrinth zip format",
    {
      pack: z.string().describe("Pack directory name (under packs/)"),
      format: z.enum(["modrinth", "curseforge"]).default("modrinth").describe("Export format"),
    },
    async ({ pack, format }) => {
      const packDir = path.join(packsDir, pack);
      const result = await runPackwiz(ctx.packwizBin, [format, "export"], packDir);
      return { content: [{ type: "text", text: `Exported ${pack} as ${format} pack\n${result.stdout}` }] };
    }
  );
}
