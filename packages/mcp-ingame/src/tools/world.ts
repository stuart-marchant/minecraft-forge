/**
 * World information tools.
 *
 * Read-only tools for querying time, weather, biome, and scanning the area.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBot } from "../bot.js";

export function registerWorldTools(server: McpServer): void {
  server.tool(
    "get_time",
    "Get the current in-game time (day/night cycle)",
    {},
    async () => {
      const bot = getBot();
      const ticks = bot.time.timeOfDay;
      const isDay = bot.time.isDay;

      // Convert ticks to approximate HH:MM (0 ticks = 6:00 AM)
      const totalMinutes = ((ticks / 1000) * 60 + 360) % 1440;
      const hours = Math.floor(totalMinutes / 60);
      const minutes = Math.floor(totalMinutes % 60);
      const timeStr = `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}`;

      const result = {
        ticks,
        time: timeStr,
        isDay,
        phase: isDay ? "day" : "night",
        age: bot.time.age,
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    "get_weather",
    "Get the current weather conditions",
    {},
    async () => {
      const bot = getBot();
      const result = {
        isRaining: bot.isRaining,
        thunderState: bot.thunderState,
        rainState: bot.rainState,
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    "get_biome",
    "Get the biome at a position (defaults to bot's position)",
    {
      x: z.number().optional().describe("X coordinate (default: bot position)"),
      y: z.number().optional().describe("Y coordinate (default: bot position)"),
      z: z.number().optional().describe("Z coordinate (default: bot position)"),
    },
    async ({ x, y, z: targetZ }) => {
      const bot = getBot();
      const pos = bot.entity.position;
      const bx = x ?? Math.floor(pos.x);
      const by = y ?? Math.floor(pos.y);
      const bz = targetZ ?? Math.floor(pos.z);

      try {
        const block = bot.blockAt(
          (await import("vec3")).default(bx, by, bz)
        );
        if (!block) {
          return { content: [{ type: "text", text: `No block data at (${bx}, ${by}, ${bz}) — chunk not loaded` }] };
        }
        const biome = block.biome;
        const result = {
          position: { x: bx, y: by, z: bz },
          biome: {
            name: biome.name,
            displayName: biome.displayName ?? biome.name,
            rainfall: biome.rainfall,
            temperature: biome.temperature,
          },
        };
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Failed to get biome: ${msg}` }] };
      }
    }
  );

  server.tool(
    "scan_area",
    "Scan the area for entities and/or blocks within a radius",
    {
      radius: z.number().min(1).max(128).default(32).describe("Search radius in blocks (default: 32)"),
      entityType: z.string().optional().describe("Filter entities by type (e.g., 'mob', 'player', 'item') or name (e.g., 'cow', 'zombie')"),
      blockName: z.string().optional().describe("Block name to search for (e.g., 'diamond_ore', 'chest')"),
      maxResults: z.number().min(1).max(100).default(20).describe("Maximum results to return (default: 20)"),
    },
    async ({ radius, entityType, blockName, maxResults }) => {
      const bot = getBot();
      const result: { entities?: any[]; blocks?: any[] } = {};

      // Scan entities
      if (!blockName || entityType) {
        const entities = Object.values(bot.entities)
          .filter(e => {
            if (e === bot.entity) return false;
            const dist = e.position.distanceTo(bot.entity.position);
            if (dist > radius) return false;
            if (entityType) {
              const filter = entityType.toLowerCase();
              const nameMatch = e.name?.toLowerCase().includes(filter);
              const typeMatch = e.type?.toLowerCase() === filter;
              const displayMatch = (e.displayName ?? e.name ?? "").toLowerCase().includes(filter);
              return nameMatch || typeMatch || displayMatch;
            }
            return true;
          })
          .sort((a, b) =>
            a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position)
          )
          .slice(0, maxResults)
          .map(e => ({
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
        result.entities = entities;
      }

      // Scan blocks
      if (blockName) {
        try {
          const blockId = (bot.registry as any).blocksByName[blockName]?.id;
          if (blockId === undefined) {
            return { content: [{ type: "text", text: `Unknown block name: "${blockName}"` }] };
          }
          const positions = bot.findBlocks({
            matching: blockId,
            maxDistance: radius,
            count: maxResults,
          });
          result.blocks = positions.map(p => ({
            x: p.x,
            y: p.y,
            z: p.z,
            distance: Math.round(p.distanceTo(bot.entity.position) * 10) / 10,
          }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return { content: [{ type: "text", text: `Block scan failed: ${msg}` }] };
        }
      }

      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
