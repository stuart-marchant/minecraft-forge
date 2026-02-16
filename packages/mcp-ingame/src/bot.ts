/**
 * Mineflayer bot lifecycle management.
 *
 * Provides a singleton bot instance that tools can access via getBot().
 * Handles connection, reconnection, and graceful disconnect.
 */

import mineflayer, { Bot, BotOptions } from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
const { pathfinder, Movements } = pathfinderPkg;
import pvpPkg from "mineflayer-pvp";
const { plugin: pvp } = pvpPkg;
import collectBlockPkg from "mineflayer-collectblock";
const { plugin: collectBlock } = collectBlockPkg;
import { loader as autoEat } from "mineflayer-auto-eat";

let bot: Bot | null = null;
const chatHistory: Array<{ username: string; message: string; timestamp: number }> = [];
const MAX_CHAT_HISTORY = 50;

export interface BotConfig {
  host: string;
  port: number;
  username: string;
  auth: "offline" | "microsoft";
  version?: string;
}

/**
 * Create and connect the Mineflayer bot.
 * Resolves when the bot has spawned in the world.
 */
export async function createBot(config: BotConfig): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const options: BotOptions = {
      host: config.host,
      port: config.port,
      username: config.username,
      auth: config.auth,
      version: config.version || undefined,
    };

    console.error(`[bot] Creating bot with options:`, JSON.stringify(options));
    bot = mineflayer.createBot(options);

    bot.loadPlugin(pathfinder);
    bot.loadPlugin(pvp);
    bot.loadPlugin(collectBlock);
    bot.loadPlugin(autoEat);

    bot.once("spawn", () => {
      console.error(`[bot] Spawned at ${bot!.entity.position}`);

      // Configure pathfinder with default movements
      const movements = new Movements(bot!);
      movements.canDig = false;
      movements.allow1by1towers = false;

      // Mark door blocks as passable for pathfinding.
      // prismarine-block reports open doors as boundingBox:"block" (thin slab shape),
      // so the pathfinder treats them as walls. We add doors to the carpets set
      // (blocks treated as safe to walk through) to fix this.
      const registry = bot!.registry;
      for (const block of registry.blocksArray) {
        if (block.name.includes("door") && !block.name.includes("iron")) {
          (movements as any).carpets.add(block.id);
        }
      }

      bot!.pathfinder.setMovements(movements);

      // Configure auto-eat (disabled by default — tools can enable it)
      try {
        const ae = (bot! as any).autoEat;
        if (ae) {
          ae.opts = {
            ...ae.opts,
            priority: "foodPoints",
            startAt: 14,
            bannedFood: [],
          };
          ae._enabled = false;
        }
      } catch (e) {
        console.error(`[bot] auto-eat config skipped:`, e);
      }

      resolve(bot!);
    });

    bot.on("chat", (username: string, message: string) => {
      if (username === bot!.username) return;
      chatHistory.push({ username, message, timestamp: Date.now() });
      if (chatHistory.length > MAX_CHAT_HISTORY) {
        chatHistory.shift();
      }
    });

    bot.on("kicked", (reason: string) => {
      console.error(`[bot] Kicked: ${reason}`);
    });

    bot.on("error", (err: Error) => {
      console.error(`[bot] Error:`, err.message);
      // Only reject if we haven't spawned yet
      if (!bot?.entity) {
        reject(err);
      }
    });

    bot.on("end", (reason: string) => {
      console.error(`[bot] Disconnected: ${reason}`);
    });
  });
}

/**
 * Get the current bot instance.
 * Throws if bot is not connected.
 */
export function getBot(): Bot {
  if (!bot || !bot.entity) {
    throw new Error("Bot is not connected to a Minecraft server. Check that the server is running and accessible.");
  }
  return bot;
}

/**
 * Get the bot instance without throwing (for connection checks).
 */
export function getBotOrNull(): Bot | null {
  return bot;
}

/**
 * Get recent chat history.
 */
export function getChatHistory(count?: number): typeof chatHistory {
  const n = count ?? MAX_CHAT_HISTORY;
  return chatHistory.slice(-n);
}

/**
 * Gracefully disconnect the bot.
 */
export async function disconnectBot(): Promise<void> {
  if (bot) {
    console.error(`[bot] Disconnecting...`);
    bot.quit();
    bot = null;
  }
}
