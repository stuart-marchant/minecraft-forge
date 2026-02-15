/**
 * Container interaction tools.
 *
 * Open chests/furnaces, read contents, transfer items, and close containers.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";
import { navigateNear } from "../utils.js";

// Track the currently open container window
let currentWindow: any = null;

export function registerContainerTools(server: McpServer): void {
  server.tool(
    "open_container",
    "Open a container (chest, furnace, barrel, etc.) at a position",
    {
      x: z.number().describe("X coordinate"),
      y: z.number().describe("Y coordinate"),
      z: z.number().describe("Z coordinate"),
    },
    async ({ x, y, z: bz }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");
      const pos = new Vec3(x, y, bz);

      try {
        // Navigate close enough
        const dist = bot.entity.position.distanceTo(pos);
        if (dist > 4.5) {
          await navigateNear(bot, { x, y, z: bz }, 3);
        }

        const block = bot.blockAt(pos);
        if (!block) {
          return { content: [{ type: "text", text: `No block at (${x}, ${y}, ${bz}).` }] };
        }

        // Close any existing window
        if (currentWindow) {
          try { currentWindow.close(); } catch { /* ignore */ }
          currentWindow = null;
        }

        // Open the container
        const containerNames = [
          "chest", "trapped_chest", "barrel", "shulker_box",
          "ender_chest", "hopper", "dropper", "dispenser",
        ];
        const furnaceNames = ["furnace", "blast_furnace", "smoker"];

        let window;
        if (furnaceNames.some(n => block.name.includes(n))) {
          window = await (bot as any).openFurnace(block);
        } else if (containerNames.some(n => block.name.includes(n)) || block.name.includes("shulker")) {
          window = await (bot as any).openContainer(block);
        } else {
          // Try generic open
          window = await (bot as any).openContainer(block);
        }

        currentWindow = window;

        const slotCount = window.slots?.length ?? 0;
        return { content: [{ type: "text", text: `Opened ${block.displayName} at (${x}, ${y}, ${bz}) with ${slotCount} slots.` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to open container: ${msg}` }] };
      }
    }
  );

  server.tool(
    "read_container",
    "Read the contents of the currently open container",
    {},
    async () => {
      const bot = getBot();
      const window = currentWindow ?? bot.currentWindow;
      if (!window) {
        return { content: [{ type: "text", text: "No container is currently open. Use open_container first." }] };
      }

      const items = (window.containerItems?.() ?? window.items?.() ?? [])
        .filter((i: any) => i != null)
        .map((i: any) => ({
          slot: i.slot,
          name: i.name,
          displayName: i.displayName,
          count: i.count,
        }));

      if (items.length === 0) {
        return { content: [{ type: "text", text: "Container is empty." }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(items, null, 2) }] };
    }
  );

  server.tool(
    "transfer_items",
    "Transfer items between inventory and the open container",
    {
      name: z.string().describe("Item name to transfer"),
      direction: z.enum(["deposit", "withdraw"]).describe("'deposit' into container or 'withdraw' from container"),
      count: z.number().min(1).optional().describe("Number of items (default: all available)"),
    },
    async ({ name, direction, count }) => {
      const bot = getBot();
      const window = currentWindow ?? bot.currentWindow;
      if (!window) {
        return { content: [{ type: "text", text: "No container is currently open. Use open_container first." }] };
      }

      try {
        const lower = name.toLowerCase();

        if (direction === "deposit") {
          // Find item in bot's inventory (exact match first, then substring)
          const items = bot.inventory.items();
          const item = items.find(i => i.name === name)
            ?? items.find(i => i.name.toLowerCase().includes(lower));
          if (!item) {
            return { content: [{ type: "text", text: `Item "${name}" not found in inventory.` }] };
          }
          const amount = count ?? item.count;
          if (window.deposit) {
            await window.deposit(item.type, item.metadata, amount);
          } else {
            // Fallback: click the item slot to move it
            await bot.clickWindow(item.slot, 0, 1);
          }
          return { content: [{ type: "text", text: `Deposited ${amount}x ${item.displayName}` }] };
        } else {
          // Withdraw: find item in container
          const containerItems = window.containerItems?.() ?? window.items?.() ?? [];
          const item = containerItems.find((i: any) => i && i.name === name)
            ?? containerItems.find((i: any) => i && i.name?.toLowerCase().includes(lower));
          if (!item) {
            return { content: [{ type: "text", text: `Item "${name}" not found in container.` }] };
          }
          const amount = count ?? item.count;
          if (window.withdraw) {
            await window.withdraw(item.type, item.metadata, amount);
          } else {
            await bot.clickWindow(item.slot, 0, 1);
          }
          return { content: [{ type: "text", text: `Withdrew ${amount}x ${item.displayName}` }] };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Transfer failed: ${msg}` }] };
      }
    }
  );

  server.tool(
    "close_container",
    "Close the currently open container",
    {},
    async () => {
      const bot = getBot();
      const window = currentWindow ?? bot.currentWindow;
      if (!window) {
        return { content: [{ type: "text", text: "No container is currently open." }] };
      }

      try {
        window.close();
      } catch { /* ignore close errors */ }
      currentWindow = null;

      return { content: [{ type: "text", text: "Container closed." }] };
    }
  );
}
