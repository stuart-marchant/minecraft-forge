#!/bin/bash
# Start the Fabric server for minecraft-forge development
cd "$(dirname "$0")"
exec java -Xmx2G -jar fabric-server-mc.1.21.4-loader.0.18.4-launcher.1.1.1.jar nogui
