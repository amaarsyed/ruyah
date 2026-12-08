import os from "node:os";
import { CompanionServer } from "./server.js";

function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addrs: string[] = [];
  for (const entries of Object.values(nets)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        addrs.push(entry.address);
      }
    }
  }
  return addrs;
}

async function main() {
  const port = Number(process.env.RUYAH_COMPANION_PORT ?? 8787);
  const tier = process.env.RUYAH_TILAWA_TIER === "full" ? "full" : "lite";
  const skipModel = process.argv.includes("--no-model");

  const server = new CompanionServer({ port, host: "0.0.0.0", tier });
  const bound = await server.start();

  console.log(`Ruyah Companion Server (WS v1.0.0) listening on ws://0.0.0.0:${bound.port}`);
  for (const ip of getLanAddresses()) {
    console.log(`  Quest LAN URL: ws://${ip}:${bound.port}`);
  }

  if (!skipModel) {
    console.log(`Initializing @tilawa/core/node (${tier} tier)...`);
    await server.initializeTilawa();
    server.startRecitationSession();
    console.log("Tilawa v2 engine ready for local inference.");
  }

  const shutdown = async () => {
    console.log("\nShutting down companion server...");
    await server.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main();
