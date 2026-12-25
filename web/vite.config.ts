import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.GITHUB_PAGES === "true" ? "/MugazGadol/" : "/",
  server: { host: "0.0.0.0", port: 47221, strictPort: true },
  preview: { host: "0.0.0.0", port: 47221, strictPort: true },
});
