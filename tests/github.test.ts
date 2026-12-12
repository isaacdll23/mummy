import { afterEach, it, expect, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  configured,
  github,
  readFile,
  sync,
  protection,
  pages,
} from "../app/.server/github";
import { open } from "../app/.server/store";
const auth = vi.hoisted(() => vi.fn(async () => ({ token: "synthetic" })));
vi.mock("@octokit/auth-app", () => ({ createAppAuth: () => auth }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("syncs active installations and disables changed or removed repositories", async () => {
  vi.stubEnv("GITHUB_APP_ID", "1");
  vi.stubEnv("GITHUB_PRIVATE_KEY", "dummy");
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", "dummy");
  expect(configured()).toBe(true);
  const dir = mkdtempSync(join(tmpdir(), "mummy-sync-")),
    s = open(dir);
  try {
    const repo = { id: 5, full_name: "sample/app", default_branch: "main" };
    const fetcher = vi.fn(async (url: string) =>
      Response.json(
        url.includes("/app/installations?")
          ? [{ id: 10 }, { id: 11, suspended_at: "yesterday" }]
          : { repositories: [repo] },
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    await sync(s);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const state = () => s.one("SELECT * FROM repositories WHERE id=5");
    expect(state()).toMatchObject({
      enabled: 0,
      installation: 10,
      name: "sample/app",
    });
    s.run("UPDATE repositories SET enabled=1,mode='approve'");
    await sync(s);
    expect(state().enabled).toBe(1);
    repo.default_branch = "next";
    await sync(s);
    expect(state()).toMatchObject({
      branch: "next",
      enabled: 0,
      mode: "comment",
    });
    s.run("UPDATE repositories SET enabled=1");
    fetcher.mockResolvedValueOnce(Response.json([]));
    await sync(s);
    expect(state().enabled).toBe(0);
  } finally {
    s.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it("restricts installation credentials and rejects unsuccessful reads", async () => {
  vi.stubEnv("GITHUB_PRIVATE_KEY", "dummy");
  const api = await github(4, 15, AbortSignal.timeout(5000));
  expect(auth).toHaveBeenCalledWith({
    type: "installation",
    installationId: 4,
    repositoryIds: [15],
  });
  const fetcher = vi.fn(async () => new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(api("/repos/a/b")).rejects.toThrow("GitHub HTTP 403");
  expect(fetcher).toHaveBeenCalledWith(
    "https://api.github.com/repos/a/b",
    expect.objectContaining({ redirect: "error" }),
  );
});
it("follows collection pages until a short page", async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => i))
    .mockResolvedValueOnce([100]);
  expect(await pages(api, "/reviews")).toHaveLength(101);
  expect(api).toHaveBeenLastCalledWith("/reviews?per_page=100&page=2");
});
it("reads a pinned tree and refuses symlinks, oversized blobs, and truncated trees", async () => {
  const entry = { path: "a.ts", mode: "100644", sha: "file", size: 2 };
  const tree = { tree: [entry], truncated: false };
  const api = vi.fn(async (path: string) => {
    if (path === "/git/trees/head")
      return { tree: [{ path: "src", type: "tree", sha: "nested" }] };
    if (path === "/git/trees/nested") return tree;
    if (path === "/git/blobs/file")
      return { content: "b2s=", encoding: "base64" };
    throw Error("Wrong path");
  });
  const read = () => readFile(api, "", "head", "src/a.ts");
  expect(await read()).toBe("ok");
  entry.mode = "120000";
  await expect(read()).rejects.toThrow("Unsupported");
  entry.mode = "100755";
  entry.size = 131073;
  await expect(read()).rejects.toThrow("Unsupported");
  tree.truncated = true;
  await expect(read()).rejects.toThrow("Missing");
  tree.truncated = false;
  await expect(readFile(api, "", "head", "src/a.ts/another")).rejects.toThrow(
    "directory",
  );
  await expect(readFile(api, "", "head", "src/missing.ts")).rejects.toThrow(
    "Available in src: a.ts",
  );
  expect(api.mock.calls.filter(([p]) => p.includes("/blobs/"))).toHaveLength(1);
});
it("requires stale dismissal, admin enforcement and identified check sources", async () => {
  const reviews = {
    dismiss_stale_reviews: true,
    required_approving_review_count: 1,
    bypass_pull_request_allowances: { apps: [] as number[] },
  };
  const rules = {
    required_pull_request_reviews: reviews,
    enforce_admins: { enabled: true },
    required_status_checks: { strict: true, checks: [{ app_id: 2 }] },
  };
  const check = (merge = true) =>
    protection(async () => rules, "", "main", merge);
  expect(await check(false)).toBe(true);
  rules.required_status_checks.checks[0].app_id = -1;
  expect(await check()).toBe(false);
  reviews.bypass_pull_request_allowances.apps.push(1);
  expect(await check(false)).toBe(false);
  rules.enforce_admins.enabled = false;
  expect(await check(false)).toBe(false);
  reviews.dismiss_stale_reviews = false;
  expect(await check(false)).toBe(false);
});
