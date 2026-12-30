/** Finds the dependency at a place in a manifest. Text in, name out, no editor API. */

export type System = "npm" | "cargo" | "pypi" | "go" | "nuget" | "rubygems";

export type Target =
  | { kind: "package"; system: System; name: string; start: number; end: number }
  | { kind: "repository"; repo: string; start: number; end: number };

type Find = (text: string, offset: number) => Target | null;

interface Line {
  text: string;
  start: number;
  /** The lines above this one, the nearest first. */
  above: Iterable<string>;
}

function lineAt(text: string, offset: number): Line {
  const start = text.lastIndexOf("\n", offset - 1) + 1;
  const end = text.indexOf("\n", offset);
  return {
    text: text.slice(start, end < 0 ? text.length : end),
    start,
    above: {
      *[Symbol.iterator]() {
        let stop = start - 1;
        while (stop >= 0) {
          const from = text.lastIndexOf("\n", stop - 1) + 1;
          yield text.slice(from, stop);
          stop = from - 1;
        }
      },
    },
  };
}

/** The named group of the first match that covers the offset. */
function groupAt(line: Line, pattern: RegExp, group: string, offset: number) {
  for (const match of line.text.matchAll(pattern)) {
    const value = match.groups?.[group];
    if (!value) continue;
    const start = line.start + match.index + match[0].indexOf(value);
    if (offset >= start && offset <= start + value.length) return { value, start, end: start + value.length };
  }
  return null;
}

const NPM_SECTIONS = new Set(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]);

/** A key with its string value, or a bracket. Other values never hold a dependency. */
const JSON_TOKEN = /("(?:[^"\\]|\\.)*")\s*:\s*(?:("(?:[^"\\]|\\.)*")|(?=[[{]))|"(?:[^"\\]|\\.)*"|[[\]{}]/g;

const packageJson: Find = (text, offset) => {
  const parents: string[] = [];
  let opening = "";
  for (const { index, 0: token, 1: key, 2: value } of text.matchAll(JSON_TOKEN)) {
    if (index > offset) return null;
    if (token === "{" || token === "[") {
      parents.push(opening);
      opening = "";
    } else if (token === "}" || token === "]") {
      parents.pop();
    } else if (key && !value) {
      opening = key.slice(1, -1);
    } else if (key && value && offset <= index + token.length) {
      if (parents.length !== 2 || !NPM_SECTIONS.has(parents[1] ?? "")) return null;
      const range = value.slice(1, -1);
      if (/^(workspace|file|link|portal):/.test(range)) return null;
      // `npm:other@1` installs another package under this name.
      const alias = /^npm:(@?[^@]+)/.exec(range)?.[1];
      return { kind: "package", system: "npm", name: alias ?? key.slice(1, -1), start: index, end: index + token.length };
    }
  }
  return null;
};

/** The TOML table that a line is in. */
function tomlSection(line: Line): string {
  for (const text of line.above) {
    const header = /^\s*\[\[?\s*(.+?)\s*\]\]?\s*(#.*)?$/.exec(text);
    if (header?.[1]) return header[1];
  }
  return "";
}

const TOML_KEY = /^\s*"?(?<name>[A-Za-z0-9][\w.-]*?)"?\s*(?:\.\s*\w+\s*)?=/g;

const cargoToml: Find = (text, offset) => {
  const line = lineAt(text, offset);
  const table = /^\s*\[(?:.*\.)?(?:dev-|build-)?dependencies\.(?<name>[\w-]+)\]/g;
  const own = groupAt(line, table, "name", offset);
  if (own) return { kind: "package", system: "cargo", name: own.value, start: own.start, end: own.end };
  if (!/(^|\.)(dev-|build-)?dependencies$/.test(tomlSection(line))) return null;
  const key = groupAt(line, TOML_KEY, "name", offset);
  if (!key || (/\bpath\s*=/.test(line.text) && !/\bversion\s*=/.test(line.text))) return null;
  const renamed = /\bpackage\s*=\s*"([^"]+)"/.exec(line.text)?.[1];
  const name = renamed ?? key.value.replace(/\.workspace$/, "");
  return { kind: "package", system: "cargo", name, start: key.start, end: key.start + key.value.length };
};

