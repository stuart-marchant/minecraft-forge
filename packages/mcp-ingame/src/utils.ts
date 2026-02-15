/**
 * Shared utility functions for in-game tools.
 *
 * Provides name resolution, inventory search, and navigation helpers
 * that multiple tool files depend on.
 */

import { Bot } from "mineflayer";
import type { Item } from "prismarine-item";
import pathfinderPkg from "mineflayer-pathfinder";
const { goals } = pathfinderPkg;

/**
 * Resolve a block name string to its numeric ID.
 * Returns null if not found.
 */
export function blockNameToId(bot: Bot, name: string): number | null {
  const block = (bot.registry as any).blocksByName[name];
  return block ? block.id : null;
}

/**
 * Resolve an item name string to its numeric ID.
 * Returns null if not found.
 */
export function itemNameToId(bot: Bot, name: string): number | null {
  const item = (bot.registry as any).itemsByName[name];
  return item ? item.id : null;
}

/**
 * Find an item in the bot's inventory by name pattern.
 * Supports exact match and substring match (case-insensitive).
 */
export function findInventoryItem(bot: Bot, namePattern: string): Item | null {
  const items = bot.inventory.items();
  const lower = namePattern.toLowerCase();

  // Exact match first
  const exact = items.find(i => i.name === namePattern);
  if (exact) return exact;

  // Substring match
  const partial = items.find(i => i.name.toLowerCase().includes(lower));
  return partial ?? null;
}

/**
 * Pathfind to within `range` blocks of a position with a timeout.
 * Throws on failure or timeout.
 */
export async function navigateNear(
  bot: Bot,
  pos: { x: number; y: number; z: number },
  range: number = 3,
  timeoutMs: number = 30000,
): Promise<void> {
  if (!bot.pathfinder) {
    throw new Error("Pathfinder plugin not loaded");
  }

  const goal = new goals.GoalNear(pos.x, pos.y, pos.z, range);

  await Promise.race([
    bot.pathfinder.goto(goal).catch((err: Error) => {
      if (err.message === "GoalChanged") return;
      throw err;
    }),
    new Promise<void>((_, reject) =>
      setTimeout(() => {
        bot.pathfinder.stop();
        reject(new Error(`Navigation timed out after ${timeoutMs / 1000}s`));
      }, timeoutMs)
    ),
  ]);
}

/**
 * Suggest similar block/item names from the registry when a name isn't found.
 */
export function suggestNames(bot: Bot, name: string, type: "block" | "item"): string[] {
  const registry = type === "block"
    ? (bot.registry as any).blocksByName
    : (bot.registry as any).itemsByName;
  const names = Object.keys(registry);
  const lower = name.toLowerCase();
  return names
    .filter(n => n.includes(lower) || lower.includes(n))
    .slice(0, 5);
}
