# Project Proposal: Minecraft MCP + Modpack Ecosystem

**Project Name:** `minecraft-forge` (working title)
**Author:** Stuart (Tech Lead, Ludia) + Claude
**Date:** February 14, 2026
**Status:** Draft Proposal

---

## Executive Summary

Build a two-sided Minecraft ecosystem:

1. **In-Game Agent** — An MCP server that lets Claude Code control a bot player inside Minecraft (movement, building, combat, inventory, chat)
2. **Out-of-Game Tooling** — An MCP server that lets Claude Code manage modpacks, server configuration, and mod development outside the game

Together these form a unified workspace where Claude Code can play Minecraft, modify the game, create mods, assemble modpacks, and manage server infrastructure — all from the terminal.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│                   Claude Code CLI                    │
│                (MCP Client / Host)                   │
└──────────┬──────────────────┬───────────────────────┘
           │                  │
    ┌──────▼──────┐    ┌──────▼──────────────┐
    │  In-Game    │    │  Out-of-Game         │
    │  MCP Server │    │  MCP Server          │
    │  (Node/TS)  │    │  (Node/TS)           │
    └──────┬──────┘    └──┬─────┬─────┬───────┘
           │              │     │     │
    ┌──────▼──────┐   ┌──▼──┐ ┌▼───┐ ┌▼──────────┐
    │  Mineflayer │   │pack-│ │srv │ │ mod-dev    │
    │  Bot        │   │wiz  │ │cfg │ │ scaffold   │
    │  (in-game)  │   │CLI  │ │mgr │ │ (Fabric)   │
    └──────┬──────┘   └─────┘ └────┘ └────────────┘
           │
    ┌──────▼──────┐
    │  Minecraft  │
    │  Server     │
    │  (Fabric)   │
    └─────────────┘
```

---

## Part 1: In-Game MCP Server

### Purpose

Allow Claude Code to join a Minecraft server as a bot player and interact with the world through natural language commands translated into game actions.

### Build vs. Buy Analysis

| Component | Recommendation | Rationale |
|-----------|---------------|-----------|
| **Mineflayer** (bot framework) | **USE AS-IS** | 4.34.0, 167 dependents, supports MC 1.8–1.21.11, massive plugin ecosystem. Node.js/TS. Battle-tested. No reason to rewrite. |
| **yuniko-software/minecraft-mcp-server** | **FORK & EXTEND** | 411 stars, 177 commits, 6 contributors, Apache-2.0, TypeScript. Clean architecture. Good foundation but limited tool set (no crafting, no chest interaction, no combat AI, no pathfinding integration). Fork, extend with missing tools, and adapt for Claude Code (stdio transport). |
| **MCP SDK** | **USE AS-IS** | `@modelcontextprotocol/sdk` — the official TypeScript SDK. No reason to roll our own protocol layer. |
| **Mineflayer plugins** | **USE AS-IS** | `mineflayer-pathfinder`, `mineflayer-pvp`, `mineflayer-auto-eat`, `mineflayer-collectblock` — mature, well-maintained plugins. Cherry-pick what we need. |

### Decision: Fork yuniko + Extend

The yuniko MCP server is the best starting point. It already has:
- MCP protocol wired up via `@modelcontextprotocol/sdk`
- Mineflayer bot lifecycle management
- Basic tools: movement, block placement/digging, inventory listing, chat, entity finding
- TypeScript with proper build pipeline
- CI via GitHub Actions

**What's missing that we'd add:**
- **Crafting** — craft items from inventory
- **Chest/container interaction** — open, read, deposit, withdraw
- **Combat** — attack entities, equip armor, use shields
- **Pathfinding** — navigate complex terrain (via mineflayer-pathfinder)
- **World observation** — scan area for blocks/entities in radius, biome detection
- **Screenshot/minimap** — capture bot's POV via prismarine-viewer (optional, for visual feedback)
- **Playbook system** — similar to JWA playbooks, define multi-step action sequences as reusable templates
- **Server commands** — if op, execute `/give`, `/time`, `/weather`, `/gamemode`

### In-Game MCP Tools (Proposed)

```
── Movement ──────────────────────────
  get_position          → {x, y, z, yaw, pitch}
  move_to               → pathfind to coordinates
  look_at               → orient camera
  jump / fly_to         → vertical movement

