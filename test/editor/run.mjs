/** Runs `suite.cjs` in VS Code against the packaged extension and the live gitdebt API. */
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runTests } from "@vscode/test-electron";

const root = fileURLToPath(new URL("../..", import.meta.url));
const [vsix] = (await readdir(`${root}build`)).filter((file) => file.endsWith(".vsix"));
const folder = await mkdtemp(join(tmpdir(), "gitdebt-vscode-"));
execFileSync("unzip", ["-q", `${root}build/${vsix}`, "-d", folder]);
const workspace = `${folder}/workspace`;
await cp(`${root}test/workspace`, workspace, { recursive: true });
execFileSync("git", ["init", "-q", workspace]);
execFileSync("git", ["-C", workspace, "remote", "add", "origin", "git@github.com:withastro/astro.git"]);
try {
  await runTests({
    extensionDevelopmentPath: `${folder}/extension`,
    extensionTestsPath: `${root}test/editor/suite.cjs`,
    launchArgs: [workspace, `--user-data-dir=${folder}/user`, "--disable-workspace-trust", "--disable-gpu", "--no-sandbox"],
  });
} finally {
  await rm(folder, { recursive: true, force: true });
}
