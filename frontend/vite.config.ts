import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Conseiller financier",
        short_name: "Budget",
        description: "Reste à vivre du jour",
        lang: "fr",
        display: "standalone",
        start_url: "/",
        background_color: "#111214",
        theme_color: "#111214",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
    }),
  ],
  server: {
    host: true, // reachable from the phone on the home network
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