── Building ──────────────────────────
  place_block           → place at coordinates
  dig_block             → break block
  get_block_info        → block type, metadata
  find_blocks           → scan radius for block type
  fill_area             → place blocks in volume

── Inventory & Crafting ──────────────
  list_inventory        → all items + counts
  equip_item            → equip to hand/armor slot
  craft_item            → craft recipe from inventory
  drop_item             → drop items

── Containers ────────────────────────
  open_container        → open chest/furnace at pos
  read_container        → list container contents
  transfer_items        → move items between inv/container
  close_container       → close current GUI

── Combat ────────────────────────────
  attack_entity         → melee attack nearest entity
  use_item              → right-click (eat, shoot, throw)
  find_entities         → scan for entities by type/name

── Communication ─────────────────────
  send_chat             → send chat message
  read_chat             → recent chat history
  read_sign             → read sign text at position

── World State ───────────────────────
  get_time              → in-game time
  get_weather           → weather state
  get_biome             → biome at position
  scan_area             → blocks + entities in radius

── Server (if OP) ────────────────────
  run_command           → execute arbitrary /command
  
── Playbooks ─────────────────────────
  run_playbook          → execute named multi-step sequence
  list_playbooks        → available playbook definitions
```

### Tech Stack (In-Game)

- **Language:** TypeScript (Node.js)
- **Bot:** Mineflayer 4.x
- **MCP:** `@modelcontextprotocol/sdk` (stdio transport for Claude Code)
- **Plugins:** mineflayer-pathfinder, mineflayer-pvp, mineflayer-collectblock, mineflayer-auto-eat
- **Build:** tsup or tsc
- **Target MC version:** 1.21.x (Fabric server)

---

## Part 2: Out-of-Game MCP Server

### Purpose

Allow Claude Code to manage the entire Minecraft modding/server ecosystem from outside the game: create modpacks, add/remove/configure mods, manage server properties, scaffold new Fabric mods, and build/deploy.

### Build vs. Buy Analysis

| Component | Recommendation | Rationale |
|-----------|---------------|-----------|
| **packwiz** | **USE AS-IS (via CLI wrapper)** | 782 stars, 382 commits, 26 contributors, MIT, Go. Git-friendly TOML format. Supports CurseForge + Modrinth. Industry standard for CLI modpack management. Call via `child_process.exec`. |
| **Fabric mod template** | **USE AS-IS** | Official Fabric template generator. Gradle + Java 21. Well-documented. |
| **Modrinth API** | **USE AS-IS** | REST API for searching/downloading mods. Well-documented, rate-limited but generous. |
| **CurseForge API** | **USE AS-IS** | REST API (requires API key). Standard mod source. |
| **Server config management** | **BUILD CUSTOM** | `server.properties`, `fabric-server-launcher.properties`, mod configs — these are just file I/O. No existing tool wraps this in MCP. Straightforward to build. |
| **Mod scaffolding** | **BUILD CUSTOM** | Template-based Fabric mod project generation. Uses the official template but we add our own conventions and CLAUDE.md for handoff. |

### Decision: Build Custom MCP Server, Wrap packwiz + APIs

This server is a new build, but it's mostly orchestrating existing tools:

1. **packwiz CLI wrapper** — `packwiz init`, `packwiz install`, `packwiz export`, etc. via child_process
2. **Modrinth/CurseForge API client** — search, browse, get mod details, check compatibility
3. **File manager** — read/write server.properties, mod configs (TOML/JSON/YAML), whitelists
4. **Fabric project scaffolder** — generate new mod projects from template
5. **Build runner** — invoke `./gradlew build` for mod compilation, `packwiz refresh` for pack updates

### Out-of-Game MCP Tools (Proposed)

```
── Modpack Management (packwiz) ──────
  pack_init             → create new modpack (MC version, loader, name)
  pack_list_mods        → list all mods in current pack
  pack_add_mod          → add mod from CurseForge/Modrinth by slug
  pack_remove_mod       → remove mod from pack
  pack_update_mods      → check for and apply updates
  pack_export           → export to CurseForge/Modrinth zip
  pack_validate         → check for conflicts/missing deps

