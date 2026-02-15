/**
 * Minecraft In-Game MCP Server
 *
 * Provides tools for Claude Code to control a Mineflayer bot inside a
 * Minecraft Java server. Uses stdio transport for MCP communication.
 *
 * IMPORTANT: Do NOT use console.log anywhere — stdout is the MCP transport.
 * Use console.error for all debug/info logging.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createBot, getBot, disconnectBot } from "./bot.js";
import { registerMovementTools } from "./tools/movement.js";
import { registerCommunicationTools } from "./tools/communication.js";
import { registerBuildingTools } from "./tools/building.js";
import { registerInventoryTools } from "./tools/inventory.js";
import { registerContainerTools } from "./tools/containers.js";
import { registerCombatTools } from "./tools/combat.js";
import { registerWorldTools } from "./tools/world.js";
import { registerServerCommandTools } from "./tools/server-commands.js";
// Phase 3: import { registerPlaybookTools } from "./tools/playbooks.js";

const server = new McpServer({
  name: "minecraft-ingame",
  version: "0.1.0",
});

// Register tool groups
registerMovementTools(server);
registerCommunicationTools(server);
registerBuildingTools(server);
registerInventoryTools(server);
registerContainerTools(server);
registerCombatTools(server);
registerWorldTools(server);
registerServerCommandTools(server);
// Phase 3: registerPlaybookTools(server);

// Initialize bot connection
const host = process.env.MC_HOST ?? "localhost";
const port = parseInt(process.env.MC_PORT ?? "25565", 10);
const username = process.env.MC_USERNAME ?? "ClaudeBot";
const auth = (process.env.MC_AUTH as "offline" | "microsoft") ?? "offline";
const version = process.env.MC_VERSION || undefined;

console.error(`[minecraft-ingame] Starting MCP server...`);
console.error(`[minecraft-ingame] Bot config: ${username}@${host}:${port} (auth=${auth})`);

try {
  await createBot({ host, port, username, auth, version });
  console.error(`[minecraft-ingame] Bot connected successfully`);
} catch (err) {
  console.error(`[minecraft-ingame] Bot connection failed:`, err);
  console.error(`[minecraft-ingame] Server will start anyway — bot tools will return errors until connected`);
}

// Graceful shutdown
const shutdown = async () => {
  console.error(`[minecraft-ingame] Shutting down...`);
  await disconnectBot();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Start MCP transport
const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[minecraft-ingame] MCP server connected via stdio`);
