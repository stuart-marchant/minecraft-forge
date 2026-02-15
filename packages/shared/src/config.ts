/**
 * Workspace configuration.
 *
 * Reads config/workspace.toml to get project-level settings like
 * active pack, MC version targets, paths, etc.
 */

import fs from "node:fs/promises";
import path from "node:path";

export interface WorkspaceConfig {
  minecraft: {
    version: string;
    loader: string;
    serverJar?: string;
  };
  paths: {
    packsDir: string;
    modsDir: string;
    serverDir: string;
    playbooksDir: string;
  };
  activePack?: string;
}

const DEFAULT_CONFIG: WorkspaceConfig = {
  minecraft: {
    version: "1.21.4",
    loader: "fabric",
  },
  paths: {
    packsDir: "packs",
    modsDir: "mods",
    serverDir: "server",
    playbooksDir: "playbooks",
  },
};

/**
 * Load workspace config from workspace.toml, falling back to defaults.
 */
export async function loadWorkspaceConfig(workspaceRoot: string): Promise<WorkspaceConfig> {
  const configPath = path.join(workspaceRoot, "config", "workspace.toml");
  try {
    const content = await fs.readFile(configPath, "utf-8");
    // Dynamic import since @iarna/toml may not be available in shared package
    const TOML = await import("@iarna/toml");
    const parsed = TOML.parse(content) as any;
    return {
      minecraft: { ...DEFAULT_CONFIG.minecraft, ...parsed.minecraft },
      paths: { ...DEFAULT_CONFIG.paths, ...parsed.paths },
      activePack: parsed.active_pack,
    };
  } catch {
    console.error(`[config] No workspace.toml found, using defaults`);
    return DEFAULT_CONFIG;
  }
}
