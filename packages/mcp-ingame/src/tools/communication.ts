/**
 * Communication tools for the in-game bot.
 *
 * Phase 1: send_chat, read_chat
 * Phase 2: read_sign
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot, getChatHistory } from "../bot.js";

export function registerCommunicationTools(server: McpServer): void {
  server.tool(
    "send_chat",
    "Send a chat message in the Minecraft server",
    {
      message: z.string().describe("The message to send in chat"),
    },
    async ({ message }) => {
      const bot = getBot();
      bot.chat(message);
      return { content: [{ type: "text", text: `Sent: "${message}"` }] };
    }
  );

  server.tool(
    "read_chat",
    "Get recent chat messages from the server",
    {
      count: z.number().optional().describe("Number of recent messages to return (default: 20, max: 50)"),
    },
    async ({ count }) => {
      const messages = getChatHistory(count ?? 20);
      if (messages.length === 0) {
        return { content: [{ type: "text", text: "No recent chat messages." }] };
      }
      const formatted = messages.map(m => {
        const time = new Date(m.timestamp).toLocaleTimeString();
        return `[${time}] <${m.username}> ${m.message}`;
      }).join("\n");
      return { content: [{ type: "text", text: formatted }] };
    }
  );
}
