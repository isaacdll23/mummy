import { reconcile } from "../app/.server/reconcile";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import { open, vault, type Store } from "../app/.server/store";
import { receive, processJob, enqueue } from "../app/.server/jobs";
import { anchors, assess, decision } from "../app/.server/policy";
import { infer } from "../app/.server/inference";
import { auth } from "../app/.server/auth";
const file = {
  filename: "src/a.ts",
  patch: "@@ -1 +1 @@\n-old\n+new",
  additions: 1,
  deletions: 1,
};
const clean = {
  summary: "ok",
  complete: true,
  requirementsMet: true,
  reviewedPaths: [file.filename],
  findings: [],
};
const finding = {
  path: file.filename,
  side: "RIGHT",
  line: 1,
  title: "bug",
  severity: "medium",
  evidence: "e",
  suggestion: "fix",
};
const keys = vault("b".repeat(64)),
  sha = "a".repeat(40),
  base = "b".repeat(40);
let dir: string, s: Store;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mummy-"));
  s = open(dir);
  s.run(
    "INSERT INTO providers VALUES(1,'Demo','custom','test','https://example.invalid',1,?)",
    keys.seal("fake", "1"),
  );
  s.run(
    "INSERT INTO repositories VALUES(1,2,'org/lib','main',1,1,1,'comment','',1)",
  );
});
afterEach(() => {
  s.db.close();
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function hook(secret = "abc") {
  const body = JSON.stringify({
    action: "opened",
    installation: { id: 2 },
    repository: { id: 1 },
    number: 5,
    pull_request: { head: { sha }, base: { sha: base } },
  });
  return receive(
    s,
    new Request("http://localhost/webhooks/github", {
      method: "POST",
      body,
      headers: {
        "x-hub-signature-256":
          "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
        "x-github-delivery": "123",
        "x-github-event": "pull_request",
      },
    }),
    "abc",
  );
}
function fixture() {
  const pr = {
    number: 5,
    head: { sha, repo: { id: 1 } },
    base: { sha: base, ref: "main", repo: { id: 1, default_branch: "main" } },
    state: "open",
    changed_files: 1,
    mergeable: true,
    mergeable_state: "clean",
  };
  const writes: any[] = [];
  const api = async (path: string, body?: unknown) => {
    if (body) {
      writes.push(body);
      return path.endsWith("/merge")
        ? { merged: true, sha: "abc" }
        : {
            id: 10,
            commit_id: sha,
            state: (body as any).event === "APPROVE" ? "APPROVED" : "COMMENTED",
          };
    }
    if (path.includes("/compare/")) return { merge_base_commit: { sha: base } };
    if (path.includes("/files?")) return [file];
    if (path.includes("/protection"))
      return {
        required_pull_request_reviews: {
          dismiss_stale_reviews: true,
          required_approving_review_count: 1,
        },
        enforce_admins: { enabled: true },
        required_status_checks: {
          strict: true,
          checks: [{ context: "CI", app_id: 1 }],
        },
      };
    if (path.includes("/reviews?"))
      return [{ id: 10, commit_id: sha, state: "APPROVED" }];
    if (path.includes("/check-runs"))
      return {
        check_runs: [
          { name: "CI", head_sha: sha, app: { id: 1 }, conclusion: "success" },
        ],
      };
    if (path === "/repos/org/lib") return { allow_squash_merge: true };
    return pr;
  };
  return { pr, writes, api, connect: async () => api };
}
const row = () => s.one("SELECT * FROM reviews WHERE id=1");
describe("review boundaries", () => {
  it("rejects tampering and deduplicates signed deliveries across restart", async () => {
    expect((await hook("x")).status).toBe(401);
    expect((await hook()).status).toBe(202);
    s.db.close();
    s = open(dir);
    expect((await hook()).status).toBe(204);
    s.run("UPDATE reviews SET due=0");
    const f = fixture();
    await processJob(s, keys, f.connect, async () => clean);
    expect(row().state).toBe("completed");
    expect(f.writes).toMatchObject([{ event: "COMMENT", commit_id: sha }]);
  });
  it("requires all hunks and reviewed paths", () => {
    expect(() => anchors({ ...file, patch: undefined })).toThrow();
    expect(() => anchors({ ...file, additions: 2 })).toThrow();
    expect(() =>
      assess([file], { ...clean, reviewedPaths: [] }, "low", ""),
    ).toThrow();
    expect(() =>
      assess(
        [file],
        { ...clean, findings: [{ ...finding, line: 12 }] },
        "low",
        "",
      ),
    ).toThrow();
  });
  it("checks old paths and inclusive thresholds", () => {
    const r = assess(
      [{ ...file, previous_filename: "a/.env.local" }],
      { ...clean, findings: [finding] },
      "medium",
      "",
    );
    expect(r.blocked && r.sensitive).toBe(true);
    expect(
      decision(
        "approve",
        false,
        false,
        { head: { repo: { id: 2 } }, base: { repo: { id: 1 } } },
        "main",
      ),
    ).toBeTruthy();
  });
  it("prevents stale writes", async () => {
    enqueue(s, 1, 5, sha, base, true);
    const f = fixture();
    await processJob(s, keys, f.connect, async () => {
      f.pr.head.sha = "c".repeat(40);
      return clean;
    });
    expect(row().state).toBe("superseded");
    expect(f.writes).toHaveLength(0);
  });
  it("never retries an uncertain publication", async () => {
    enqueue(s, 1, 5, sha, base, true);
    const f = fixture();
    await processJob(
      s,
      keys,
      async () => async (path, body) => {
        if (body) throw Error("fetch failed");
        return f.api(path);
      },
      async () => clean,
    );
    expect(row().state).toBe("uncertain");
    expect(enqueue(s, 1, 5, sha, base, true)).toBeUndefined();
    s.run("UPDATE reviews SET due=0");
    await reconcile(
      s,
      async () => async (path) =>
        path === "/app"
          ? { slug: "mummy" }
          : [
              {
                id: 11,
                user: { login: "mummy[bot]" },
                commit_id: sha,
                state: "COMMENTED",
                body: "<!-- mummy:1:" + sha + " -->",
              },
            ],
    );
    expect(row().action).toBe("commented");
    expect(row().remote).toBe("11");
  });
  it("requires checks before a guarded merge", async () => {
    s.run("UPDATE repositories SET mode='merge'");
    enqueue(s, 1, 5, sha, base, true);
    const f = fixture();
    await processJob(s, keys, f.connect, async () => clean);
    expect(row().state).toBe("waiting");
    s.run("UPDATE reviews SET due=0");
    await processJob(s, keys, f.connect);
    expect(f.writes).toMatchObject([
      { event: "APPROVE" },
      { merge_method: "squash", sha },
    ]);
    expect(row().action).toBe("merged");
  });
  it("never approves a finding hidden by the cap", async () => {
    s.run("UPDATE repositories SET mode='approve'");
    s.run("UPDATE profiles SET cap=0");
    enqueue(s, 1, 5, sha, base, true);
    const f = fixture();
    await processJob(s, keys, f.connect, async () => ({
      ...clean,
      findings: [finding as any],
    }));
    expect(f.writes[0]).toMatchObject({ event: "COMMENT", comments: [] });
    expect(row().verdict).toBe("findings");
  });
  it("refuses tool path traversal", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              tool_calls: [
                {
                  function: {
                    name: "read_file",
                    arguments: JSON.stringify({
                      path: "../x",
                      revision: "head",
                    }),
                  },
                },
              ],
            },
          },
        ],
      }),
    );
    const read = vi.fn();
    await expect(
      infer(
        { key: "", model: "x", endpoint: "https://example.invalid" },
        "test",
        [file],
        read,
        AbortSignal.timeout(1000),
      ),
    ).rejects.toThrow("Invalid path");
    expect(read).not.toHaveBeenCalled();
  });
  it("returns unreadable tool paths to the model", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return Response.json({
        choices: [
          body.messages.length === 2
            ? {
                finish_reason: "tool_calls",
                message: {
                  role: "assistant",
                  tool_calls: [
                    {
                      id: "read",
                      function: {
                        name: "read_file",
                        arguments: JSON.stringify({
                          path: "app/server.ts",
                          revision: "head",
                        }),
                      },
                    },
                  ],
                },
              }
            : {
                finish_reason: "stop",
                message: { content: JSON.stringify(clean) },
              },
        ],
      });
    });
    const read = vi.fn(async () => {
      throw Error("Missing file");
    });
    expect(
      await infer(
        { key: "", model: "x", endpoint: "https://example.invalid" },
        "test",
        [file],
        read,
        AbortSignal.timeout(1000),
      ),
    ).toEqual(clean);
    expect(bodies[1].messages.at(-1)).toMatchObject({
      role: "tool",
      content: "Error: Missing file",
    });
  });
  it("binds ciphertext to the provider", () =>
    expect(() => keys.read(keys.seal("key", "1"), "2")).toThrow());
  it("allows one setup, rejects forged posts and persists sessions", async () => {
    const url = "http://localhost:3000",
      secret = "f".repeat(64);
    vi.stubEnv("MUMMY_BOOTSTRAP_TOKEN", secret);
    const a = auth(s, url, secret),
      csrf = a.session(new Request(url)).csrf;
    const post = (origin: string) =>
      a.mutate(
        new Request(url, {
          method: "POST",
          headers: { origin },
          body: new URLSearchParams({
            intent: "setup",
            token: secret,
            password: "very long test password",
            csrf,
          }),
        }),
      );
    await expect(post("https://example.invalid")).rejects.toMatchObject({
      status: 403,
    });
    const results = await Promise.all([
      post(url).catch((e) => e),
      post(url).catch((e) => e),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([302, 401]);
    const cookie = results
      .find((r) => r.status === 302)
      .headers.get("set-cookie");
    s.db.close();
    s = open(dir);
    expect(
      auth(s, url, secret).session(new Request(url, { headers: { cookie } }))
        .logged,
    ).toBe(true);
  });
});
it("does not approve after pause during inference", async () => {
  enqueue(s, 1, 5, sha, base, true);
  const f = fixture();
  await processJob(s, keys, f.connect, async () => {
    s.run("UPDATE settings SET paused=1");
    return clean;
  });
  expect(row().state).toBe("cancelled");
  expect(f.writes).toHaveLength(0);
});
it("records a model coverage gap", async () => {
  enqueue(s, 1, 5, sha, base, true);
  const f = fixture();
  await processJob(s, keys, f.connect, async () => ({
    ...clean,
    complete: false,
  }));
  expect(row()).toMatchObject({
    state: "incomplete",
    reason: "Model could not verify coverage",
  });
  expect(f.writes).toHaveLength(0);
});
it("records invalid model output", async () => {
  enqueue(s, 1, 5, sha, base, true);
  const f = fixture();
  await processJob(s, keys, f.connect, async () => ({ ...clean, summary: "" }));
  expect(row()).toMatchObject({
    state: "incomplete",
    reason: "Invalid model output",
  });
  expect(f.writes).toHaveLength(0);
});
it("records an exhausted time budget", async () => {
  enqueue(s, 1, 5, sha, base, true);
  const f = fixture();
  await processJob(s, keys, f.connect, async () => {
    const e = Error("The operation was aborted");
    e.name = "AbortError";
    throw e;
  });
  expect(row()).toMatchObject({
    state: "incomplete",
    reason: "Review exceeded its time budget",
  });
  expect(f.writes).toHaveLength(0);
});
it("keeps CI failures and unknown check sources from merging", async () => {
  s.run("UPDATE repositories SET mode='merge'");
  enqueue(s, 1, 5, sha, base, true);
  const f = fixture();
  await processJob(s, keys, f.connect, async () => clean);
  for (const [app, conclusion] of [
    [1, "failure"],
    [2, "success"],
    [1, "skipped"],
  ]) {
    s.run("UPDATE reviews SET due=0");
    await processJob(
      s,
      keys,
      async () => async (path) =>
        path.includes("/check-runs")
          ? {
              check_runs: [
                { app: { id: app }, name: "CI", head_sha: sha, conclusion },
              ],
            }
          : f.api(path),
    );
    expect(row().state).toBe("waiting");
    expect(f.writes.length).toBe(1);
  }
});
it("fences expired writes", async () => {
  enqueue(s, 1, 5, sha, base, true);
  s.run("UPDATE reviews SET state='running',expires=0,intent='review'");
  const f = fixture();
  await processJob(s, keys, f.connect, async () => clean);
  expect(row().state).toBe("uncertain");
  expect(f.writes).toHaveLength(0);
});
it("round trips a synthetic provider conversation and keeps its session stable", async () => {
  const sessions = new Set(),
    read = vi.fn(async () => "new");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sessions.add(new Headers(init.headers).get("x-opencode-session"));
    const choice =
      body.messages.length === 2
        ? {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              tool_calls: [
                {
                  id: "read",
                  function: {
                    name: "read_file",
                    arguments: JSON.stringify({
                      path: file.filename,
                      revision: "head",
                    }),
                  },
                },
              ],
            },
          }
        : {
            finish_reason: "stop",
            message: { content: JSON.stringify(clean) },
          };
    return Response.json({ choices: [choice] });
  });
  expect(
    await infer(
      { endpoint: "https://example.invalid", model: "mock", key: "fake" },
      "test",
      [file],
      read,
      AbortSignal.timeout(2000),
      true,
    ),
  ).toEqual(clean);
  expect(sessions.size).toBe(1);
  expect(read).toHaveBeenCalledWith(file.filename, "head");
});
async function delivery(
  event: string,
  action: string,
  extra: Record<string, unknown> = {},
) {
  const body = JSON.stringify({
    installation: { id: 2 },
    repository: { id: 1 },
    number: 5,
    pull_request: { head: { sha }, base: { sha: base } },
    action,
    ...extra,
  });
  const res = await receive(
    s,
    new Request("http://localhost/webhooks/github", {
      method: "POST",
      body,
      headers: {
        "x-github-event": event,
        "x-github-delivery": crypto.randomUUID(),
        "x-hub-signature-256":
          "sha256=" + createHmac("sha256", "abc").update(body).digest("hex"),
      },
    }),
    "abc",
  );
  return res.status;
}
it("ignores drafts and unrelated edits, cancels on close and resumes on reopen", async () => {
  expect(await delivery("ping", "")).toBe(204);
  expect(
    await delivery("pull_request", "opened", { pull_request: { draft: true } }),
  ).toBe(204);
  expect(await delivery("pull_request", "edited")).toBe(204);
  expect(
    await delivery("pull_request", "opened", { installation: { id: 999 } }),
  ).toBe(204);
  expect(await delivery("pull_request", "opened", { number: -1 })).toBe(400);
  expect(row()).toBeUndefined();
  expect(
    await delivery("pull_request", "edited", { changes: { base: {} } }),
  ).toBe(202);
  expect(await delivery("pull_request", "synchronize")).toBe(204);
  expect(await delivery("pull_request", "closed")).toBe(204);
  expect(row().state).toBe("cancelled");
  expect(await delivery("pull_request", "reopened")).toBe(202);
  expect(s.all("SELECT * FROM reviews WHERE state='queued'")).toHaveLength(1);
});
it.each(["deleted", "suspend", "removed"])(
  "disables review work on installation event %s",
  async (action) => {
    await hook();
    await delivery("installation", "created");
    expect(row().state).toBe("queued");
    await delivery(
      action === "removed" ? "installation_repositories" : "installation",
      action,
      { repositories_removed: [{ id: 1 }] },
    );
    expect(row().state).toBe("cancelled");
    expect(s.one("SELECT enabled FROM repositories").enabled).toBe(0);
    expect(enqueue(s, 1, 5, sha, base, true)).toBeUndefined();
  },
);
