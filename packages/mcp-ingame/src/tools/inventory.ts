/**
 * Inventory management tools.
 *
 * List items, equip gear, craft recipes, and drop items.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";
import { findInventoryItem, suggestNames } from "../utils.js";

export function registerInventoryTools(server: McpServer): void {
  server.tool(
    "list_inventory",
    "List all items in the bot's inventory",
    {},
    async () => {
      const bot = getBot();
      const items = bot.inventory.items();
      if (items.length === 0) {
        return { content: [{ type: "text", text: "Inventory is empty." }] };
      }
      const mapped = items.map(i => ({
        slot: i.slot,
        name: i.name,
        displayName: i.displayName,
        count: i.count,
        durability: i.durabilityUsed !== undefined
          ? { used: i.durabilityUsed, max: (i as any).maxDurability }
          : undefined,
      }));
      return { content: [{ type: "text", text: JSON.stringify(mapped, null, 2) }] };
    }
  );

  server.tool(
    "equip_item",
    "Equip an item from inventory to a specific slot",
    {
      name: z.string().describe("Item name or partial name to equip"),
      destination: z.enum(["hand", "off-hand", "head", "torso", "legs", "feet"])
        .default("hand")
        .describe("Where to equip: hand, off-hand, head, torso, legs, feet"),
    },
    async ({ name, destination }) => {
      const bot = getBot();
      const item = findInventoryItem(bot, name);
      if (!item) {
        const suggestions = suggestNames(bot, name, "item");
        const hint = suggestions.length > 0
          ? ` Did you mean: ${suggestions.join(", ")}?`
          : "";
        return { content: [{ type: "text", text: `Item "${name}" not found in inventory.${hint}` }] };
      }

      try {
        await bot.equip(item, destination);
        return { content: [{ type: "text", text: `Equipped ${item.displayName} to ${destination}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to equip: ${msg}` }] };
      }
    }
  );

  server.tool(
    "craft_item",
    "Craft an item using a recipe. Optionally specify a crafting table position.",
    {
      name: z.string().describe("Item name to craft"),
      count: z.number().min(1).max(64).default(1).describe("Number to craft (default: 1)"),
      useCraftingTable: z.boolean().default(false).describe("Use a nearby crafting table (required for 3x3 recipes)"),
    },
    async ({ name, count, useCraftingTable }) => {
      const bot = getBot();

      const itemId = (bot.registry as any).itemsByName[name]?.id;
      if (itemId === undefined) {
        const suggestions = suggestNames(bot, name, "item");
        const hint = suggestions.length > 0
          ? ` Did you mean: ${suggestions.join(", ")}?`
          : "";
        return { content: [{ type: "text", text: `Unknown item: "${name}".${hint}` }] };
      }

      try {
        let craftingTable = null;
        if (useCraftingTable) {
          const tableId = (bot.registry as any).blocksByName["crafting_table"]?.id;
          if (tableId !== undefined) {
            const tables = bot.findBlocks({
              matching: tableId,
              maxDistance: 4,
              count: 1,
            });
            if (tables.length > 0) {
              craftingTable = bot.blockAt(tables[0]);
            }
          }
          if (!craftingTable) {
            return { content: [{ type: "text", text: "No crafting table found within 4 blocks. Place one nearby or set useCraftingTable to false for 2x2 recipes." }] };
          }
        }

        const recipes = bot.recipesFor(itemId, null, null, craftingTable ?? undefined);
        if (recipes.length === 0) {
          return { content: [{ type: "text", text: `No recipe found for "${name}" with current inventory${useCraftingTable ? " and crafting table" : ""}.` }] };
        }

        await bot.craft(recipes[0], count, craftingTable ?? undefined);
        return { content: [{ type: "text", text: `Crafted ${count}x ${name}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Crafting failed: ${msg}` }] };
      }
    }
  );

  server.tool(
    "drop_item",
    "Drop items from inventory",
    {
      name: z.string().describe("Item name to drop"),
      count: z.number().min(1).optional().describe("Number to drop (default: all)"),
    },
    async ({ name, count }) => {
      const bot = getBot();
      const item = findInventoryItem(bot, name);
      if (!item) {
        return { content: [{ type: "text", text: `Item "${name}" not found in inventory.` }] };
      }

      try {
        await bot.toss(item.type, item.metadata, count ?? item.count);
        return { content: [{ type: "text", text: `Dropped ${count ?? item.count}x ${item.displayName}` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to drop item: ${msg}` }] };
      }
    }
  );
}
