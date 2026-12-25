import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative URLs work both under /<repo>/ and on a custom domain.
  base: "./",
  plugins: [react()],
});