/** The key of the TOML list that is open at a line, or null. */
function openList(line: Line): string | null {
  const own = /^\s*"?([\w-]+)"?\s*=\s*\[/.exec(line.text)?.[1];
  if (own) return own;
  for (const text of line.above) {
    if (/^\s*\[/.test(text) || /\]\s*,?\s*(#.*)?$/.test(text)) return null;
    const key = /^\s*"?([\w-]+)"?\s*=\s*\[/.exec(text)?.[1];
    if (key) return key;
  }
  return null;
}

const REQUIREMENT = /["'](?<name>[A-Za-z0-9][\w.-]*)(?=[^"']*["'])/g;

const pyprojectToml: Find = (text, offset) => {
  const line = lineAt(text, offset);
  const section = tomlSection(line);
  if (/^tool\.poetry\.(group\.[\w-]+\.)?(dev-)?dependencies$/.test(section)) {
    const key = groupAt(line, TOML_KEY, "name", offset);
    if (!key || key.value === "python") return null;
    return { kind: "package", system: "pypi", name: key.value, start: key.start, end: key.end };
  }
  const list = openList(line);
  const holdsRequirements =
    (section === "project" && list === "dependencies") ||
    (section === "build-system" && list === "requires") ||
    ((section === "project.optional-dependencies" || section === "dependency-groups") && list !== null);
  if (!holdsRequirements) return null;
  const found = groupAt(line, REQUIREMENT, "name", offset);
  return found && { kind: "package", system: "pypi", name: found.value, start: found.start, end: found.end };
};

/** A manifest with one dependency on a line, in a form that one pattern finds. */
const perLine =
  (system: System, pattern: RegExp): Find =>
  (text, offset) => {
    const found = groupAt(lineAt(text, offset), pattern, "name", offset);
    return found && { kind: "package", system, name: found.value, start: found.start, end: found.end };
  };

const requirementsTxt = perLine("pypi", /^\s*(?<name>[A-Za-z0-9][\w.-]*)(?=\s*(?:[[<>=!~;#]|$|\s@))/g);
const goMod = perLine("go", /^\s*(?:require\s+)?(?<name>[\w-]+(?:\.[\w-]+)+\/[^\s]+)(?=\s+v\d)/g);
const gemfile = perLine("rubygems", /^\s*gem\s+["'](?<name>[\w.-]+)["']/g);
const msbuild = perLine("nuget", /<Package(?:Reference|Version)\b[^>]*?\b(?:Include|Update)="(?<name>[\w.-]+)"/g);

const workflow: Find = (text, offset) => {
  const uses = /\buses:\s*["']?(?<repo>[A-Za-z0-9][\w-]*\/[\w.-]+)(?=[/@])/g;
  const found = groupAt(lineAt(text, offset), uses, "repo", offset);
  return found && { kind: "repository", repo: found.value, start: found.start, end: found.end };
};

const FILES: readonly { glob: string; path: RegExp; find: Find }[] = [
  { glob: "**/package.json", path: /(^|\/)package\.json$/, find: packageJson },
  { glob: "**/Cargo.toml", path: /(^|\/)Cargo\.toml$/, find: cargoToml },
  { glob: "**/pyproject.toml", path: /(^|\/)pyproject\.toml$/, find: pyprojectToml },
  { glob: "**/*requirements*.{txt,in}", path: /requirements[^/]*\.(txt|in)$/, find: requirementsTxt },
  { glob: "**/go.mod", path: /(^|\/)go\.mod$/, find: goMod },
  { glob: "**/Gemfile", path: /(^|\/)Gemfile$/, find: gemfile },
  { glob: "**/*.{csproj,fsproj,vbproj,props}", path: /\.(csproj|fsproj|vbproj|props)$/, find: msbuild },
  { glob: "**/.github/workflows/*.{yml,yaml}", path: /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/, find: workflow },
  { glob: "**/action.{yml,yaml}", path: /(^|\/)action\.ya?ml$/, find: workflow },
];

export const MANIFEST_GLOBS = FILES.map((file) => file.glob);

/** The dependency at an offset of a manifest, or null. */
export function targetAt(path: string, text: string, offset: number): Target | null {
  return FILES.find((file) => file.path.test(path))?.find(text, offset) ?? null;
}
