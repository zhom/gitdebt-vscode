import assert from "node:assert/strict";
import { test } from "node:test";
import { targetAt } from "../../src/manifest.ts";

/** The target at the `^` mark: the character after it is under the pointer. */
function at(path: string, marked: string) {
  const offset = marked.indexOf("^^");
  const text = marked.replace("^^", "");
  const target = targetAt(path, text, offset);
  if (!target) return null;
  const covered = text.slice(target.start, target.end);
  return target.kind === "package" ? [target.system, target.name, covered] : ["repository", target.repo, covered];
}

test("package.json: only a dependency has a target", () => {
  const file = (line: string) => `{\n  "name": "x",\n  "dependencies": {\n    ${line}\n  }\n}`;
  assert.deepEqual(at("/a/package.json", file(`"@astro^^js/node": "^11.0.0"`)), [
    "npm",
    "@astrojs/node",
    `"@astrojs/node": "^11.0.0"`,
  ]);
  assert.deepEqual(at("/a/package.json", file(`"old": "npm:@scope/ne^^w@1.0.0"`))?.slice(0, 2), ["npm", "@scope/new"]);
  assert.equal(at("/a/package.json", file(`"loc^^al": "workspace:*"`)), null);
  assert.equal(at("/a/package.json", `{ "scripts": { "te^^st": "x" } }`), null);
});

test("Cargo.toml: tables, renames, workspace and local crates", () => {
  assert.deepEqual(at("/Cargo.toml", `[dependencies]\n# note\nser^^de = "1"`), ["cargo", "serde", "serde"]);
  assert.deepEqual(at("/Cargo.toml", `[target.'cfg(unix)'.dev-dependencies]\nli^^bc = { version = "1" }`)?.[1], "libc");
  assert.deepEqual(at("/Cargo.toml", `[workspace.dependencies]\nmy^^sql = { package = "sqlx", version = "1" }`)?.[1], "sqlx");
  assert.deepEqual(at("/Cargo.toml", `[dependencies]\nto^^kio.workspace = true`)?.[1], "tokio");
  assert.deepEqual(at("/Cargo.toml", `[dependencies.ra^^nd]\nversion = "1"`)?.[1], "rand");
  assert.equal(at("/Cargo.toml", `[dependencies]\nmi^^ne = { path = "../mine" }`), null);
  assert.equal(at("/Cargo.toml", `[package]\nna^^me = "x"`), null);
});

test("pyproject.toml: lists and Poetry tables", () => {
  assert.deepEqual(at("/pyproject.toml", `[project]\nname = "x"\ndependencies = [\n  "a>=1",\n  "req^^uests[socks]>=2",\n]`), [
    "pypi",
    "requests",
    "requests",
  ]);
  assert.deepEqual(at("/pyproject.toml", `[dependency-groups]\ntest = ["py^^test>8", "ruff"]`)?.[1], "pytest");
  assert.deepEqual(at("/pyproject.toml", `[tool.poetry.group.dev.dependencies]\nbl^^ack = "^24"`)?.[1], "black");
  assert.equal(at("/pyproject.toml", `[tool.poetry.dependencies]\npyth^^on = "^3.12"`), null);
  assert.equal(at("/pyproject.toml", `[project]\ndependencies = ["a"]\nkeywords = ["we^^b"]`), null);
});

test("requirements, go.mod, Gemfile and MSBuild", () => {
  assert.deepEqual(at("/requirements-dev.txt", `-r base.txt\nDjan^^go==5.2 # web`)?.[1], "Django");
  assert.equal(at("/requirements.txt", `-r ba^^se.txt`), null);
  assert.deepEqual(at("/go.mod", `require (\n\tgolang.org/x/n^^et v0.65.0 // indirect\n)`)?.[1], "golang.org/x/net");
  assert.equal(at("/go.mod", `module example.com/m^^e`), null);
  assert.deepEqual(at("/Gemfile", `gem "ra^^ils", "~> 8.1"`)?.[1], "rails");
  assert.deepEqual(at("/App.csproj", `<PackageReference Include="Newton^^soft.Json" Version="13.0.4" />`)?.[1], "Newtonsoft.Json");
});

test("a workflow step names its repository", () => {
  assert.deepEqual(at("/r/.github/workflows/ci.yml", `      - uses: actions/check^^out@v7`), [
    "repository",
    "actions/checkout",
    "actions/checkout",
  ]);
  assert.equal(at("/r/.github/workflows/ci.yml", `      - uses: ./.github/act^^ions/x`), null);
  assert.equal(at("/r/config.yml", `uses: a/^^b@v1`), null);
});
