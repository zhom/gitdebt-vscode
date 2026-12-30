/** Bundles the extension for the desktop and for the web. */
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const shared = {
  absWorkingDir: fileURLToPath(new URL("..", import.meta.url)),
  entryPoints: ["src/extension.ts"],
  bundle: true,
  minify: true,
  format: "cjs",
  external: ["vscode"],
};
await build({ ...shared, outfile: "dist/extension.js", platform: "node", target: "node20" });
await build({ ...shared, outfile: "dist/extension.web.js", platform: "browser", target: "es2022" });
