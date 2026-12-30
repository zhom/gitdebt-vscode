const assert = require("node:assert/strict");
const vscode = require("vscode");

const root = vscode.workspace.workspaceFolders[0].uri;

async function open(path) {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, path));
  return vscode.window.showTextDocument(document);
}

/** The text of our hover on the first place that has `word`, once gitdebt has read the repository. */
async function hover(path, word) {
  const { document } = await open(path);
  const position = document.positionAt(document.getText().indexOf(word) + 1);
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((r) => setTimeout(r, 2_000))) {
    const hovers = await vscode.commands.executeCommand("vscode.executeHoverProvider", document.uri, position);
    const texts = hovers.flatMap((one) => one.contents.map((content) => content.value ?? content));
    const text = texts.find((one) => one.includes("gitdebt.com"));
    if (text && !text.includes("for the first time")) return text;
  }
  return null;
}

exports.run = async () => {
  console.log(`VS Code ${vscode.version}`);
  for (const [path, word, repo] of [
    ["package.json", "astro", "withastro/astro"],
    ["Cargo.toml", "serde", "serde-rs/serde"],
    [".github/workflows/ci.yml", "actions/checkout", "actions/checkout"],
  ]) {
    const text = await hover(path, word);
    assert.ok(text, `no hover on ${word} in ${path}`);
    assert.ok(text.includes(`**[${repo}](https://gitdebt.com/${repo}?ref=vscode)**`), text);
    assert.match(text, /[\d,]+ stars/);
    console.log(`ok ${path}: ${text.split("\n\n")[1]}`);
  }

  await vscode.workspace.getConfiguration("gitdebt.hover").update("exclude", ["ast"], true);
  const { document: manifest } = await open("package.json");
  const at = manifest.positionAt(manifest.getText().indexOf("astro") + 1);
  const hidden = await vscode.commands.executeCommand("vscode.executeHoverProvider", manifest.uri, at);
  assert.ok(!hidden.some((one) => one.contents.some((content) => (content.value ?? "").includes("gitdebt.com"))));
  await vscode.workspace.getConfiguration("gitdebt.hover").update("exclude", undefined, true);
  console.log("ok a private name has no hover");

  const git = await vscode.extensions.getExtension("vscode.git").activate();
  await git.getAPI(1).openRepository(root);
  const { document } = await open("README.md");
  await vscode.commands.executeCommand("gitdebt.insertChart");
  assert.match(document.getText(), /https:\/\/api\.gitdebt\.com\/api\/repos\/withastro\/astro\/chart\.svg\?theme=dark&animate=1/);
  console.log("ok the chart block has the repository of the Git remote");
};
