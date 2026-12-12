import { createAppAuth } from "@octokit/auth-app";
import type { Store } from "./store";
export const configured = () =>
  !!(
    process.env.GITHUB_APP_ID &&
    process.env.GITHUB_PRIVATE_KEY &&
    process.env.GITHUB_WEBHOOK_SECRET
  );
export type Api = (
  path: string,
  body?: unknown,
  method?: string,
) => Promise<any>;
export async function github(
  installation?: number,
  repo?: number,
  signal?: AbortSignal,
): Promise<Api> {
  const auth = createAppAuth({
    appId: process.env.GITHUB_APP_ID!,
    privateKey: process.env.GITHUB_PRIVATE_KEY!.replaceAll("\\n", "\n"),
  });
  const { token } = installation
    ? await auth({
        type: "installation",
        installationId: installation,
        repositoryIds: repo ? [repo] : undefined,
      })
    : await auth({ type: "app" });
  return async (path, body, method = "GET") => {
    const res = await fetch("https://api.github.com" + path, {
      method,
      signal: signal || AbortSignal.timeout(20000),
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "User-Agent": "mummy/0.1",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error("GitHub HTTP " + res.status);
    return res.json();
  };
}
export async function pages(api: Api, path: string, field?: string) {
  const out = [];
  for (let page = 1; page <= 100; page++) {
    const response = await api(path + "?per_page=100&page=" + page);
    const items = field ? response[field] : response;
    out.push(...items);
    if (items.length < 100) return out;
  }
  throw Error("Page limit");
}
export async function sync(s: Store) {
  const app = await github();
  const repos: {
    id: number;
    installation: number;
    name: string;
    branch: string;
  }[] = [];
  for (const i of await pages(app, "/app/installations")) {
    if (i.suspended_at) continue;
    for (const r of await pages(
      await github(i.id),
      "/installation/repositories",
      "repositories",
    )) {
      repos.push({
        installation: i.id,
        id: r.id,
        name: r.full_name,
        branch: r.default_branch,
      });
    }
  }
  s.tx(() => {
    for (const old of s.all("SELECT * FROM repositories")) {
      if (
        !repos.some(
          (r) =>
            r.id === old.id &&
            r.installation === old.installation &&
            r.name === old.name &&
            r.branch === old.branch,
        )
      )
        s.run(
          "UPDATE repositories SET enabled=0,mode='comment' WHERE id=?",
          old.id,
        );
    }
    for (const r of repos)
      s.run(
        "INSERT INTO repositories(id,installation,name,branch) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET installation=excluded.installation,name=excluded.name,branch=excluded.branch",
        r.id,
        r.installation,
        r.name,
        r.branch,
      );
  });
}
export async function readFile(
  api: Api,
  root: string,
  sha: string,
  path: string,
) {
  let tree = sha;
  const parts = path.split("/");
  for (const [i, part] of parts.entries()) {
    const dir = await api(root + "/git/trees/" + tree);
    const entry = dir.tree.find((e: any) => e.path === part);
    if (dir.truncated || !entry) {
      const names = dir.tree
        .slice(0, 25)
        .map((e: any) => e.path)
        .join(", ");
      throw Error(
        dir.truncated
          ? "Missing file"
          : "Missing file. Available in " +
              (parts.slice(0, i).join("/") || ".") +
              ": " +
              names +
              (dir.tree.length > 25 ? ", …" : ""),
      );
    }
    if (i === parts.length - 1) {
      if (!["100644", "100755"].includes(entry.mode) || !(entry.size <= 131072))
        throw Error("Unsupported file");
      const blob = await api(root + "/git/blobs/" + entry.sha);
      if (blob.encoding !== "base64") throw Error("Encoding");
      return new TextDecoder("utf-8", { fatal: true }).decode(
        Buffer.from(blob.content, "base64"),
      );
    }
    if (entry.type !== "tree") throw Error("Not a directory");
    tree = entry.sha;
  }
  throw Error("Invalid path");
}
export async function protection(
  api: Api,
  root: string,
  branch: string,
  merge: boolean,
) {
  const rules = await api(
    root + "/branches/" + encodeURIComponent(branch) + "/protection",
  );
  const reviews = rules.required_pull_request_reviews,
    checks = rules.required_status_checks;
  if (
    !reviews?.dismiss_stale_reviews ||
    !reviews.required_approving_review_count ||
    !rules.enforce_admins?.enabled
  )
    return false;
  const bypass = reviews.bypass_pull_request_allowances;
  if (bypass && Object.values(bypass).some((x) => Array.isArray(x) && x.length))
    return false;
  return (
    !merge ||
    (checks?.strict &&
      checks.checks?.length > 0 &&
      checks.checks.every((c: any) => c.app_id > 0))
  );
}
export async function mergeReady(
  api: Api,
  root: string,
  pr: any,
  remote: number,
) {
  if (
    pr.mergeable !== true ||
    pr.mergeable_state !== "clean" ||
    !(await api(root)).allow_squash_merge
  )
    return false;
  const reviews = await pages(api, root + "/pulls/" + pr.number + "/reviews");
  if (
    !reviews.some(
      (r) =>
        r.id === remote &&
        r.state === "APPROVED" &&
        r.commit_id === pr.head.sha,
    ) ||
    reviews.some((r) => r.state === "CHANGES_REQUESTED")
  )
    return false;
  const rules = await api(
    root + "/branches/" + encodeURIComponent(pr.base.ref) + "/protection",
  );
  const checks = await pages(
    api,
    root + "/commits/" + pr.head.sha + "/check-runs",
    "check_runs",
  );
  return (
    !!rules.required_status_checks?.checks?.length &&
    rules.required_status_checks.checks.every((c: any) => {
      const matching = checks.filter(
        (r) => r.name === c.context && r.app?.id === c.app_id,
      );
      return (
        matching.length === 1 &&
        matching[0].head_sha === pr.head.sha &&
        matching[0].conclusion === "success"
      );
    })
  );
}
