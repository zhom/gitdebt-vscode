/** The words and markup that the extension writes. */
import { API, SITE, type Answer, type Facts } from "./api.ts";

const number = new Intl.NumberFormat("en-US");
const count = (value: number, one: string, many: string) => `${number.format(value)} ${value === 1 ? one : many}`;

function factsLine(facts: Facts): string {
  const parts = [
    count(facts.stars, "star", "stars") + (facts.gained > 0 ? `, +${number.format(facts.gained)} in 30 days` : ""),
    facts.commits > 0
      ? `${count(facts.commits, "commit", "commits")} in ${facts.days} days`
      : count(facts.totalCommits, "commit", "commits"),
  ];
  if (facts.contributors > 1) parts.push(count(facts.contributors, "contributor", "contributors"));
  if (facts.lastCommit) parts.push(`last commit ${facts.lastCommit}`);
  return parts.join(" · ");
}

/** The hover of a repository, as Markdown. */
export function hoverText(answer: Exclude<Answer, { state: "none" }>, dark: boolean): string {
  const { repo } = answer;
  const title = [
    `**[${repo}](${SITE}/${repo}?ref=vscode)**`,
    `[Compare](${SITE}/compare?repos=${repo}&ref=vscode)`,
    `[GitHub](https://github.com/${repo})`,
  ].join(" · ");
  if (answer.state === "reading") {
    return `${title}\n\ngitdebt reads this repository for the first time. Point at the name again in a minute.`;
  }
  const chart = `${API}/api/repos/${repo}/chart.png?theme=${dark ? "dark" : "light"}`;
  return [
    title,
    factsLine(answer),
    `<a href="${SITE}/${repo}?ref=vscode"><img src="${chart}" alt="Star history of ${repo}" width="350"></a>`,
  ].join("\n\n");
}

/** The README block of the star history chart, for light and dark themes. */
export function chartBlock(repo: string): string {
  const image = `${API}/api/repos/${repo}/chart.svg`;
  return [
    `<a href="${SITE}/${repo}?ref=readme">`,
    "  <picture>",
    `    <source media="(prefers-reduced-motion: reduce)" srcset="${image}?theme=light&ground=1" />`,
    `    <source media="(prefers-color-scheme: dark)" srcset="${image}?theme=dark&animate=1" />`,
    `    <img alt="${repo} star history" src="${image}?theme=light&animate=1" />`,
    "  </picture>",
    "</a>",
    "",
  ].join("\n");
}

/** `owner/repo` of a git remote on GitHub. */
export function repoOfRemote(remote: string): string | null {
  const match = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(remote);
  return match ? `${match[1]}/${match[2]}` : null;
}

export interface BrokenImage {
  url: string;
  status: string;
  replacement?: { url: string };
}

export interface Replacement {
  start: number;
  end: number;
  text: string;
}

/** Where a README names a broken image that has a replacement. */
export function replacements(readme: string, images: readonly BrokenImage[]): Replacement[] {
  const found = new Map<number, Replacement>();
  const swaps = new Map<string, string>();
  for (const { url, status, replacement } of images) {
    if (status !== "broken" || !replacement) continue;
    swaps.set(url, replacement.url);
    swaps.set(url.replaceAll("&", "&amp;"), replacement.url.replaceAll("&", "&amp;"));
  }
  // The longest address first, so one that starts another does not cut it.
  for (const [url, text] of [...swaps].sort(([a], [b]) => b.length - a.length)) {
    for (let start = readme.indexOf(url); start >= 0; start = readme.indexOf(url, start + url.length)) {
      const end = start + url.length;
      if (![...found.values()].some((one) => start < one.end && end > one.start)) found.set(start, { start, end, text });
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
}
