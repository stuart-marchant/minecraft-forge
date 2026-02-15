/**
 * Combat and entity interaction tools.
 *
 * Find entities, attack targets, and use items (eat, shoot, etc).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";

export function registerCombatTools(server: McpServer): void {
  server.tool(
    "find_entities",
    "Find entities near the bot, optionally filtered by type or name",
    {
      name: z.string().optional().describe("Filter by entity name (e.g., 'cow', 'zombie', 'player')"),
      type: z.string().optional().describe("Filter by entity type (e.g., 'mob', 'player', 'object')"),
      radius: z.number().min(1).max(128).default(32).describe("Search radius (default: 32)"),
      maxResults: z.number().min(1).max(50).default(10).describe("Max results (default: 10)"),
    },
    async ({ name, type, radius, maxResults }) => {
      const bot = getBot();

      const entities = Object.values(bot.entities)
        .filter(e => {
          if (e === bot.entity) return false;
          if (e.position.distanceTo(bot.entity.position) > radius) return false;
          if (name) {
            const filter = name.toLowerCase();
            const nameMatch = e.name?.toLowerCase().includes(filter);
            const displayMatch = (e.displayName ?? "").toLowerCase().includes(filter);
            if (!nameMatch && !displayMatch) return false;
          }
          if (type && e.type?.toLowerCase() !== type.toLowerCase()) return false;
          return true;
        })
        .sort((a, b) =>
          a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position)
        )
        .slice(0, maxResults)
        .map(e => ({
          id: e.id,
          name: e.name,
          type: e.type,
          displayName: e.displayName ?? e.name,
          position: {
            x: Math.round(e.position.x * 10) / 10,
            y: Math.round(e.position.y * 10) / 10,
            z: Math.round(e.position.z * 10) / 10,
          },
          distance: Math.round(e.position.distanceTo(bot.entity.position) * 10) / 10,
          health: (e as any).health ?? undefined,
        }));

      if (entities.length === 0) {
        return { content: [{ type: "text", text: "No matching entities found nearby." }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(entities, null, 2) }] };
    }
  );

  server.tool(
    "attack_entity",
    "Attack the nearest entity matching a filter. Uses PvP plugin for sustained combat.",
    {
      name: z.string().optional().describe("Target entity name (e.g., 'zombie', 'skeleton')"),
      entityId: z.number().optional().describe("Specific entity ID to attack (from find_entities)"),
      sustained: z.boolean().default(false).describe("Keep attacking until target dies (default: false, single hit)"),
    },
    async ({ name, entityId, sustained }) => {
      const bot = getBot();

      let target;
      if (entityId !== undefined) {
        target = bot.entities[entityId];
        if (!target) {
          return { content: [{ type: "text", text: `Entity with ID ${entityId} not found.` }] };
        }
      } else if (name) {
        const filter = name.toLowerCase();
        target = bot.nearestEntity(e => {
          const nameMatch = e.name?.toLowerCase().includes(filter);
          const displayMatch = (e.displayName ?? "").toLowerCase().includes(filter);
          return (nameMatch || displayMatch) ?? false;
        });
      } else {
        target = bot.nearestEntity(e => e.type === "mob");
      }

      if (!target) {
        return { content: [{ type: "text", text: "No matching entity found to attack." }] };
      }

      try {
        if (sustained && (bot as any).pvp) {
          // Use PvP plugin for sustained combat with timeout
          await Promise.race([
            new Promise<void>((resolve, reject) => {
              (bot as any).pvp.attack(target);
              bot.once("stoppedAttacking", () => resolve());
              bot.once("death", () => {
                (bot as any).pvp.stop();
                reject(new Error("Bot died during combat"));
              });
            }),
            new Promise<void>((_, reject) =>
              setTimeout(() => {
                (bot as any).pvp.stop();
                reject(new Error("Combat timed out after 60s"));
              }, 60000)
            ),
          ]);
          return { content: [{ type: "text", text: `Finished attacking ${target.displayName ?? target.name}` }] };
        } else {
          // Single hit
          await bot.attack(target);
          return { content: [{ type: "text", text: `Attacked ${target.displayName ?? target.name} (single hit)` }] };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Attack failed: ${msg}` }] };
      }
    }
  );

  server.tool(
    "use_item",
    "Use the currently held item (right-click action: eat food, shoot bow, throw, etc.)",
    {
      offHand: z.boolean().default(false).describe("Use off-hand item instead of main hand"),
    },
    async ({ offHand }) => {
      const bot = getBot();
      try {
        if (offHand) {
          bot.activateItem(true);
        } else {
          bot.activateItem(false);
        }

        // Wait a moment for the action to complete (eating takes ~1.6s)
        await new Promise(resolve => setTimeout(resolve, 2000));
        bot.deactivateItem();

        return { content: [{ type: "text", text: "Used item." }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to use item: ${msg}` }] };
      }
    }
  );
}
