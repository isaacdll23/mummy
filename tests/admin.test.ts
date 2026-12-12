import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runtime } from "../app/.server/runtime";
import { edit, view } from "../app/.server/admin";
import { loader } from "../app/health";
import { action } from "../app/webhook";
import { enqueue } from "../app/.server/jobs";
import { digest } from "../app/.server/store";
const origin = "http://localhost:5173",
  token = "c".repeat(64);
let dir: string;
const request = () =>
  new Request(origin, { headers: { cookie: "mummy=" + token } });
function post(intent: string, fields: Record<string, string> = {}) {
  return edit(
    new Request(origin, {
      method: "POST",
      headers: { cookie: "mummy=" + token, origin },
      body: new URLSearchParams({
        intent,
        csrf: view(request()).csrf,
        ...fields,
      }),
    }),
  );
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mummy-test-"));
  vi.stubEnv("MUMMY_SECRET", "e".repeat(64));
  vi.stubEnv("MUMMY_DATA", dir);
  vi.stubEnv("MUMMY_URL", origin);
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", "dummy");
  vi.stubGlobal("mummy", undefined);
  vi.useFakeTimers();
  const { s } = runtime();
  s.run("INSERT INTO sessions VALUES(?,?)", digest(token), Date.now() + 60000);
});
afterEach(() => {
  const { s, stop } = runtime();
  stop();
  s.db.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
it("reports readiness, prunes expired sessions, rejects unsigned deliveries", async () => {
  const health = (kind: string) => loader({ params: { kind } }).status;
  expect(health("live")).toBe(200);
  expect(health("wrong")).toBe(404);
  expect(health("ready")).toBe(200);
  const { s, stop } = runtime();
  s.run("INSERT INTO sessions VALUES('expired',0)");
  await vi.advanceTimersByTimeAsync(1000);
  expect(s.all("SELECT * FROM sessions")).toHaveLength(1);
  stop();
  await vi.advanceTimersByTimeAsync(11000);
  expect(health("ready")).toBe(503);
  expect((await action({ request: request() })).status).toBe(405);
  expect(
    (
      await action({
        request: new Request(origin, { method: "POST", body: "{}" }),
      })
    ).status,
  ).toBe(401);
});
const provider = {
  name: "Test",
  kind: "custom",
  endpoint: "https://example.invalid/v1",
  model: "mock",
  key: "fake-key",
};
async function configure() {
  const call = {
    finish_reason: "tool_calls",
    message: {
      tool_calls: [
        {
          id: "1",
          function: {
            name: "read_file",
            arguments: JSON.stringify({ path: "demo.ts", revision: "head" }),
          },
        },
      ],
    },
  };
  const stop = {
    finish_reason: "stop",
    message: {
      content: JSON.stringify({
        summary: "ok",
        complete: true,
        requirementsMet: true,
        reviewedPaths: ["demo.ts"],
        findings: [],
      }),
    },
  };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ choices: [call] }))
    .mockResolvedValueOnce(Response.json({ choices: [stop] }));
  vi.stubGlobal("fetch", fetcher);
  await post("provider", provider);
  expect(fetcher).toHaveBeenCalledTimes(2);
  const { s, keys } = runtime();
  const key = s.one("SELECT key FROM providers").key;
  expect(key).not.toBe(provider.key);
  expect(keys.read(key, "1")).toBe(provider.key);
  expect(view(request()).providers[0]).not.toHaveProperty("key");
  s.run(
    "INSERT INTO repositories(id,name,branch) VALUES(1,'example/lib','main')",
  );
  const repo = {
    id: "1",
    mode: "merge",
    provider: "1",
    profile: "1",
    enabled: "1",
  };
  await expect(post("repository", repo)).rejects.toThrow();
  await post("repository", { ...repo, confirm: "example/lib" });
  expect(view(request()).repositories[0].mode).toBe("merge");
  enqueue(s, 1, 2, "a", "b");
}
const profile = {
  name: "Security",
  instructions: "Check permissions",
  threshold: "high",
  cap: "3",
};
it("invalidates automation and pending work on shared edits", async () => {
  await configure();
  await post("profile", { ...profile, id: "1" });
  const state = view(request());
  expect(state.repositories[0].mode).toBe("comment");
  expect(state.reviews[0].state).toBe("cancelled");
  expect(state.reviews[0].snapshot.profile).toBe("Pragmatic");
  await expect(post("deleteProvider", { id: "1" })).rejects.toThrow();
});
it("rejects invalid changes, cancels on pause and revokes logout sessions", async () => {
  await configure();
  await expect(post("profile", { ...profile, cap: "21" })).rejects.toThrow();
  await post("profile", profile);
  expect(view(request()).profiles).toHaveLength(2);
  await post("deleteProfile", { id: "2" });
  expect(view(request()).profiles).toHaveLength(1);
  await post("pause");
  expect(view(request()).paused).toBe(true);
  expect(view(request()).reviews[0].state).toBe("cancelled");
  await expect(post("logout")).rejects.toMatchObject({ status: 302 });
  expect(() => view(request())).toThrow();
});
it("rejects embedded credentials and never forwards a saved key to a changed endpoint", async () => {
  await configure();
  const spy = vi.fn();
  vi.stubGlobal("fetch", spy);
  await expect(
    post("provider", {
      ...provider,
      endpoint: "https://user:pass@example.invalid",
    }),
  ).rejects.toThrow();
  await expect(
    post("provider", { ...provider, id: "1", kind: "openai", key: "" }),
  ).rejects.toThrow();
  expect(spy).not.toHaveBeenCalled();
});

