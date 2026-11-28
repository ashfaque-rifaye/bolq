// Load a local .env (development only). Docker passes env vars directly; this file never ships.
import fs from "node:fs";

if (fs.existsSync(".env") && typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile(".env"); } catch { /* ignore malformed .env */ }
}
