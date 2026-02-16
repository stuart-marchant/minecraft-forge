/**
 * Checkpoint-based navigation system.
 *
 * Instead of blindly pathfinding and hoping for the best, this system:
 * 1. Analyzes the path BEFORE moving (using getPathTo)
 * 2. Classifies it as clear / partial / blocked
 * 3. Detects obstacles (doors, hostiles) and opportunities (items) along the path
 * 4. Navigates in segments: move to checkpoint → handle obstacle → recalculate → repeat
 *
 * This mirrors how a real game AI navigation manager works:
 * - Clear: move directly to target
 * - Partially blocked: move to checkpoint, deal with obstacle, continue
 * - Blocked: report impossible
 */

import { Bot } from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
const { goals } = pathfinderPkg;

// --- Types ---

interface Position {
  x: number;
  y: number;
  z: number;
}

interface Obstacle {
  type: "door" | "hostile";
  position: Position;
  name: string;
  entityId?: number;
}

interface Opportunity {
  type: "item";
  position: Position;
  name: string;
  entityId?: number;
}

export interface PathAnalysis {
  status: "clear" | "partial" | "blocked";
  waypoints: Position[];
  obstacles: Obstacle[];
  opportunities: Opportunity[];
}

export interface NavigationResult {
  success: boolean;
  message: string;
  actions: string[];
}

// --- Constants ---

const HOSTILE_MOBS = new Set([
  "zombie", "skeleton", "creeper", "spider", "cave_spider",
  "enderman", "witch", "blaze", "ghast", "slime", "magma_cube",
  "phantom", "drowned", "husk", "stray", "pillager", "vindicator",
  "ravager", "vex", "evoker", "warden", "piglin_brute",
  "zombified_piglin", "hoglin", "zoglin", "wither_skeleton",
]);

const OBSTACLE_SCAN_RADIUS = 3;
const ENDPOINT_SCAN_RADIUS = 5; // Larger radius for the end of partial paths
const ENEMY_SCAN_RADIUS = 8;
const ITEM_DETOUR_RADIUS = 6;

// --- Navigation Manager ---

export class NavigationManager {
  private Vec3: any = null;

  constructor(private bot: Bot) {}

  private async loadVec3() {
    if (!this.Vec3) {
      this.Vec3 = (await import("vec3")).Vec3;
    }
    return this.Vec3;
  }

  /**
   * Analyze the path to a goal WITHOUT moving the bot.
   * Returns path status, waypoints, and detected obstacles/opportunities.
   */
  async analyzePath(x: number, y: number, z: number): Promise<PathAnalysis> {
    const Vec3 = await this.loadVec3();
    const goal = new goals.GoalNear(x, y, z, 1);
    const movements = (this.bot.pathfinder as any).movements;

    const result = (this.bot.pathfinder as any).getPathTo(movements, goal);

    const waypoints: Position[] = (result.path || []).map((m: any) => ({
      x: Math.floor(m.x),
      y: Math.floor(m.y),
      z: Math.floor(m.z),
    }));

    let status: PathAnalysis["status"];
    if (result.status === "success") status = "clear";
    else if (result.status === "partial" || result.status === "timeout") status = "partial";
    else status = "blocked";

    const scanPoints = this.sampleWaypoints(waypoints);
    const obstacles = this.scanForObstacles(scanPoints, Vec3);
    const opportunities = this.scanForOpportunities(scanPoints, Vec3);

    return { status, waypoints, obstacles, opportunities };
  }

