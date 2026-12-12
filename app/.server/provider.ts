import { z } from "zod";
import { endpoints, infer } from "./inference";
import type { Store, vault } from "./store";
import { assess } from "./policy";
export class SetupError extends Error {}
function explain(e: unknown, catalog = false) {
  if (e instanceof SetupError) return e;
  const status =
    e instanceof Error
      ? Number(e.message.match(/^Inference HTTP (\d+)$/)?.[1])
      : 0;
  if (status === 401)
    return new SetupError(
      "The provider rejected this API key. Paste a current key without the Bearer prefix.",
    );
  if (status === 403)
    return new SetupError(
      catalog
        ? "This key cannot list models. Grant Models → Read or enter a model ID manually."
        : "Access denied. Check inference permissions, the subscription and model access for this workspace.",
    );
  if (status === 402)
    return new SetupError(
      "Check your subscription and remaining provider credits.",
    );
  if (status === 429)
    return new SetupError(
      "Provider limit reached. Check your allowance or wait before retrying.",
    );
  if (status === 404)
    return new SetupError(
      "Model or endpoint not found. Check the model ID and API base URL.",
    );
  if (status === 400 || status === 422)
    return new SetupError(
      "The provider rejected this request. Check the model ID and choose a model supporting tool calls and JSON output.",
    );
  if (status >= 500)
    return new SetupError(
      "The provider is temporarily unavailable. Try again later.",
    );
  if (e instanceof Error && ["AbortError", "TimeoutError"].includes(e.name))
    return new SetupError(
      "The provider timed out. Retry or choose a faster model.",
    );
  if (e instanceof TypeError)
    return new SetupError(
      "Mummy could not reach the provider. Check the endpoint and server network.",
    );
  return new SetupError(
    catalog
      ? "The catalog could not be read. Enter a model ID manually."
      : "The model did not complete the sample review. Choose a model supporting tool calls and structured JSON.",
  );
}
export function credentials(
  f: Record<string, string>,
  id: number,
  s: Store,
  keys: ReturnType<typeof vault>,
) {
  const kind = z
    .enum(["openai", "openrouter", "opencode", "custom"])
    .parse(f.kind);
  const url = URL.parse(endpoints[kind] || f.endpoint);
  if (
    !url ||
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    /\/chat\/completions\/?$/.test(url.pathname)
  )
    throw new SetupError(
      "Enter the API base URL without credentials, query parameters or /chat/completions.",
    );
  const endpoint = url.href.replace(/\/+$/, "");
  const old = s.one("SELECT * FROM providers WHERE id=?", id);
  if (id && !old)
    throw new SetupError("This provider no longer exists. Reload the page.");
  const key =
    f.key?.trim() ||
    (old && old.kind === kind && old.endpoint === endpoint
      ? keys.read(old.key, String(id))
      : "");
  if (!key && kind !== "custom")
    throw new SetupError("Enter an API key for this provider.");
  if (/\s/.test(key))
    throw new SetupError(
      "Paste just the key, without spaces or a Bearer prefix.",
    );
  return { kind, key, endpoint, old };
}
export async function models(key: string) {
  try {
    const res = await fetch("https://opencode.ai/inference/go/v1/models", {
      headers: { Authorization: "Bearer " + key, "User-Agent": "mummy/0.1" },
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
    if (!res.ok) throw Error("Inference HTTP " + res.status);
    const list = z
      .array(
        z.object({
          id: z.string().min(1),
          type: z.string().optional(),
          capabilities: z
            .object({
              tools: z.object({ supported: z.boolean().optional() }).optional(),
            })
            .optional(),
        }),
      )
      .parse((await res.json()).data);
    const ids = list
      .filter(
        (m) =>
          (!m.type || m.type === "chat") &&
          m.capabilities?.tools?.supported !== false,
      )
      .map((m) => m.id);
    if (!ids.length)
      throw new SetupError(
        "No chat models found. Check your Go subscription and workspace model settings.",
      );
    return [...new Set(ids)].sort();
  } catch (e) {
    throw explain(e, true);
  }
}
export async function probe(key: string, endpoint: string, model: string) {
  const files = [
    {
      filename: "demo.ts",
      patch: "@@ -0,0 +1 @@\n+export const demo = true",
      additions: 1,
      deletions: 0,
    },
  ];
  try {
    const output = await infer(
      { key, endpoint, model },
      "Capability test. Call read_file on demo.ts at head then return a complete review.",
      files,
      async (path) => {
        if (path !== "demo.ts") throw Error("Unexpected file");
        return "export const demo = true";
      },
      AbortSignal.timeout(45000),
      true,
    );
    assess(files, output, "medium", "");
  } catch (e) {
    throw explain(e);
  }
}
