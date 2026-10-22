# CLAUDE.md — Minecraft Forge Project

## Project Overview

This is a two-sided Minecraft ecosystem managed as a TypeScript monorepo:

1. **`mcp-ingame`** — An MCP server (stdio transport) that controls a Mineflayer bot inside a Minecraft Java server. Claude Code uses this to play the game: move, build, craft, fight, explore, chat.
2. **`mcp-outgame`** — An MCP server (stdio transport) that manages modpacks, server config, mod development, and server lifecycle outside the game. Claude Code uses this to create/modify modpacks via packwiz, search mods on Modrinth/CurseForge, scaffold Fabric mods, and manage the Minecraft server process.

Both servers are registered in Claude Code's MCP config so they can be used together — e.g., "add the Create mod to my tech pack, restart the server, then go check it out in-game."

## Architecture

```
Claude Code CLI (MCP Client)
    ├── mcp-ingame (stdio)  →  Mineflayer Bot  →  Minecraft Server (Fabric)
    └── mcp-outgame (stdio) →  packwiz CLI / Modrinth API / file I/O / Gradle
```

Both MCP servers use `@modelcontextprotocol/sdk` with **stdio transport** (not HTTP). Claude Code spawns them as child processes.

## Tech Stack

- **Language:** TypeScript (strict mode, ES2022 target)
- **Runtime:** Node.js 22.23.4+ / 24.22.1+ / 26.12.1+ (Brotli CVE-2026-111497 + eMudhra CA fixes)
- **Package manager:** npm workspaces (monorepo)
- **Build:** tsup (fast, zero-config bundler for TypeScript)
- **MCP SDK:** `@modelcontextprotocol/sdk` (latest)
- **In-game bot:** `mineflayer` 4.x + plugins (pathfinder, pvp, collectblock, auto-eat)
- **Modpack management:** `packwiz` CLI (Go binary, called via child_process)
- **Mod search APIs:** Modrinth v2 (REST, no key) + CurseForge (REST, API key)
- **Config parsing:** `@iarna/toml`, `js-yaml`, `properties-parser`
- **Target Minecraft:** 1.21.x, Fabric loader

## Conventions

### Code Style
- Use TypeScript strict mode everywhere
- Prefer `async/await` over callbacks
- Use Zod for MCP tool input validation
- One tool per function, exported from tool-specific files
- Group tools by domain (movement.ts, building.ts, inventory.ts, etc.)
- Use descriptive tool names with underscores: `get_position`, `place_block`, `search_mods`
- Error handling: always catch and return meaningful error messages to MCP, never let exceptions crash the server
- Logging: use `console.error` for debug logs (stderr), never `console.log` (stdout is the MCP transport)

### MCP Server Pattern
Each MCP server follows this structure:
```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({
  name: "minecraft-ingame", // or "minecraft-outgame"
  version: "0.1.0",
});

// Register tools
server.tool("tool_name", "Description", { /* Zod schema */ }, async (args) => {
  // Implementation
  return { content: [{ type: "text", text: JSON.stringify(result) }] };
});

// Connect
const transport = new StdioServerTransport();
await server.connect(transport);
```

### File Organization
- `src/index.ts` — Server entry point, imports and registers all tools
- `src/tools/*.ts` — Tool implementations grouped by domain
- `src/bot.ts` (ingame only) — Mineflayer bot lifecycle (connect, disconnect, reconnect)
- `src/apis/*.ts` (outgame only) — API clients for Modrinth, CurseForge
- Each tool file exports a `register(server, context)` function that registers its tools

### Git
- Do NOT commit node_modules, dist, .jar files, or world saves
- DO commit packwiz TOML metadata (packs/**/*)
- DO commit playbook YAML definitions
- DO commit Fabric mod source code

## Project Structure

