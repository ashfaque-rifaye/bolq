import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, the API server runs on 8787 and Vite proxies /api to it.
// In production (Docker), the API server serves the built app on PORT (3000).
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: { "/api": "http://localhost:8787" },
  },
  build: { outDir: "dist", sourcemap: false },
});
