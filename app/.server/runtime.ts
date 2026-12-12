import { reconcile } from "./reconcile";
import { open, vault } from "./store";
import { auth } from "./auth";
import { processJob } from "./jobs";
function start() {
  const secret = process.env.MUMMY_SECRET || "",
    url = new URL(process.env.MUMMY_URL || "http://localhost:5173").origin;
  const keys = vault(secret),
    s = open(process.env.MUMMY_DATA || "data"),
    access = auth(s, url, secret);
  let reconciling = false,
    workers = 0,
    beat = Date.now(),
    pruned = 0;
  const interval = setInterval(() => {
    beat = Date.now();
    if (beat - pruned > 3600000) {
      pruned = beat;
      s.run("DELETE FROM sessions WHERE expires<?", beat);
      s.run("DELETE FROM deliveries WHERE created<?", beat - 30 * 86400000);
      s.run(
        "DELETE FROM reviews WHERE state IN ('completed','cancelled','superseded','failed','incomplete') AND created<?",
        beat - 30 * 86400000,
      );
    }
    if (!reconciling) {
      reconciling = true;
      void reconcile(s)
        .catch(() => console.error("Could not confirm GitHub delivery"))
        .finally(() => (reconciling = false));
    }
    if (workers < 2) {
      workers++;
      void processJob(s, keys)
        .catch(() => console.error("Worker storage error"))
        .finally(() => workers--);
    }
  }, 1000);
  interval.unref();
  return {
    s,
    keys,
    url,
    access,
    stop: () => clearInterval(interval),
    ready: () =>
      Date.now() - beat < 10000 && !!s.one("SELECT id FROM settings"),
  };
}
const globalRuntime = globalThis as typeof globalThis & {
  mummy?: ReturnType<typeof start>;
};
export const runtime = () => (globalRuntime.mummy ??= start());
if (
  process.env.MUMMY_SECRET &&
  !import.meta.env.DEV &&
  process.env.MUMMY_SERVER === "1"
)
  runtime();