  /**
   * Navigate to a goal using checkpoint-based obstacle handling.
   * Automatically opens doors, fights hostiles, and collects items along the way.
   */
  async navigateTo(x: number, y: number, z: number): Promise<NavigationResult> {
    const Vec3 = await this.loadVec3();
    const targetPos = new Vec3(x, y, z);
    const actions: string[] = [];
    const startTime = Date.now();
    const maxIterations = 90;
    const totalTimeout = 120000;

    for (let iter = 0; iter < maxIterations; iter++) {
      if (Date.now() - startTime > totalTimeout) {
        return { success: false, message: "Navigation timed out", actions };
      }

      // Check arrival
      const dist = this.bot.entity.position.distanceTo(targetPos);
      if (dist <= 3) {
        return { success: true, message: this.posStr(), actions };
      }

      // Analyze from current position
      const analysis = await this.analyzePath(x, y, z);
      console.error(
        `[nav] iter=${iter + 1} status=${analysis.status} ` +
        `obstacles=${analysis.obstacles.length} opps=${analysis.opportunities.length} ` +
        `waypoints=${analysis.waypoints.length} dist=${dist.toFixed(1)}`
      );

      // Step 1: Handle obstacles first (doors, hostiles) regardless of path status
      if (analysis.obstacles.length > 0) {
        const obstacle = this.nearestTo(analysis.obstacles, this.bot.entity.position);
        console.error(
          `[nav] Handling ${obstacle.type}: ${obstacle.name} ` +
          `at (${obstacle.position.x}, ${obstacle.position.y}, ${obstacle.position.z})`
        );

        // Navigate toward the obstacle
        await this.moveTo(obstacle.position, 2);

        // Handle it
        if (obstacle.type === "door") {
          await this.openDoorAt(obstacle.position, Vec3);
          actions.push(`Opened ${obstacle.name}`);
          // Wait longer for block state to propagate to pathfinder
          await new Promise((r) => setTimeout(r, 1000));
        } else if (obstacle.type === "hostile") {
          await this.fightEntity(obstacle);
          actions.push(`Fought ${obstacle.name}`);
          await new Promise((r) => setTimeout(r, 300));
        }

        continue; // Recalculate from new position
      }

      // Step 2: Detour for opportunities on clear paths
      if (analysis.status === "clear" && analysis.opportunities.length > 0) {
        const opp = this.nearestTo(analysis.opportunities, this.bot.entity.position);
        console.error(`[nav] Detouring for ${opp.name} near path`);
        await this.moveTo(opp.position, 1);
        actions.push(`Collected ${opp.name}`);
        await new Promise((r) => setTimeout(r, 500));
        continue; // Recalculate
      }

      // Step 3: Navigate toward the goal (or as far as we can)
      // Don't trust getPathTo's "blocked" status absolutely — try moving and check progress.
      const prevDist = dist;
      if (analysis.status === "clear") {
        await this.moveTo({ x, y, z }, 1);
      } else if (analysis.waypoints.length > 0) {
        // Navigate to end of partial path
        const checkpoint = analysis.waypoints[analysis.waypoints.length - 1];
        await this.moveTo(checkpoint, 1);
      } else {
        // No waypoints at all — try navigating to the goal directly as last resort
        await this.moveTo({ x, y, z }, 1);
      }

      // Step 4: Check if we made progress
      const newDist = this.bot.entity.position.distanceTo(targetPos);
      if (newDist <= 3) {
        return { success: true, message: this.posStr(), actions };
      }
      if (newDist >= prevDist - 0.5) {
        return {
          success: false,
          message: `Stuck at ${this.posStr()} (${newDist.toFixed(1)} blocks away)`,
          actions,
        };
      }
      // Made progress — loop again
    }

    return { success: false, message: `Max iterations at ${this.posStr()}`, actions };
  }

  // --- Movement primitive ---