import { action as catalog } from "../app/go-models";
import { models, probe } from "../app/.server/provider";
function listRequest(cookie = true) {
  return catalog({
    request: new Request(origin + "/api/go-models", {
      method: "POST",
      headers: { origin, cookie: cookie ? "mummy=" + token : "" },
      body: new URLSearchParams({
        csrf: view(request()).csrf,
        kind: "opencode",
        intent: "models",
        key: "sample-key",
      }),
    }),
  });
}
it("loads a scoped Go catalog without saving credentials or offering non-chat models", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      data: [
        { id: "z" },
        { id: "a", type: "chat" },
        { id: "vector", type: "embedding" },
        { id: "no-tools", capabilities: { tools: { supported: false } } },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  expect((await listRequest(false)).status).toBe(401);
  expect(fetcher).not.toHaveBeenCalled();
  expect(await (await listRequest()).json()).toEqual({ models: ["a", "z"] });
  expect(fetcher).toHaveBeenCalledWith(
    "https://opencode.ai/inference/go/v1/models",
    expect.objectContaining({
      redirect: "error",
      headers: expect.objectContaining({ Authorization: "Bearer sample-key" }),
    }),
  );
  expect(view(request()).providers).toHaveLength(0);
});
it("offers manual entry when the catalog permission is missing", async () => {
  vi.stubGlobal(
    "fetch",
    async () => new Response("sensitive text", { status: 403 }),
  );
  const res = await listRequest();
  expect(res.status).toBe(422);
  const text = await res.text();
  expect(text).toContain("manually");
  expect(text).not.toContain("sensitive text");
  vi.stubGlobal("fetch", async () => Response.json({ data: [] }));
  await expect(models("x")).rejects.toThrow("No chat models");
});
it.each([
  [401, "API key"],
  [402, "credits"],
  [403, "permissions"],
  [404, "not found"],
  [422, "tool calls"],
  [429, "limit"],
  [503, "unavailable"],
] as const)(
  "explains HTTP %i and does not save failed checks",
  async (status, reason) => {
    vi.stubGlobal("fetch", async () => new Response("secret", { status }));
    await expect(
      post("provider", { ...provider, kind: "opencode" }),
    ).rejects.toThrow(reason);
    expect(view(request()).providers).toHaveLength(0);
  },
);
it("rejects invalid model output, timeouts and unreachable endpoints", async () => {
  for (const [error, hint] of [
    [new SyntaxError(), "sample review"],
    [new DOMException("", "TimeoutError"), "timed out"],
    [new TypeError(), "network"],
  ] as const) {
    vi.stubGlobal("fetch", async () => {
      throw error;
    });
    await expect(probe("x", "https://example.invalid", "demo")).rejects.toThrow(
      hint,
    );
  }
});
it("retests saved credentials without disrupting automation or queued work", async () => {
  await configure();
  const current = view(request());
  const f = vi.mocked(fetch);
  f.mockResolvedValueOnce(
    Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              {
                id: "1",
                function: {
                  name: "read_file",
                  arguments: JSON.stringify({
                    path: "demo.ts",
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
  f.mockResolvedValueOnce(
    Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              summary: "ok",
              complete: true,
              requirementsMet: true,
              reviewedPaths: ["demo.ts"],
              findings: [],
            }),
          },
        },
      ],
    }),
  );
  await post("provider", { ...provider, id: "1", key: "" });
  expect(view(request()).repositories).toEqual(current.repositories);
  expect(view(request()).reviews[0].state).toBe("queued");
});
