import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        index: "index.html",
        admin: "admin.html",
        login: "login.html",
        riderLogin: "rider-login.html",
        customer: "customer.html",
        rider: "rider.html"
      },
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("recharts") || id.includes("/d3-") || id.includes("/victory-vendor/")) return "charts";
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/")) return "react-vendor";
        }
      }
    }
  }
});
