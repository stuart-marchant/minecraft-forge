/**
 * Server configuration tools.
 *
 * Read and write server.properties, mod config files (TOML/JSON/YAML),
 * whitelist, and ops list.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import fs from "node:fs/promises";
import path from "node:path";

interface OutgameContext {
  workspaceRoot: string;
  packwizBin: string;
  modrinthApi: string;
  curseforgeApiKey?: string;
  javaHome?: string;
}

/**
 * Parse a Java .properties file into a key-value map.
 */
function parseProperties(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.substring(0, eqIdx).trim();
    const value = trimmed.substring(eqIdx + 1).trim();
    result[key] = value;
  }
  return result;
}

/**
 * Serialize a key-value map back to .properties format,
 * preserving comments and order from the original content.
 */
function serializeProperties(original: string, updates: Record<string, string>): string {
  const lines = original.split("\n");
  const updatedKeys = new Set<string>();

  const result = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) return line;
    const key = trimmed.substring(0, eqIdx).trim();
    if (key in updates) {
      updatedKeys.add(key);
      return `${key}=${updates[key]}`;
    }
    return line;
  });

  // Append any new keys not in original
  for (const [key, value] of Object.entries(updates)) {
    if (!updatedKeys.has(key)) {
      result.push(`${key}=${value}`);
    }
  }

  return result.join("\n");
}

export function registerServerConfigTools(server: McpServer, ctx: OutgameContext): void {
  const serverDir = path.join(ctx.workspaceRoot, "server");
  const propsPath = path.join(serverDir, "server.properties");

  server.tool(
    "read_server_config",
    "Read the Minecraft server.properties file as key-value pairs",
    {},
    async () => {
      try {
        const content = await fs.readFile(propsPath, "utf-8");
        const props = parseProperties(content);
        return { content: [{ type: "text", text: JSON.stringify(props, null, 2) }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to read server.properties: ${msg}` }] };
      }
    }
  );

  server.tool(
    "write_server_config",
    "Update one or more values in server.properties. Preserves comments and existing formatting.",
    {
      updates: z.record(z.string()).describe("Key-value pairs to set (e.g., {\"difficulty\": \"hard\", \"max-players\": \"20\"})"),
    },
    async ({ updates }) => {
      try {
        let content: string;
        try {
          content = await fs.readFile(propsPath, "utf-8");
        } catch {
          content = "# Minecraft server properties\n";
        }
        const newContent = serializeProperties(content, updates);
        await fs.writeFile(propsPath, newContent, "utf-8");
        const changedKeys = Object.keys(updates).join(", ");
        return { content: [{ type: "text", text: `Updated server.properties: ${changedKeys}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to write server.properties: ${msg}` }] };
      }
    }
  );

  server.tool(
    "list_mod_configs",
    "List all mod configuration files in the server's config directory",
    {},
    async () => {
      try {
        const configDir = path.join(serverDir, "config");
        const entries = await fs.readdir(configDir, { withFileTypes: true, recursive: true });
        const files = entries
          .filter(e => e.isFile())
          .map(e => {
            const fullPath = path.join(e.parentPath ?? e.path, e.name);
            return path.relative(configDir, fullPath);
          })
          .filter(f => f.endsWith(".toml") || f.endsWith(".json") || f.endsWith(".yml") || f.endsWith(".yaml") || f.endsWith(".properties"))
          .sort();

        if (files.length === 0) {
          return { content: [{ type: "text", text: "No mod config files found in server/config/" }] };
        }
        return { content: [{ type: "text", text: `Config files (${files.length}):\n${files.join("\n")}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to list configs: ${msg}` }] };
      }
    }
  );

  server.tool(
    "read_mod_config",
    "Read the contents of a specific mod config file",
    {
      filename: z.string().describe("Config filename relative to server/config/ (e.g., 'sodium-options.json')"),
    },
    async ({ filename }) => {
      try {
        const filePath = path.join(serverDir, "config", filename);
        // Prevent path traversal
        if (!filePath.startsWith(path.join(serverDir, "config"))) {
          throw new Error("Invalid path — must be within server/config/");
        }
        const content = await fs.readFile(filePath, "utf-8");
        return { content: [{ type: "text", text: content }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to read config: ${msg}` }] };
      }
    }
  );

  server.tool(
    "write_mod_config",
    "Write or overwrite a mod config file",
    {
      filename: z.string().describe("Config filename relative to server/config/"),
      content: z.string().describe("Full file content to write"),
    },
    async ({ filename, content: fileContent }) => {
      try {
        const filePath = path.join(serverDir, "config", filename);
        if (!filePath.startsWith(path.join(serverDir, "config"))) {
          throw new Error("Invalid path — must be within server/config/");
        }
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, fileContent, "utf-8");
        return { content: [{ type: "text", text: `Wrote ${filename}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to write config: ${msg}` }] };
      }
    }
  );

  server.tool(
    "manage_whitelist",
    "Add or remove players from the server whitelist",
    {
      action: z.enum(["add", "remove", "list"]).describe("Action to perform"),
      player: z.string().optional().describe("Player name (required for add/remove)"),
    },
    async ({ action, player }) => {
      try {
        const whitelistPath = path.join(serverDir, "whitelist.json");
        let whitelist: Array<{ uuid: string; name: string }> = [];
        try {
          const raw = await fs.readFile(whitelistPath, "utf-8");
          whitelist = JSON.parse(raw);
        } catch { /* file doesn't exist yet */ }

        if (action === "list") {
          if (whitelist.length === 0) return { content: [{ type: "text", text: "Whitelist is empty." }] };
          const names = whitelist.map(e => e.name).join(", ");
          return { content: [{ type: "text", text: `Whitelisted players: ${names}` }] };
        }

        if (!player) {
          return { content: [{ type: "text", text: "Player name is required for add/remove." }] };
        }

        if (action === "add") {
          if (whitelist.some(e => e.name.toLowerCase() === player.toLowerCase())) {
            return { content: [{ type: "text", text: `${player} is already whitelisted.` }] };
          }
          // Note: UUID is set to offline-mode format. Real UUID lookup would need Mojang API.
          whitelist.push({ uuid: "00000000-0000-0000-0000-000000000000", name: player });
        } else {
          whitelist = whitelist.filter(e => e.name.toLowerCase() !== player.toLowerCase());
        }

        await fs.writeFile(whitelistPath, JSON.stringify(whitelist, null, 2), "utf-8");
        return { content: [{ type: "text", text: `${action === "add" ? "Added" : "Removed"} ${player} ${action === "add" ? "to" : "from"} whitelist.` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Whitelist operation failed: ${msg}` }] };
      }
    }
  );
}
