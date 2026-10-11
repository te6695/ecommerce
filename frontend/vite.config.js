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
      "127.0.0.1": ["admin.myapp.test", "manage.myapp.test", "shop.myapp.test"],
    }),
  ],
  host: "shop.myapp.test",
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});