import path from "path";
import { defineConfig } from "vitest/config";
import { viteBuildDefines } from "./shared/build-year.ts";

export default defineConfig({
  define: viteBuildDefines(),
  esbuild: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  test: {
    environment: "node",
    include: ["client/src/**/*.test.ts", "server/**/*.test.ts"],
  },
});
