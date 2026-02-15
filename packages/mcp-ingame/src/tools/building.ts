/**
 * Building tools.
 *
 * Place blocks, dig blocks, inspect blocks, search for blocks, and fill areas.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";
import { findInventoryItem, navigateNear, suggestNames } from "../utils.js";

// Cardinal direction offsets for finding adjacent reference blocks
const FACES = [
  { x: 0, y: 1, z: 0 },   // top
  { x: 0, y: -1, z: 0 },  // bottom
  { x: 1, y: 0, z: 0 },   // east
  { x: -1, y: 0, z: 0 },  // west
  { x: 0, y: 0, z: 1 },   // south
  { x: 0, y: 0, z: -1 },  // north
];

export function registerBuildingTools(server: McpServer): void {
  server.tool(
    "get_block_info",
    "Get information about the block at a specific position",
    {
      x: z.number().describe("X coordinate"),
      y: z.number().describe("Y coordinate"),
      z: z.number().describe("Z coordinate"),
    },
    async ({ x, y, z: bz }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");
      const block = bot.blockAt(new Vec3(x, y, bz));
      if (!block) {
        return { content: [{ type: "text", text: `No block data at (${x}, ${y}, ${bz}) — chunk not loaded.` }] };
      }
      const result = {
        name: block.name,
        displayName: block.displayName,
        type: block.type,
        hardness: block.hardness,
        diggable: block.diggable,
        transparent: block.transparent,
        boundingBox: block.boundingBox,
        stateId: block.stateId,
        biome: block.biome?.name,
        light: block.light,
        skyLight: block.skyLight,
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    "find_blocks",
    "Search for blocks of a specific type within a radius",
    {
      name: z.string().describe("Block name to search for (e.g., 'diamond_ore', 'oak_log')"),
      maxDistance: z.number().min(1).max(128).default(64).describe("Search radius (default: 64)"),
      count: z.number().min(1).max(100).default(10).describe("Max results (default: 10)"),
    },
    async ({ name, maxDistance, count }) => {
      const bot = getBot();
      const blockId = (bot.registry as any).blocksByName[name]?.id;
      if (blockId === undefined) {
        const suggestions = suggestNames(bot, name, "block");
        const hint = suggestions.length > 0
          ? ` Did you mean: ${suggestions.join(", ")}?`
          : "";
        return { content: [{ type: "text", text: `Unknown block: "${name}".${hint}` }] };
      }

      const positions = bot.findBlocks({ matching: blockId, maxDistance, count });
      if (positions.length === 0) {
        return { content: [{ type: "text", text: `No ${name} blocks found within ${maxDistance} blocks.` }] };
      }

      const result = positions.map(p => ({
        x: p.x,
        y: p.y,
        z: p.z,
        distance: Math.round(p.distanceTo(bot.entity.position) * 10) / 10,
      }));
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    "dig_block",
    "Break/dig the block at a specific position. Bot will navigate nearby first.",
    {
      x: z.number().describe("X coordinate"),
      y: z.number().describe("Y coordinate"),
      z: z.number().describe("Z coordinate"),
    },
    async ({ x, y, z: bz }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");
      const targetPos = new Vec3(x, y, bz);

      try {
        // Navigate close enough to dig
        const dist = bot.entity.position.distanceTo(targetPos);
        if (dist > 4.5) {
          await navigateNear(bot, { x, y, z: bz }, 3);
        }

        const block = bot.blockAt(targetPos);
        if (!block || block.name === "air") {
          return { content: [{ type: "text", text: `No diggable block at (${x}, ${y}, ${bz}).` }] };
        }
        if (!block.diggable) {
          return { content: [{ type: "text", text: `Block ${block.displayName} at (${x}, ${y}, ${bz}) is not diggable.` }] };
        }

        await bot.dig(block);
        return { content: [{ type: "text", text: `Dug ${block.displayName} at (${x}, ${y}, ${bz})` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to dig: ${msg}` }] };
      }
    }
  );

  server.tool(
    "place_block",
    "Place a block from inventory at a specific position. Requires an adjacent solid block as reference.",
    {
      x: z.number().describe("X coordinate to place the block"),
      y: z.number().describe("Y coordinate to place the block"),
      z: z.number().describe("Z coordinate to place the block"),
      blockName: z.string().describe("Name of the block item to place from inventory (e.g., 'cobblestone', 'oak_planks')"),
    },
    async ({ x, y, z: bz, blockName }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");
      const targetPos = new Vec3(x, y, bz);

      try {
        // Find the item in inventory
        const item = findInventoryItem(bot, blockName);
        if (!item) {
          return { content: [{ type: "text", text: `Item "${blockName}" not found in inventory.` }] };
        }

        // Navigate close enough
        const dist = bot.entity.position.distanceTo(targetPos);
        if (dist > 4.5) {
          await navigateNear(bot, { x, y, z: bz }, 3);
        }

        // Check target position is air
        const targetBlock = bot.blockAt(targetPos);
        if (targetBlock && targetBlock.name !== "air" && targetBlock.name !== "cave_air" && targetBlock.name !== "void_air") {
          return { content: [{ type: "text", text: `Position (${x}, ${y}, ${bz}) is occupied by ${targetBlock.displayName}. Dig it first.` }] };
        }

        // Find an adjacent solid block as placement reference
        let referenceBlock = null;
        let faceVector = null;
        for (const face of FACES) {
          const refPos = targetPos.offset(face.x, face.y, face.z);
          const block = bot.blockAt(refPos);
          if (block && block.boundingBox === "block") {
            referenceBlock = block;
            // Face vector points FROM reference TO target
            faceVector = new Vec3(-face.x, -face.y, -face.z);
            break;
          }
        }

        if (!referenceBlock || !faceVector) {
          return { content: [{ type: "text", text: `Cannot place block at (${x}, ${y}, ${bz}): no adjacent solid block found as reference.` }] };
        }

        // Equip the block item
        await bot.equip(item, "hand");

        // Place it
        await bot.placeBlock(referenceBlock, faceVector);
        return { content: [{ type: "text", text: `Placed ${item.displayName} at (${x}, ${y}, ${bz})` }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to place block: ${msg}` }] };
      }
    }
  );

  server.tool(
    "fill_area",
    "Fill a volume with blocks from inventory. Max 500 blocks per call.",
    {
      x1: z.number().describe("Start X"),
      y1: z.number().describe("Start Y"),
      z1: z.number().describe("Start Z"),
      x2: z.number().describe("End X"),
      y2: z.number().describe("End Y"),
      z2: z.number().describe("End Z"),
      blockName: z.string().describe("Block item name to place"),
    },
    async ({ x1, y1, z1, x2, y2, z2, blockName }) => {
      const bot = getBot();
      const { Vec3 } = await import("vec3");

      const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
      const minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
      const volume = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);

      if (volume > 500) {
        return { content: [{ type: "text", text: `Volume too large: ${volume} blocks (max 500). Break into smaller regions.` }] };
      }

      let placed = 0;
      let skipped = 0;
      let failed = 0;

      // Place from bottom-up so blocks have support
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          for (let bz = minZ; bz <= maxZ; bz++) {
            const targetPos = new Vec3(x, y, bz);

            // Check if position already has a block
            const existing = bot.blockAt(targetPos);
            if (existing && existing.name !== "air" && existing.name !== "cave_air" && existing.name !== "void_air") {
              skipped++;
              continue;
            }

            // Find the item
            const item = findInventoryItem(bot, blockName);
            if (!item) {
              return {
                content: [{
                  type: "text",
                  text: `Ran out of ${blockName} after placing ${placed} blocks. ${skipped} skipped (occupied), ${failed} failed.`,
                }],
              };
            }

            try {
              // Navigate if too far
              const dist = bot.entity.position.distanceTo(targetPos);
              if (dist > 4.5) {
                await navigateNear(bot, { x, y, z: bz }, 3);
              }

              // Find reference block
              let referenceBlock = null;
              let faceVector = null;
              for (const face of FACES) {
                const refPos = targetPos.offset(face.x, face.y, face.z);
                const block = bot.blockAt(refPos);
                if (block && block.boundingBox === "block") {
                  referenceBlock = block;
                  faceVector = new Vec3(-face.x, -face.y, -face.z);
                  break;
                }
              }

              if (!referenceBlock || !faceVector) {
                failed++;
                continue;
              }

              await bot.equip(item, "hand");
              await bot.placeBlock(referenceBlock, faceVector);
              placed++;

              // Small delay to avoid server kick
              await new Promise(r => setTimeout(r, 50));
            } catch {
              failed++;
            }
          }
        }
      }

      return {
        content: [{
          type: "text",
          text: `Fill complete: ${placed} placed, ${skipped} skipped (occupied), ${failed} failed.`,
        }],
      };
    }
  );
}