```
minecraft-forge/
├── CLAUDE.md                          ← You are here
├── package.json                       ← Monorepo root (npm workspaces)
├── tsconfig.base.json                 ← Shared TS config
├── packages/
│   ├── mcp-ingame/                    ← In-Game MCP Server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts               ← Entry point
│   │       ├── bot.ts                 ← Mineflayer lifecycle
│   │       └── tools/
│   │           ├── movement.ts
│   │           ├── building.ts
│   │           ├── inventory.ts
│   │           ├── containers.ts
│   │           ├── combat.ts
│   │           ├── communication.ts
│   │           ├── world.ts
│   │           ├── server-commands.ts
│   │           └── playbooks.ts
│   ├── mcp-outgame/                   ← Out-of-Game MCP Server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts
│   │       ├── tools/
│   │       │   ├── packwiz.ts
│   │       │   ├── mod-discovery.ts
│   │       │   ├── server-config.ts
│   │       │   ├── mod-dev.ts
│   │       │   ├── pack-collection.ts
│   │       │   └── server-lifecycle.ts
│   │       ├── apis/
│   │       │   ├── modrinth.ts
│   │       │   └── curseforge.ts
│   │       └── templates/
│   │           └── fabric-mod/
│   └── shared/                        ← Shared types
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── types.ts
│           └── config.ts
├── packs/                             ← packwiz-managed modpacks
├── mods/                              ← Custom Fabric mod source code
├── server/                            ← MC server runtime (gitignored: world/, *.jar)
├── playbooks/                         ← YAML playbook definitions
└── config/
    ├── workspace.toml                 ← Project-level settings
    └── claude-code-mcp.json           ← MCP registration for Claude Code
```

## Implementation Phases

### Phase 1: Foundation (START HERE)

Goal: Bot joins a local Fabric server. Claude Code can make it move and chat.

Steps:
1. Run `npm install` at monorepo root to bootstrap workspaces
2. In `packages/mcp-ingame`:
   a. Install deps: `mineflayer`, `@modelcontextprotocol/sdk`, `zod`, `tsup`
   b. Implement `src/bot.ts`:
      - Export a `createBot(options)` function that creates a Mineflayer bot
      - Handle connect/disconnect/error/kicked events
      - Expose the bot instance for tools to use
      - Bot options come from env vars: MC_HOST, MC_PORT, MC_USERNAME, MC_AUTH
   c. Implement `src/tools/movement.ts`:
      - `get_position` → returns {x, y, z, yaw, pitch}
      - `move_to` → pathfinds to {x, y, z} (use mineflayer-pathfinder)
      - `look_at` → orients the bot's camera to {x, y, z}
      - `jump` → single jump
   d. Implement `src/tools/communication.ts`:
      - `send_chat` → sends a chat message
      - `read_chat` → returns recent chat messages (keep a ring buffer of last 50)
   e. Implement `src/index.ts`:
      - Create McpServer with stdio transport
      - Initialize bot on startup
      - Register movement + communication tools
      - Handle graceful shutdown (bot.quit on SIGINT/SIGTERM)
   f. Add build script: `tsup src/index.ts --format esm --dts`
   g. Test: Build, register in Claude Code MCP config, verify bot joins and responds

3. Verify end-to-end:
   - Start a local Fabric server (or singleplayer Open to LAN)
   - Claude Code connects via MCP
   - `get_position` returns coordinates
   - `send_chat` sends a message visible in-game
   - `move_to` moves the bot

### Phase 2: In-Game Enhancement

Goal: Full bot capabilities.

1. `src/tools/building.ts`:
   - `place_block` → place block at {x, y, z} from inventory
   - `dig_block` → break block at {x, y, z}
   - `get_block_info` → returns block type/metadata at position
   - `find_blocks` → scan radius for block type, return array of positions
   - `fill_area` → place blocks in a volume (iterate place_block)

2. `src/tools/inventory.ts`:
   - `list_inventory` → all items with slot, name, count
   - `equip_item` → equip to hand/armor slot
   - `craft_item` → craft recipe (use bot.recipesFor + bot.craft)
   - `drop_item` → drop items from inventory

3. `src/tools/containers.ts`:
   - `open_container` → open chest/furnace at position
   - `read_container` → list container contents
   - `transfer_items` → move items between inventory and container
   - `close_container` → close current window

