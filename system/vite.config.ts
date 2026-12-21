import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import customDomain from "vite-plugin-custom-domain";
import path from "path";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    customDomain({
      "127.0.0.1": ["admin.myapp.test", "manage.myapp.test"],
    }),
  ],
  server: {
    host: "admin.myapp.test",
    port: 5174,
    strictPort: true,
  },
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(import.meta.dirname, "./src") },
      {
        find: /^leaflet-draw$/,
        replacement: path.resolve(import.meta.dirname, "./src/leaflet-draw-shim.js"),
      },
    ],
  },
});