── Mod Discovery ─────────────────────
  search_mods           → search Modrinth + CurseForge
  get_mod_details       → full info: deps, versions, compatibility
  check_compatibility   → can mod X work with pack Y?
  browse_categories     → list mod categories (tech, magic, QoL, etc.)

── Server Management ─────────────────
  read_server_config    → parse server.properties
  write_server_config   → update server.properties key/value
  read_mod_config       → read mod-specific config file
  write_mod_config      → update mod config values
  list_mod_configs      → enumerate all config files
  manage_whitelist      → add/remove players
  manage_ops            → add/remove operators
  get_server_status     → is server running, player count, etc.

── Mod Development (Fabric) ──────────
  scaffold_mod          → generate new Fabric mod project
  build_mod             → run Gradle build, return .jar path
  install_mod_local     → copy built .jar into server mods/
  read_mod_source       → read Java source files
  write_mod_source      → write/update Java source files

── Pack Collection Management ────────
  list_packs            → list all modpacks in the collection
  create_pack           → create new pack in collection
  clone_pack            → duplicate existing pack as starting point
  diff_packs            → compare mod lists between two packs
  set_active_pack       → switch which pack the server is running

── Server Lifecycle ──────────────────
  start_server          → launch Minecraft server process
  stop_server           → graceful shutdown
  restart_server        → stop + start
  tail_server_log       → read recent server log output
  backup_world          → zip current world save
  restore_world         → restore from backup
```

### Tech Stack (Out-of-Game)

- **Language:** TypeScript (Node.js)
- **MCP:** `@modelcontextprotocol/sdk` (stdio transport)
- **Modpack mgmt:** packwiz (Go binary, called via child_process)
- **Mod search:** Modrinth API v2 (REST, no key needed) + CurseForge API (REST, API key)
- **File I/O:** Node fs for configs (TOML via `@iarna/toml`, YAML via `js-yaml`, properties via `properties-parser`)
- **Build:** Gradle wrapper for Fabric mods (invoked via child_process)
- **Server mgmt:** child_process for server lifecycle, tail -f for logs

---

## Project Structure

```
minecraft-forge/
├── README.md
├── CLAUDE.md                          # Claude Code project instructions
├── package.json                       # Monorepo root
├── tsconfig.base.json
│
├── packages/
│   ├── mcp-ingame/                    # In-Game MCP Server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts               # Entry point, MCP server setup
│   │   │   ├── bot.ts                  # Mineflayer bot lifecycle
│   │   │   ├── tools/
│   │   │   │   ├── movement.ts
│   │   │   │   ├── building.ts
│   │   │   │   ├── inventory.ts
│   │   │   │   ├── containers.ts
│   │   │   │   ├── combat.ts
│   │   │   │   ├── communication.ts
│   │   │   │   ├── world.ts
│   │   │   │   ├── server-commands.ts
│   │   │   │   └── playbooks.ts
│   │   │   └── playbooks/             # Playbook YAML definitions
│   │   │       ├── build-shelter.yml
│   │   │       ├── gather-wood.yml
│   │   │       └── mine-diamonds.yml
│   │   └── CLAUDE.md
│   │
│   ├── mcp-outgame/                   # Out-of-Game MCP Server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts               # Entry point, MCP server setup
│   │   │   ├── tools/
│   │   │   │   ├── packwiz.ts          # packwiz CLI wrapper
│   │   │   │   ├── mod-discovery.ts    # Modrinth + CurseForge search
│   │   │   │   ├── server-config.ts    # server.properties + mod configs
│   │   │   │   ├── mod-dev.ts          # Fabric mod scaffolding + builds
│   │   │   │   ├── pack-collection.ts  # Multi-pack management
│   │   │   │   └── server-lifecycle.ts # Start/stop/restart/logs
│   │   │   ├── apis/
│   │   │   │   ├── modrinth.ts         # Modrinth API v2 client
│   │   │   │   └── curseforge.ts       # CurseForge API client
│   │   │   └── templates/
│   │   │       └── fabric-mod/         # Mod scaffolding template
│   │   └── CLAUDE.md
│   │
│   └── shared/                        # Shared types and utilities
│       ├── package.json
│       ├── src/
│       │   ├── types.ts
│       │   └── config.ts               # Workspace config (paths, etc.)
│       └── tsconfig.json
│
├── packs/                             # Modpack collection (packwiz managed)
│   ├── kitchen-sink/                  # "Kitchen sink" pack
│   │   ├── pack.toml
│   │   ├── index.toml
│   │   └── mods/                      # TOML metadata, not JARs
│   │       ├── sodium.pw.toml
│   │       ├── create.pw.toml
│   │       └── ...
│   ├── tech-progression/              # Tech-focused expert pack
│   │   ├── pack.toml
│   │   └── ...
│   └── magic-adventure/               # Magic & exploration pack
│       ├── pack.toml
│       └── ...
│
├── mods/                              # Custom Fabric mods (source)
│   └── my-first-mod/
│       ├── build.gradle
│       ├── src/main/java/...
│       └── CLAUDE.md
│
├── server/                            # Minecraft server runtime
│   ├── server.properties
│   ├── whitelist.json
│   ├── ops.json
│   ├── mods/                          # Active mod JARs (symlinked from pack)
│   └── world/                         # World save data
│
└── config/                            # Project-level config
    ├── workspace.toml                 # Paths, MC version, active pack, etc.
    └── claude-code-mcp.json           # MCP server registration for Claude Code
