/**
 * Takes the store images in a real VS Code: `VSCODE=/path/to/code node scripts/screenshots.mjs FOLDER`.
 * Needs `playwright` on the machine, which is not a dependency of this folder.
 */
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const code = process.env.VSCODE;
const out = process.argv[2] ?? `${root}store/images`;
const [vsix] = (await readdir(`${root}build`)).filter((file) => file.endsWith(".vsix"));

for (const { theme, file, word, name } of [
  { theme: "Default Light Modern", file: "package.json", word: "astro", name: "1-package-json" },
  { theme: "Default Dark Modern", file: "Cargo.toml", word: "tokio", name: "2-cargo-toml" },
]) {
  const folder = await mkdtemp(join(tmpdir(), "gitdebt-shots-"));
  const flags = [`--user-data-dir=${folder}/user`, `--extensions-dir=${folder}/extensions`];
  await mkdir(`${folder}/user/User`, { recursive: true });
  await writeFile(
    `${folder}/user/User/settings.json`,
    JSON.stringify({
      "workbench.startupEditor": "none",
      "workbench.colorTheme": theme,
      "workbench.secondarySideBar.defaultVisibility": "hidden",
      "workbench.activityBar.location": "hidden",
      "chat.disableAIFeatures": true,
      "security.workspace.trust.enabled": false,
      "telemetry.telemetryLevel": "off",
      "update.mode": "none",
      "extensions.ignoreRecommendations": true,
      "window.commandCenter": false,
      "editor.minimap.enabled": false,
      "editor.fontSize": 14,
      "editor.hover.above": false,
      "npm.fetchOnlinePackageInfo": false,
    }),
  );
  await cp(`${root}test/workspace`, `${folder}/storefront`, { recursive: true });
  execFileSync(join(code, "../bin/code"), [...flags, "--install-extension", `${root}build/${vsix}`], { stdio: "inherit" });
  const app = await _electron.launch({
    executablePath: code,
    args: [...flags, "--no-sandbox", "--disable-gpu", "--skip-welcome", `${folder}/storefront`, `${folder}/storefront/${file}`],
  });
  const window = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 800));
  await window.keyboard.press("Control+b");
  const line = window.locator(".view-line", { hasText: word }).first();
  await line.waitFor({ timeout: 30_000 });
  await window.waitForTimeout(6_000);
  for (let attempt = 0; attempt < 8; attempt++) {
    await window.mouse.move(900, 700);
    await window.waitForTimeout(600);
    const box = await line.boundingBox();
    await window.mouse.move(box.x + (file === "package.json" ? 60 : 20), box.y + box.height / 2, { steps: 5 });
    const image = window.locator(".monaco-hover img[alt^='Star history']").first();
    if (await image.waitFor({ timeout: 6_000 }).then(() => true, () => false)) break;
  }
  await window.waitForTimeout(3_000);
  await window.screenshot({ path: `${out}/screenshot-${name}.png` });
  await app.close();
  await rm(folder, { recursive: true, force: true });
}
