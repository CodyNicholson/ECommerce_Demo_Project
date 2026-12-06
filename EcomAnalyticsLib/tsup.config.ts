import { defineConfig } from "tsup";

// Two builds, no code splitting between them:
//  - core + server: plain modules, safe to import from Next.js route handlers and server code.
//  - react: every output file starts with "use client", so React Server Components can render
//    <TrackProductView> and friends as client components. Keeping it separate means the
//    "use client" banner never lands on a chunk the server entry imports.
export default defineConfig([
  {
    entry: { index: "src/index.ts", server: "src/server/index.ts" },
    format: ["esm"],
    dts: true,
    splitting: false,
    sourcemap: true,
    target: "es2020",
  },
  {
    entry: { react: "src/react/index.ts" },
    format: ["esm"],
    dts: true,
    splitting: false,
    sourcemap: true,
    target: "es2020",
    external: ["react"],
    banner: { js: '"use client";' },
  },
]);
