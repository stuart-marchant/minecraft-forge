/**
 * Minecraft Out-of-Game MCP Server
 *
 * Provides tools for Claude Code to manage modpacks, server configuration,
 * mod development, and server lifecycle. Uses stdio transport.
 *
 * IMPORTANT: Do NOT use console.log — stdout is the MCP transport.
 * Use console.error for all debug/info logging.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerPackwizTools } from "./tools/packwiz.js";
import { registerModDiscoveryTools } from "./tools/mod-discovery.js";
import { registerServerConfigTools } from "./tools/server-config.js";
// Phase 4:
// import { registerModDevTools } from "./tools/mod-dev.js";
// Phase 5:
// import { registerPackCollectionTools } from "./tools/pack-collection.js";
// import { registerServerLifecycleTools } from "./tools/server-lifecycle.js";

const workspaceRoot = process.env.WORKSPACE_ROOT;
if (!workspaceRoot) {
  console.error("[minecraft-outgame] FATAL: WORKSPACE_ROOT env var is required");
  process.exit(1);
}

const server = new McpServer({
  name: "minecraft-outgame",
  version: "0.1.0",
});

// Shared context passed to all tool registrations
const context = {
  workspaceRoot,
  packwizBin: process.env.PACKWIZ_BIN ?? "packwiz",
  modrinthApi: process.env.MODRINTH_API ?? "https://api.modrinth.com/v2",
  curseforgeApiKey: process.env.CURSEFORGE_API_KEY,
  javaHome: process.env.JAVA_HOME,
};

// Register tool groups
registerPackwizTools(server, context);
registerModDiscoveryTools(server, context);
registerServerConfigTools(server, context);
// Phase 4:
// registerModDevTools(server, context);
// Phase 5:
// registerPackCollectionTools(server, context);
// registerServerLifecycleTools(server, context);

console.error(`[minecraft-outgame] Starting MCP server...`);
console.error(`[minecraft-outgame] Workspace: ${workspaceRoot}`);

// Start MCP transport
const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[minecraft-outgame] MCP server connected via stdio`);