4. `src/tools/combat.ts`:
   - `attack_entity` → melee attack nearest matching entity
   - `use_item` → right-click active item (eat, shoot bow, throw)
   - `find_entities` → scan for entities by type/name in radius

5. `src/tools/world.ts`:
   - `get_time` → in-game time (day/night cycle)
   - `get_weather` → current weather
   - `get_biome` → biome at position
   - `scan_area` → combined block + entity scan in radius

6. `src/tools/server-commands.ts` (requires OP):
   - `run_command` → execute arbitrary /command string

7. `src/tools/playbooks.ts`:
   - `run_playbook` → execute named YAML playbook
   - `list_playbooks` → enumerate available playbooks
   - Playbook format: YAML with steps that reference tool names + args

### Phase 3: Out-of-Game Foundation

Goal: Claude Code can create and manage modpacks.

1. In `packages/mcp-outgame`:
   a. Install deps: `@modelcontextprotocol/sdk`, `zod`, `@iarna/toml`, `js-yaml`, `tsup`
   b. Implement `src/tools/packwiz.ts`:
      - `pack_init` → `packwiz init --name X --mc-version Y --fabric-latest`
      - `pack_list_mods` → parse index.toml or `packwiz list`
      - `pack_add_mod` → `packwiz modrinth install <slug>` or `packwiz curseforge install <slug>`
      - `pack_remove_mod` → `packwiz remove <slug>`
      - `pack_update_mods` → `packwiz update --all`
      - `pack_export` → `packwiz modrinth export` or `packwiz curseforge export`
      - `pack_validate` → `packwiz refresh` and check for errors
      - All commands execute in the appropriate packs/<name>/ directory

   c. Implement `src/apis/modrinth.ts`:
      - `searchMods(query, filters)` → GET /v2/search
      - `getModDetails(slug)` → GET /v2/project/{slug}
      - `getVersions(slug, mcVersion, loader)` → GET /v2/project/{slug}/version
      - Rate limiting: respect X-Ratelimit headers

   d. Implement `src/tools/mod-discovery.ts`:
      - `search_mods` → search Modrinth (and optionally CurseForge)
      - `get_mod_details` → full mod info including dependencies
      - `check_compatibility` → can this mod work with this MC version + loader?
      - `browse_categories` → list Modrinth categories

   e. Implement `src/tools/server-config.ts`:
      - `read_server_config` → parse server.properties into key-value pairs
      - `write_server_config` → update specific keys in server.properties
      - `read_mod_config` → read TOML/JSON/YAML mod config by filename
      - `write_mod_config` → update specific values in mod config
      - `list_mod_configs` → enumerate config files in server/config/

2. Build and test like Phase 1.

### Phase 4: Mod Development

Goal: Claude Code can scaffold, code, build, and install Fabric mods.

1. `src/tools/mod-dev.ts`:
   - `scaffold_mod` → generate new Fabric mod project in mods/<name>/
     - Uses Fabric template generator or custom template
     - Creates build.gradle, fabric.mod.json, main class, CLAUDE.md
   - `build_mod` → run `./gradlew build` in mod directory, return .jar path
   - `install_mod_local` → copy .jar to server/mods/
   - `read_mod_source` → read Java source file
   - `write_mod_source` → write/update Java source file

2. Template should produce a working minimal Fabric mod with:
   - Main initializer class
   - fabric.mod.json with correct metadata
   - build.gradle targeting MC 1.21.x + Fabric
   - CLAUDE.md explaining mod structure and Fabric conventions

### Phase 5: Server Lifecycle & Pack Collection

Goal: Full server management and multi-pack support.

1. `src/tools/server-lifecycle.ts`:
   - `start_server` → spawn Java process for Fabric server
   - `stop_server` → send "stop" to server stdin, wait for exit
   - `restart_server` → stop + start
   - `tail_server_log` → read last N lines of latest.log
   - `backup_world` → zip server/world/ to backups/
   - `restore_world` → unzip backup to server/world/

