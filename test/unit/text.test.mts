import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "../../src/api.ts";
import { hoverText, replacements, repoOfRemote } from "../../src/text.ts";

const facts = {
  state: "ready",
  repo: "a/b",
  stars: 1234,
  gained: 56,
  commits: 7,
  days: 90,
  totalCommits: 800,
  contributors: 3,
  lastCommit: "2026-12-28",
} as const;

test("the hover states the figures and leaves out what reads badly", () => {
  assert.match(
    hoverText(facts, false),
    /1,234 stars, \+56 in 30 days · 7 commits in 90 days · 3 contributors · last commit 2026-12-28/,
  );
  assert.match(hoverText(facts, true), /chart\.png\?theme=dark/);
  assert.match(hoverText({ ...facts, gained: 0, commits: 0, contributors: 1 }, false), /1,234 stars · 800 commits · last/);
  assert.match(hoverText({ state: "reading", repo: "a/b" }, false), /for the first time/);
});

test("remotes of GitHub give the repository", () => {
  assert.equal(repoOfRemote("git@github.com:zhom/gitdebt.git"), "zhom/gitdebt");
  assert.equal(repoOfRemote("https://github.com/zhom/gitdebt"), "zhom/gitdebt");
  assert.equal(repoOfRemote("ssh://git@github.com/a/b.c.git/"), "a/b.c");
  assert.equal(repoOfRemote("https://gitlab.com/a/b.git"), null);
});

test("each broken address is replaced where the file has it", () => {
  const readme = `![a](https://x.example/api?u=1&v=2)\n<img src="https://x.example/api?u=1&amp;v=2">\n![b](https://x.example/api?u=1)`;
  const swaps = replacements(readme, [
    { url: "https://x.example/api?u=1", status: "broken", replacement: { url: "https://n/1" } },
    { url: "https://x.example/api?u=1&v=2", status: "broken", replacement: { url: "https://n/2?a&b" } },
    { url: "https://x.example/none", status: "broken" },
  ]);
  let fixed = readme;
  for (const { start, end, text } of swaps.toReversed()) fixed = fixed.slice(0, start) + text + fixed.slice(end);
  assert.equal(fixed, `![a](https://n/2?a&b)\n<img src="https://n/2?a&amp;b">\n![b](https://n/1)`);
});

test("facts are asked once, and a repository in the queue is asked again", async () => {
  const asked: string[] = [];
  let known = false;
  const client = new Client(async (input) => {
    const path = new URL(String(input)).pathname;
    asked.push(path);
    if (path.endsWith("report.md")) return new Response("", { status: known ? 200 : 202 });
    if (path.endsWith("health.json")) {
      return Response.json({
        stars: 9,
        commits_window: 1,
        window_days: 90,
        total_commits: 2,
        contributors: 1,
        last_commit_day: null,
      });
    }
    return Response.json({ series: [{ delta: 2 }, { delta: 3 }] });
  });
  assert.equal((await client.facts("a/b")).state, "reading");
  known = true;
  const answer = await client.facts("a/b");
  assert.ok(answer.state === "ready" && answer.gained === 5);
  await client.facts("A/B");
  assert.equal(asked.length, 4);
});
