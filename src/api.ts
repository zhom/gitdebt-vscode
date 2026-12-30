/** The public gitdebt API: no key, no account. */
import type { System } from "./manifest.ts";

export const API = "https://api.gitdebt.com";
export const SITE = "https://gitdebt.com";

const KEEP_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Facts {
  state: "ready";
  repo: string;
  stars: number;
  /** Stars of the last 30 days. */
  gained: number;
  commits: number;
  days: number;
  totalCommits: number;
  contributors: number;
  lastCommit: string | null;
}

export type Answer = Facts | { state: "reading"; repo: string } | { state: "none" };

interface Health {
  stars: number;
  commits_window: number;
  window_days: number;
  total_commits: number;
  contributors: number;
  last_commit_day: string | null;
}

interface Kept<T> {
  until: number;
  value: Promise<T>;
}

export class Client {
  readonly #kept = new Map<string, Kept<unknown>>();
  readonly #fetch: typeof fetch;

  constructor(fetcher: typeof fetch = (input, init) => fetch(input, init)) {
    this.#fetch = fetcher;
  }

  request(path: string): Promise<Response> {
    return this.#fetch(`${API}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  }

  /** One request for each key at a time. `keep` says if an answer stays for later. */
  #once<T>(key: string, load: () => Promise<T>, keep: (value: T) => boolean): Promise<T> {
    const kept = this.#kept.get(key) as Kept<T> | undefined;
    if (kept && kept.until > Date.now()) return kept.value;
    const value = load();
    this.#kept.set(key, { until: Date.now() + KEEP_MS, value });
    const drop = () => this.#kept.delete(key);
    value.then((loaded) => keep(loaded) || drop(), drop);
    return value;
  }

  repoOf(system: System, name: string): Promise<string | null> {
    return this.#once(
      `${system}:${name}`,
      async () => {
        const path = name.split("/").map(encodeURIComponent).join("/");
        const response = await this.request(`/api/packages/${system}/${path}`);
        if (response.status === 400) return null;
        if (!response.ok) throw new Error(`gitdebt answered ${response.status}`);
        return ((await response.json()) as { repo: string | null }).repo;
      },
      () => true,
    );
  }

  facts(repo: string): Promise<Answer> {
    return this.#once(
      `repo:${repo.toLowerCase()}`,
      () => this.#loadFacts(repo),
      (answer) => answer.state !== "reading",
    );
  }

  async #loadFacts(repo: string): Promise<Answer> {
    // The report puts a repository that gitdebt does not know in its queue.
    const report = await this.request(`/api/repos/${repo}/report.md`);
    if (report.status === 202) return { state: "reading", repo };
    if (report.status === 404 || report.status === 400) return { state: "none" };
    if (!report.ok) throw new Error(`gitdebt answered ${report.status}`);
    const from = new Date(Date.now() - 30 * DAY_MS).toISOString().slice(0, 10);
    const [health, stars] = await Promise.all([
      this.request(`/api/repos/${repo}/health.json`),
      this.request(`/api/repos/${repo}/stars.json?from=${from}`),
    ]);
    if (health.status === 202) return { state: "reading", repo };
    if (!health.ok || !stars.ok) throw new Error(`gitdebt answered ${health.status} and ${stars.status}`);
    const facts = (await health.json()) as Health;
    const { series } = (await stars.json()) as { series: { delta: number }[] };
    return {
      state: "ready",
      repo,
      stars: facts.stars,
      gained: series.reduce((sum, day) => sum + day.delta, 0),
      commits: facts.commits_window,
      days: facts.window_days,
      totalCommits: facts.total_commits,
      contributors: facts.contributors,
      lastCommit: facts.last_commit_day,
    };
  }
}