2. `src/tools/pack-collection.ts`:
   - `list_packs` → enumerate packs/ directories
   - `create_pack` → `packwiz init` in new packs/<name>/ directory
   - `clone_pack` → copy pack directory as new pack
   - `diff_packs` → compare mod lists between two packs
   - `set_active_pack` → symlink/copy pack's resolved mods to server/mods/

## Key Dependencies Reference

### npm packages
```
# mcp-ingame
@modelcontextprotocol/sdk    # MCP protocol
mineflayer                    # Minecraft bot framework
mineflayer-pathfinder         # A* pathfinding
mineflayer-pvp                # Combat AI
mineflayer-collectblock       # Block collection helper
mineflayer-auto-eat           # Auto food consumption
prismarine-viewer             # Optional: bot POV rendering
zod                           # Input validation
tsup                          # Build tool

# mcp-outgame
@modelcontextprotocol/sdk
@iarna/toml                   # TOML parsing (packwiz configs)
js-yaml                       # YAML parsing (mod configs)
properties-parser             # .properties file parsing
zod
tsup
```

### External tools (must be installed on system)
```
packwiz     # go install github.com/packwiz/packwiz@latest
java 21     # For Minecraft server + Fabric mod compilation
```

## Environment Variables

### mcp-ingame
| Variable | Default | Description |
|----------|---------|-------------|
| MC_HOST | localhost | Minecraft server hostname |
| MC_PORT | 25565 | Minecraft server port |
| MC_USERNAME | ClaudeBot | Bot player name |
| MC_AUTH | offline | Auth mode: offline or microsoft |
| MC_VERSION | (auto) | MC version, auto-detected if blank |

### mcp-outgame
| Variable | Default | Description |
|----------|---------|-------------|
| WORKSPACE_ROOT | (required) | Absolute path to minecraft-forge/ root |
| PACKWIZ_BIN | packwiz | Path to packwiz binary |
| MODRINTH_API | https://api.modrinth.com/v2 | Modrinth API base URL |
| CURSEFORGE_API_KEY | (optional) | CurseForge API key |
| JAVA_HOME | (system) | Java 21 installation path |

## Testing

### Manual testing (Phase 1)
1. Start a Minecraft server: `cd server && java -jar fabric-server-launch.jar`
2. Or: open a singleplayer world, press Escape → Open to LAN
3. Build the MCP server: `cd packages/mcp-ingame && npm run build`
4. Test with Claude Code: register in MCP config, restart Claude Code, use tools

### Verifying MCP tools
You can test an MCP server standalone without Claude Code:
```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js
```
This should output a JSON-RPC response listing all registered tools.

## Gotchas and Tips

- **stdout is sacred** — MCP uses stdout for JSON-RPC. ALL debug logging must go to stderr (`console.error`). A single stray `console.log` will break the protocol.
- **Bot connection timing** — The Mineflayer bot takes a moment to connect. Tools should check `bot.entity` exists before trying to use position data. Return a clear error if the bot isn't connected yet.
- **packwiz working directory** — All packwiz commands must be run with `cwd` set to the specific pack directory (e.g., `packs/kitchen-sink/`). packwiz looks for `pack.toml` in the current directory.
- **Minecraft server EULA** — On first server start, you must accept the EULA by setting `eula=true` in `eula.txt`. The `start_server` tool should handle this automatically.
- **offline mode** — For local development, set `online-mode=false` in `server.properties` so the bot can connect without Microsoft auth. Never expose this to the internet.
- **Mineflayer version auto-detection** — If you don't set `MC_VERSION`, Mineflayer auto-detects the server version on connect. This is usually what you want.
- **Pathfinder needs to load** — `mineflayer-pathfinder` needs the bot to have spawned and loaded chunks before it can pathfind. Wait for the `spawn` event.
- **Tool return format** — Always return `{ content: [{ type: "text", text: "..." }] }`. For structured data, JSON.stringify the result. Claude Code handles the parsing.
- **Graceful shutdown** — Handle SIGINT and SIGTERM. Disconnect the bot cleanly (`bot.quit()`), stop any running server processes, then exit.
