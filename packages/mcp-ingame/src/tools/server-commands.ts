/**
 * Server command tool.
 *
 * Execute arbitrary /commands (requires OP permissions on the server).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";

export function registerServerCommandTools(server: McpServer): void {
  server.tool(
    "run_command",
    "Execute a server command (e.g., '/give', '/tp', '/gamemode'). Bot must have OP permissions.",
    {
      command: z.string().describe("Command to run without the leading slash (e.g., 'give @s diamond 64')"),
    },
    async ({ command }) => {
      const bot = getBot();

      // Ensure command doesn't have a leading slash (we add it)
      const cmd = command.startsWith("/") ? command : `/${command}`;

      try {
        // Collect response messages for ~2 seconds after sending command
        const responses: string[] = [];
        const onMessage = (msg: any) => {
          const text = msg.toString();
          if (text.trim()) {
            responses.push(text);
          }
        };

        bot.on("message", onMessage);
        bot.chat(cmd);

        await new Promise(resolve => setTimeout(resolve, 2000));
        bot.removeListener("message", onMessage);

        if (responses.length > 0) {
          return { content: [{ type: "text", text: `Command sent: ${cmd}\nResponse:\n${responses.join("\n")}` }] };
        }
        return { content: [{ type: "text", text: `Command sent: ${cmd}\n(No response received)` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Command failed: ${msg}` }] };
      }
    }
  );
}