  private async moveTo(dest: Position, range: number, timeoutMs = 20000): Promise<void> {
    const goal = new goals.GoalNear(dest.x, dest.y, dest.z, range);

    // Door monitor: opens doors as the bot approaches them during travel
    const seen = new Set<string>();
    const monitor = setInterval(async () => {
      try {
        for (let dx = -3; dx <= 3; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -3; dz <= 3; dz++) {
              const pos = this.bot.entity.position.offset(dx, dy, dz).floored();
              const key = `${pos.x},${pos.y},${pos.z}`;
              if (seen.has(key)) continue;
              const block = this.bot.blockAt(pos);
              if (!block || !block.name.includes("door")) continue;
              const props = block.getProperties();
              if (
                (props.open === false || props.open === "false") &&
                (props.half === "lower" || props.half === undefined)
              ) {
                seen.add(key);
                console.error(`[nav] Monitor: opening door at ${key}`);
                await this.bot.activateBlock(block);
              }
            }
          }
        }
      } catch {
        /* ignore errors during monitor */
      }
    }, 500);

    let timer: ReturnType<typeof setTimeout>;
    try {
      await Promise.race([
        this.bot.pathfinder.goto(goal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            this.bot.pathfinder.stop();
            reject(new Error("Segment timed out"));
          }, timeoutMs);
        }),
      ]);
    } catch (err: any) {
      // Don't throw — the main loop checks distance after each segment
      console.error(`[nav] moveTo error: ${err.message}`);
    } finally {
      clearTimeout(timer!);
      clearInterval(monitor);
    }
  }

  // --- Obstacle handlers ---

  private async openDoorAt(pos: Position, Vec3: any): Promise<void> {
    const block = this.bot.blockAt(new Vec3(pos.x, pos.y, pos.z));
    if (!block || !block.name.includes("door")) return;
    const props = block.getProperties();
    if (props.open === false || props.open === "false") {
      await this.bot.activateBlock(block);
      await new Promise((r) => setTimeout(r, 300));
    }

    // Force walk through the door. prismarine-block reports the same
    // collision shapes for open and closed doors, so the bot's local
    // physics engine won't let it walk through normally. We set movement
    // controls directly — the server knows the door is open and will
    // accept the movement.
    const botPos = this.bot.entity.position;
    const doorCenter = new Vec3(pos.x + 0.5, pos.y, pos.z + 0.5);
    const pastDoor = doorCenter.offset(
      (doorCenter.x - botPos.x) * 2,
      0,
      (doorCenter.z - botPos.z) * 2
    );
    await this.bot.lookAt(pastDoor);
    this.bot.setControlState("forward", true);
    this.bot.setControlState("sprint", true);
    await new Promise((r) => setTimeout(r, 1500));
    this.bot.clearControlStates();
    await new Promise((r) => setTimeout(r, 300));
    console.error(`[nav] Forced walk through door, now at ${this.posStr()}`);
  }

  private async fightEntity(target: Obstacle): Promise<void> {
    if (!target.entityId) return;
    const entity = this.bot.entities[target.entityId];
    if (!entity || !entity.isValid) return;

    console.error(`[nav] Fighting ${target.name} (id: ${target.entityId})`);
    const pvp = (this.bot as any).pvp;
    if (pvp) {
      try {
        await Promise.race([
          pvp.attack(entity),
          new Promise<never>((_, reject) =>
            setTimeout(() => {
              pvp.stop();
              reject(new Error("Combat timed out"));
            }, 15000)
          ),
        ]);
      } catch {
        pvp.stop();
      }
    } else {
      this.bot.attack(entity);
    }
  }

  // --- Scanning ---

  private scanForObstacles(scanPoints: Position[], Vec3: any): Obstacle[] {
    const obstacles: Obstacle[] = [];
    const seenBlocks = new Set<string>();

    // Scan for doors near path waypoints
    for (let i = 0; i < scanPoints.length; i++) {
      const point = scanPoints[i];
      const isEndpoint = i === scanPoints.length - 1;
      const R = isEndpoint ? ENDPOINT_SCAN_RADIUS : OBSTACLE_SCAN_RADIUS;

      for (let dx = -R; dx <= R; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -R; dz <= R; dz++) {
            const bx = point.x + dx;
            const by = point.y + dy;
            const bz = point.z + dz;
            const key = `${bx},${by},${bz}`;
            if (seenBlocks.has(key)) continue;
            seenBlocks.add(key);

            try {
              const block = this.bot.blockAt(new Vec3(bx, by, bz));
              if (!block || !block.name.includes("door")) continue;
              const props = block.getProperties();
              const isClosed = props.open === false || props.open === "false";
              const isLower = props.half === "lower" || props.half === undefined;
              if (isClosed && isLower) {
                obstacles.push({
                  type: "door",
                  position: { x: bx, y: by, z: bz },
                  name: block.name,
                });
              }
            } catch {
              /* chunk not loaded */
            }
          }
        }
      }
    }

    // Scan for hostile mobs near path
    const seenEntities = new Set<number>();
    for (const entity of Object.values(this.bot.entities)) {
      if (!entity?.name || !HOSTILE_MOBS.has(entity.name)) continue;
      if (seenEntities.has(entity.id)) continue;

      for (const wp of scanPoints) {
        const d = Math.sqrt(
          (entity.position.x - wp.x) ** 2 +
          (entity.position.y - wp.y) ** 2 +
          (entity.position.z - wp.z) ** 2
        );
        if (d <= ENEMY_SCAN_RADIUS) {
          seenEntities.add(entity.id);
          obstacles.push({
            type: "hostile",
            position: {
              x: entity.position.x,
              y: entity.position.y,
              z: entity.position.z,
            },
            name: entity.name,
            entityId: entity.id,
          });
          break;
        }
      }
    }

    return obstacles;
  }

  private scanForOpportunities(scanPoints: Position[], Vec3: any): Opportunity[] {
    const opportunities: Opportunity[] = [];
    if (scanPoints.length === 0) return opportunities;

    const seenEntities = new Set<number>();
    for (const entity of Object.values(this.bot.entities)) {
      if (!entity || entity === this.bot.entity) continue;
      if (seenEntities.has(entity.id)) continue;

      // Detect dropped items (entity type name is "item" in mineflayer)
      const isItem =
        entity.name === "item" || (entity as any).objectType === "Item";
      if (!isItem) continue;

      for (const wp of scanPoints) {
        const d = Math.sqrt(
          (entity.position.x - wp.x) ** 2 +
          (entity.position.z - wp.z) ** 2
        );
        if (d <= ITEM_DETOUR_RADIUS) {
          seenEntities.add(entity.id);
          let itemName = "item";
          try {
            const dropped = (entity as any).getDroppedItem?.();
            if (dropped) itemName = dropped.name;
          } catch {
            /* fallback to generic name */
          }

          opportunities.push({
            type: "item",
            position: {
              x: entity.position.x,
              y: entity.position.y,
              z: entity.position.z,
            },
            name: itemName,
            entityId: entity.id,
          });
          break;
        }
      }
    }

    return opportunities;
  }

  // --- Utilities ---

  /** Sample every Nth waypoint plus first and last for efficient scanning. */
  private sampleWaypoints(waypoints: Position[], interval = 5): Position[] {
    if (waypoints.length === 0) return [];
    const sampled: Position[] = [waypoints[0]];
    for (let i = interval; i < waypoints.length - 1; i += interval) {
      sampled.push(waypoints[i]);
    }
    if (waypoints.length > 1) {
      sampled.push(waypoints[waypoints.length - 1]);
    }
    return sampled;
  }

  /** Find the item nearest to a reference position (XZ distance). */
  private nearestTo<T extends { position: Position }>(
    items: T[],
    from: Position
  ): T {
    let nearest = items[0];
    let minDist = Infinity;
    for (const item of items) {
      const d =
        (item.position.x - from.x) ** 2 + (item.position.z - from.z) ** 2;
      if (d < minDist) {
        minDist = d;
        nearest = item;
      }
    }
    return nearest;
  }

  private posStr(): string {
    const p = this.bot.entity.position;
    return `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
  }
}
