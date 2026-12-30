import * as vscode from "vscode";
import { Client, SITE } from "./api.ts";
import { MANIFEST_GLOBS, targetAt, type Target } from "./manifest.ts";
import { type BrokenImage, chartBlock, hoverText, replacements, repoOfRemote } from "./text.ts";

/** The parts of the built-in Git extension that this extension reads. */
interface GitExtension {
  getAPI(version: 1): {
    repositories: {
      rootUri: vscode.Uri;
      state: { remotes: { name: string; fetchUrl?: string }[] };
    }[];
  };
}

const REPO = /^[\w.-]+\/[\w.-]+$/;
/** Long enough that a pointer on its way to another place sends nothing. */
const REST_MS = 150;

function isDark(): boolean {
  const { kind } = vscode.window.activeColorTheme;
  return kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast;
}

function rest(token: vscode.CancellationToken): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      listener.dispose();
      resolve(true);
    }, REST_MS);
    const listener = token.onCancellationRequested(() => {
      clearTimeout(timer);
      listener.dispose();
      resolve(false);
    });
  });
}

class DependencyHover implements vscode.HoverProvider {
  readonly #client: Client;
  readonly #log: vscode.LogOutputChannel;

  constructor(client: Client, log: vscode.LogOutputChannel) {
    this.#client = client;
    this.#log = log;
  }

  async provideHover(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken) {
    const settings = vscode.workspace.getConfiguration("gitdebt.hover", document);
    if (!settings.get<boolean>("enabled", true)) return null;
    const target = targetAt(document.uri.path, document.getText(), document.offsetAt(position));
    if (!target) return null;
    const name = target.kind === "package" ? target.name : target.repo;
    if (settings.get<string[]>("exclude", []).some((start) => start !== "" && name.startsWith(start))) return null;
    if (!(await rest(token))) return null;
    try {
      const repo = await this.#repoOf(target);
      const answer = repo ? await this.#client.facts(repo) : null;
      if (!answer || answer.state === "none" || token.isCancellationRequested) return null;
      const markdown = new vscode.MarkdownString(hoverText(answer, isDark()));
      markdown.supportHtml = true;
      return new vscode.Hover(
        markdown,
        new vscode.Range(document.positionAt(target.start), document.positionAt(target.end)),
      );
    } catch (error) {
      // A hover that cannot load stays away. The other hovers of the name still show.
      this.#log.warn(`No figures for ${name}: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  #repoOf(target: Target): Promise<string | null> {
    return target.kind === "repository"
      ? Promise.resolve(target.repo)
      : this.#client.repoOf(target.system, target.name);
  }
}

/** `owner/repo` of a folder: from its Git remote, or from github.dev's address. */
async function repoOfFolder(uri: vscode.Uri | undefined): Promise<string | null> {
  if (uri?.scheme === "vscode-vfs" && uri.authority.startsWith("github")) {
    return uri.path.split("/").slice(1, 3).join("/");
  }
  const git = vscode.extensions.getExtension<GitExtension>("vscode.git");
  if (!git) return null;
  const { repositories } = (git.isActive ? git.exports : await git.activate()).getAPI(1);
  const holds = (root: vscode.Uri) => uri !== undefined && `${uri.path}/`.startsWith(`${root.path}/`);
  const repository = repositories.find((one) => holds(one.rootUri)) ?? repositories[0];
  const remotes = repository?.state.remotes ?? [];
  const remote = remotes.find((one) => one.name === "origin") ?? remotes[0];
  return remote?.fetchUrl ? repoOfRemote(remote.fetchUrl) : null;
}

/** The repository of the open file or folder. Asks when there is none on GitHub. */
async function currentRepo(): Promise<string | undefined> {
  const uri = vscode.window.activeTextEditor?.document.uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
  return (
    (await repoOfFolder(uri)) ??
    vscode.window.showInputBox({
      title: "Which GitHub repository?",
      placeHolder: "owner/repo",
      validateInput: (value) => (REPO.test(value.trim()) ? null : "Write the owner and the name, for example microsoft/vscode"),
    }).then((value) => value?.trim())
  );
}

async function openReport() {
  const repo = await currentRepo();
  if (repo) await vscode.env.openExternal(vscode.Uri.parse(`${SITE}/${repo}?ref=vscode`));
}

async function insertChart() {
  const editor = vscode.window.activeTextEditor;
  const repo = editor && (await currentRepo());
  if (!editor || !repo) return;
  await editor.edit((edit) => edit.insert(editor.selection.active, chartBlock(repo)));
}

async function fixImages(client: Client) {
  const document = vscode.window.activeTextEditor?.document;
  const repo = document && (await currentRepo());
  if (!document || !repo) return;
  const response = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `Checking the README images of ${repo}` },
    () => client.request(`/api/readme/${repo}/check.json`),
  );
  if (!response.ok) {
    await vscode.window.showErrorMessage(
      response.status === 404
        ? `gitdebt cannot read the README of ${repo}. The repository must be public and on GitHub.`
        : `gitdebt answered ${response.status}. Try again in a minute.`,
    );
    return;
  }
  const { images, broken } = (await response.json()) as { images: BrokenImage[]; broken: number };
  const swaps = replacements(document.getText(), images);
  if (swaps.length === 0) {
    await vscode.window.showInformationMessage(
      broken === 0
        ? `Each README image of ${repo} loads.`
        : "No image in this file that gitdebt can replace. gitdebt checks the README on GitHub: push first if it is newer here.",
    );
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  for (const { start, end, text } of swaps) {
    edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
  }
  await vscode.workspace.applyEdit(edit);
  await vscode.window.showInformationMessage(
    `Replaced ${swaps.length === 1 ? "1 image address" : `${swaps.length} image addresses`}. Check the file, then save it.`,
  );
}

export function activate(context: vscode.ExtensionContext) {
  const log = vscode.window.createOutputChannel("gitdebt", { log: true });
  const client = new Client();
  const command = (name: string, run: () => Promise<void>) =>
    vscode.commands.registerCommand(name, async () => {
      try {
        await run();
      } catch (error) {
        log.error(error instanceof Error ? error : String(error));
        await vscode.window.showErrorMessage("gitdebt.com does not answer. Check the connection and try again.");
      }
    });
  context.subscriptions.push(
    log,
    vscode.languages.registerHoverProvider(
      MANIFEST_GLOBS.map((pattern) => ({ pattern })),
      new DependencyHover(client, log),
    ),
    command("gitdebt.openReport", openReport),
    command("gitdebt.insertChart", insertChart),
    command("gitdebt.fixImages", () => fixImages(client)),
  );
}
