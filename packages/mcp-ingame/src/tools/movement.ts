/**
 * Movement tools for the in-game bot.
 *
 * Phase 1: get_position, move_to (basic), look_at, jump
 * Phase 2: Add pathfinder-based navigation, fly_to
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pathfinderPkg from "mineflayer-pathfinder";
const { goals } = pathfinderPkg;
import { getBot } from "../bot.js";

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
    "Move the bot to specific coordinates. Uses simple walking for now (Phase 2 adds pathfinding).",
    {
      x: z.number().describe("X coordinate"),
      y: z.number().describe("Y coordinate"),
      z: z.number().describe("Z coordinate"),
    },
    async ({ x, y, z: targetZ }) => {
      const bot = getBot();

      try {
        // Attempt pathfinder if available
        if (bot.pathfinder) {
          const gotoWithTimeout = async (timeoutMs: number = 30000) => {
            const freshGoal = new goals.GoalNear(x, y, targetZ, 1);
            let timer: ReturnType<typeof setTimeout>;
            let timedOut = false;
            try {
              await Promise.race([
                bot.pathfinder.goto(freshGoal),
                new Promise<never>((_, reject) => {
                  timer = setTimeout(() => {
                    timedOut = true;
                    bot.pathfinder.stop();
                    reject(new Error("Movement timed out after 30 seconds"));
                  }, timeoutMs);
                }),
              ]);
            } catch (err: any) {
              if (err.message === "GoalChanged" && timedOut) {
                throw new Error("Movement timed out after 30 seconds");
              }
              throw err;
            } finally {
              clearTimeout(timer!);
            }
          };

          try {
            await gotoWithTimeout();
          } catch (firstErr) {
            // If pathfinding failed, try opening nearby closed doors and retry
            let openedDoor = false;
            const opened = new Set<string>();

            for (let dx = -4; dx <= 4; dx++) {
              for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -4; dz <= 4; dz++) {
                  const pos = bot.entity.position.offset(dx, dy, dz).floored();
                  const block = bot.blockAt(pos);
                  if (!block || !block.name.includes("door")) continue;
                  const props = block.getProperties();
                  if ((props.open === false || props.open === "false") && (props.half === "lower" || props.half === undefined)) {
                    const key = `${pos.x},${pos.y},${pos.z}`;
                    if (opened.has(key)) continue;
                    opened.add(key);
                    try {
                      await bot.activateBlock(block);
                      openedDoor = true;
                    } catch { /* ignore */ }
                  }
                }
              }
            }

            if (openedDoor) {
              // Wait for block state to propagate, then retry with fresh goal
              await new Promise(r => setTimeout(r, 500));
              await gotoWithTimeout();
            } else {
              throw firstErr;
            }
          }
        } else {
          // Fallback: look at target and walk forward
          await bot.lookAt(bot.entity.position.offset(x - bot.entity.position.x, 0, targetZ - bot.entity.position.z));
          bot.setControlState("forward", true);
          await new Promise(resolve => setTimeout(resolve, 3000));
          bot.clearControlStates();
        }

        const pos = bot.entity.position;
        return {
          content: [{
            type: "text",
            text: `Moved to approximately (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)})`
          }]
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Movement failed: ${msg}` }] };
      }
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
