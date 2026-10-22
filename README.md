# Minecraft Forge

A two-sided Minecraft ecosystem controlled by Claude Code via MCP (Model Context Protocol).

## What This Does

**In-Game:** A Mineflayer bot joins your Minecraft server as a player. Claude Code controls it — moving, building, crafting, fighting, chatting — through natural language translated into MCP tool calls.

**Out-of-Game:** Claude Code manages your modding infrastructure — creating modpacks with packwiz, searching for mods on Modrinth, editing server configuration, scaffolding Fabric mods, and managing the server lifecycle.

## Quick Start

### Prerequisites

- Node.js 22.23.4+, 24.22.1+ or 26.12.1+ (October 2026 security releases: fix the Brotli RCE CVE-2026-111497 and distrust the compromised eMudhra intermediate CAs; Node 20 is EOL and unpatched)
- Java 21 (for Minecraft server)
- Go 1.26.10+ or 1.27.3+ (for packwiz: `go install github.com/packwiz/packwiz@latest`; earlier Go builds still trust the compromised eMudhra CA keys, so rebuild packwiz after upgrading Go)
- Minecraft Java Edition

### Setup

```bash
# Clone and install
git clone <repo-url> minecraft-forge
cd minecraft-forge
npm install
npm run build

# Start a Minecraft server (Fabric)
# Download from https://fabricmc.net/use/server/
# Place jar in server/, accept EULA, start it

# Register MCP servers with Claude Code
# Copy config/claude-code-mcp.json into your Claude Code MCP configuration
```

### Usage with Claude Code

```
> "Join the Minecraft server and tell me where you spawn"
> "Build a small house near spawn with oak wood"
> "Create a new modpack called 'tech-adventure' with Create, Applied Energistics, and Sodium"
> "Check if the Waystones mod is compatible with our MC version"
> "Set the server difficulty to hard and enable the whitelist"
```

## Architecture

See [CLAUDE.md](./CLAUDE.md) for full technical details and implementation guide.

## License

MIT
