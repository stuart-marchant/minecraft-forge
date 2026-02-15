/**
 * Shared type definitions for minecraft-forge.
 */

/** Standard MCP tool return type */
export interface McpToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/** 3D position in Minecraft world */
export interface Position3D {
  x: number;
  y: number;
  z: number;
}

/** Block information */
export interface BlockInfo {
  name: string;
  type: number;
  position: Position3D;
  metadata: number;
  hardness: number;
  diggable: boolean;
}

/** Entity information */
export interface EntityInfo {
  id: number;
  name: string;
  type: string;
  position: Position3D;
  health?: number;
  distance: number;
}

/** Inventory item */
export interface InventoryItem {
  slot: number;
  name: string;
  count: number;
  displayName: string;
}

/** Modpack metadata (from packwiz pack.toml) */
export interface PackMetadata {
  name: string;
  version: string;
  mcVersion: string;
  loader: string;
  loaderVersion: string;
  directory: string;
}

/** Server status */
export interface ServerStatus {
  running: boolean;
  pid?: number;
  playerCount?: number;
  maxPlayers?: number;
  mcVersion?: string;
  uptime?: number;
}