```

---

## Claude Code MCP Configuration

```json
{
  "mcpServers": {
    "minecraft-ingame": {
      "command": "node",
      "args": ["packages/mcp-ingame/dist/index.js"],
      "env": {
        "MC_HOST": "localhost",
        "MC_PORT": "25565",
        "MC_USERNAME": "ClaudeBot",
        "MC_AUTH": "offline"
      }
    },
    "minecraft-outgame": {
      "command": "node",
      "args": ["packages/mcp-outgame/dist/index.js"],
      "env": {
        "WORKSPACE_ROOT": "/path/to/minecraft-forge",
        "PACKWIZ_BIN": "packwiz",
        "MODRINTH_API": "https://api.modrinth.com/v2",
        "CURSEFORGE_API_KEY": "..."
      }
    }
  }
}
```

---

## Phased Implementation Plan

### Phase 1: Foundation (Week 1–2)

**Goal:** Bot joins server, basic interaction works via Claude Code.

- [ ] Monorepo setup (package.json workspaces, tsconfig, build pipeline)
- [ ] Fork yuniko MCP server code into `mcp-ingame`
- [ ] Adapt transport from HTTP to stdio (Claude Code uses stdio, not HTTP)
- [ ] Verify: Claude Code can make bot join local Fabric server
- [ ] Verify: Basic movement, chat, block placement work
- [ ] Write CLAUDE.md with project conventions

### Phase 2: In-Game Enhancement (Week 2–3)

**Goal:** Bot is fully capable: crafting, pathfinding, containers, combat.

- [ ] Integrate mineflayer-pathfinder for intelligent navigation
- [ ] Add crafting tools (recipe lookup, craft from inventory)
- [ ] Add container tools (chest open/read/transfer)
- [ ] Add combat tools (attack, equip armor, use items)
- [ ] Add world scanning (block/entity search in radius)
- [ ] Add playbook system (YAML-defined multi-step sequences)

### Phase 3: Out-of-Game Foundation (Week 3–4)

**Goal:** Claude Code can create and manage modpacks.

- [ ] Build `mcp-outgame` MCP server skeleton
- [ ] Implement packwiz CLI wrapper (init, install, remove, export)
- [ ] Implement Modrinth API client (search, details, versions)
- [ ] Implement server.properties reader/writer
- [ ] Verify: Claude Code can create a new modpack, add mods, export

### Phase 4: Mod Development (Week 4–5)

**Goal:** Claude Code can scaffold, code, build, and install custom Fabric mods.

- [ ] Build Fabric mod scaffolder from template
- [ ] Build Gradle build runner (invoke, capture output, return .jar path)
- [ ] Install-to-server tool (copy .jar to mods/)
- [ ] Wire up mcmodding-mcp docs for Claude Code context
- [ ] Verify: Claude Code can create a mod, build it, install it, test in-game

### Phase 5: Server Lifecycle & Collection (Week 5–6)

**Goal:** Full server management and multi-pack support.

- [ ] Server start/stop/restart via child_process
- [ ] Log tailing (last N lines, or follow mode)
- [ ] World backup/restore
- [ ] Multi-pack collection management (list, switch active, clone, diff)
- [ ] CurseForge API integration (search + install)

### Phase 6: Polish & Playbooks (Week 6+)

**Goal:** Production-quality experience.

- [ ] Comprehensive error handling and recovery
- [ ] Playbook library (common tasks: build house, mine, farm, explore)
- [ ] Pack templates (starter configs for tech, magic, kitchen-sink, skyblock)
- [ ] Documentation and examples
- [ ] Optional: prismarine-viewer integration for visual bot POV

---

## Key Technical Decisions

### Why Mineflayer over Fabric Server Mod for In-Game?

| Factor | Mineflayer (Node.js bot) | Fabric Mod (Java, in-process) |
|--------|--------------------------|-------------------------------|
| Language | TypeScript — matches your MCP experience | Java — matches your game dev experience |
| Coupling | External, connects like a player | Embedded in server process |
| Crash isolation | Bot crash ≠ server crash | Mod crash can take down server |
| Hot reload | Restart bot independently | Requires server restart |
| MCP integration | Native Node.js, trivial | Need JVM-to-stdio bridge |
| MC version support | 1.8–1.21.11 automatically | Must recompile per version |
| Limitation | Can only do what a player can do | Full server API access |

**Recommendation:** Start with Mineflayer. It's safer, faster to iterate, and perfectly suited for Claude Code's stdio-based MCP. The Fabric mod approach can be a Phase 7 addition for deeper server-side integration if needed.

### Why packwiz over FTB App?

- **packwiz is CLI-first** — perfect for Claude Code automation
- **Git-friendly TOML** — version control your modpacks like code
- **No GUI dependency** — FTB App is a desktop GUI, not automatable
- **Export to both CurseForge and Modrinth** — maximum distribution flexibility
- **MIT license** — no restrictions

### Why Monorepo?

Two MCP servers + shared code + modpacks + mods + server config all in one repo. Easier for Claude Code to navigate context, easier to keep types in sync, single CLAUDE.md for project-wide conventions.

---

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Mineflayer version lag vs MC updates | Medium | Medium | Pin MC version; Mineflayer community is responsive (usually weeks) |
| packwiz no formal releases | Low | Low | Install from GitHub Actions artifacts or `go install`; the tool is stable |
| CurseForge API key requirement | Low | Low | Free API key available; Modrinth is the primary source anyway |
| Mod compatibility conflicts | High | Medium | packwiz validation + test server before committing pack changes |
| Server management on Mac | Low | Low | Fabric server runs fine on macOS; Java 21 available via Homebrew |

---

## Prerequisites

- **Node.js 20+** (already have for other MCP work)
- **Java 21** (for Minecraft server + Fabric mod compilation)
- **Go 1.24+** (for packwiz installation — `go install github.com/packwiz/packwiz@latest`)
- **Minecraft Java Edition** (for client testing)
- **Claude Code** with MCP support

---

## Deliverables

1. **`mcp-ingame`** — In-game MCP server (TypeScript, stdio transport)
2. **`mcp-outgame`** — Out-of-game MCP server (TypeScript, stdio transport)
3. **Starter modpack collection** — 2–3 themed packs managed by packwiz
4. **Fabric mod template** — Ready-to-use scaffolding with CLAUDE.md
5. **CLAUDE.md** — Comprehensive Claude Code handoff document
6. **Documentation** — Setup guide, usage examples, playbook authoring guide

---

## Next Steps

1. ✅ Stuart reviews this proposal
2. ✅ Agree on scope and phasing
3. 🔲 Generate CLAUDE.md handoff document for Claude Code
4. 🔲 Claude Code executes Phase 1
