/**
 * Movement tools for the in-game bot.
 *
 * Uses the NavigationManager for checkpoint-based pathfinding
 * that handles doors, hostiles, and item collection along the way.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";
import { NavigationManager } from "../navigation.js";

export function registerMovementTools(server: McpServer): void {
  server.tool(
    "get_position",
    "Get the bot's current position and orientation in the world",
    {},
    async () => {
      const bot = getBot();
      const pos = bot.entity.position;
      const result = {
        x: Math.round(pos.x * 100) / 100,
        y: Math.round(pos.y * 100) / 100,
        z: Math.round(pos.z * 100) / 100,
        yaw: Math.round(bot.entity.yaw * 100) / 100,
        pitch: Math.round(bot.entity.pitch * 100) / 100,
        dimension: bot.game.dimension,
        health: bot.health,
        food: bot.food,
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    "move_to",
    "Move the bot to specific coordinates. Uses checkpoint-based navigation that handles doors, fights hostiles, and collects items along the way.",
    {
      x: z.number().describe("X coordinate"),
      y: z.number().describe("Y coordinate"),
      z: z.number().describe("Z coordinate"),
    },
    async ({ x, y, z: targetZ }) => {
      const bot = getBot();
      const nav = new NavigationManager(bot);

      const result = await nav.navigateTo(x, y, targetZ);

      const parts = [];
      if (result.success) {
        parts.push(`Moved to approximately ${result.message}`);
      } else {
        parts.push(`Movement failed: ${result.message}`);
      }
      if (result.actions.length > 0) {
        parts.push(`Along the way: ${result.actions.join(", ")}`);
      }

      return {
        content: [{ type: "text", text: parts.join(". ") }],
      };
    }
  );

  server.tool(
    "look_at",
    "Make the bot look at specific coordinates",
    {
      x: z.number().describe("X coordinate to look at"),
      y: z.number().describe("Y coordinate to look at"),
      z: z.number().describe("Z coordinate to look at"),
    },
    async ({ x, y, z: targetZ }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");
      await bot.lookAt(new Vec3(x, y, targetZ));
      return { content: [{ type: "text", text: `Now looking at (${x}, ${y}, ${targetZ})` }] };
    }
  );

  server.tool(
    "jump",
    "Make the bot jump once",
    {},
    async () => {
      const bot = getBot();
      bot.setControlState("jump", true);
      await new Promise(resolve => setTimeout(resolve, 500));
      bot.setControlState("jump", false);
      return { content: [{ type: "text", text: "Jumped!" }] };
    }
  );
}
