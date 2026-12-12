import type { Store, vault } from "./store";
import { github, mergeReady, pages, protection, readFile } from "./github";
import { infer } from "./inference";
import { anchors, assess, decision, type FileDiff } from "./policy";
import { createHmac } from "node:crypto";
import { equal } from "./auth";
import { z } from "zod";

export const active = "state IN ('queued','running','waiting')";
export function cancel(s: Store, where = "1", ...args: number[]) {
  s.run(
    `UPDATE reviews SET state=CASE WHEN intent IS NULL THEN 'cancelled' ELSE 'uncertain' END,reason='Eligibility changed' WHERE ${active} AND ${where}`,
    ...args,
  );
}
export function enqueue(
  s: Store,
  repo: number,
  pr: number,
  sha: string,
  base: string,
  manual = false,
  reopen = false,
) {
  const settings = s.one(
    `SELECT r.revision,r.mode,r.branch,r.paths,p.name AS profile,p.instructions,p.cap,p.threshold,v.model,v.endpoint
 FROM repositories r JOIN profiles p ON r.profile=p.id JOIN providers v ON v.id=r.provider
 WHERE r.id=? AND r.enabled=1 AND (SELECT paused FROM settings)=0`,
    repo,
  );
  if (!settings) return;
  const last = s.one(
    "SELECT * FROM reviews WHERE repo=? AND pr=? ORDER BY id DESC LIMIT 1",
    repo,
    pr,
  );
  if (
    last?.intent ||
    s.one(
      "SELECT id FROM reviews WHERE repo=? AND pr=? AND state='uncertain'",
      repo,
      pr,
    )
  )
    return;
  if (
    !manual &&
    !reopen &&
    last &&
    last.sha === sha &&
    last.base === base &&
    last.revision === settings.revision
  )
    return;
  cancel(s, "repo=? AND pr=?", repo, pr);
  const now = Date.now();
  return s.run(
    "INSERT INTO reviews(repo,pr,sha,base,revision,created,due,parent,snapshot) VALUES(?,?,?,?,?,?,?,?,?)",
    repo,
    pr,
    sha,
    base,
    settings.revision,
    now,
    now + (manual ? 0 : 15000),
    last?.id ?? null,
    JSON.stringify(settings),
  ).lastInsertRowid;
}
const id = z.number().int().positive();
export async function receive(s: Store, req: Request, secret: string) {
  const raw = Buffer.from(await req.arrayBuffer()),
    h = req.headers;
  if (
    !secret ||
    !equal(
      "sha256=" + createHmac("sha256", secret).update(raw).digest("hex"),
      h.get("x-hub-signature-256") || "",
    )
  )
    return new Response(null, { status: 401 });
  const delivery = h.get("x-github-delivery"),
    event = h.get("x-github-event");
  if (!delivery) return new Response(null, { status: 400 });
  if (
    !["pull_request", "installation", "installation_repositories"].includes(
      event || "",
    )
  )
    return new Response(null, { status: 204 });
  try {
    const p = JSON.parse(raw.toString()),
      installation = id.parse(p.installation.id);
    const status = s.tx(() => {
      if (
        !s.run(
          "INSERT OR IGNORE INTO deliveries VALUES(?,?)",
          delivery,
          Date.now(),
        ).changes
      )
        return 204;
      if (event !== "pull_request") {
        const removed =
          event === "installation_repositories"
            ? p.repositories_removed
            : ["deleted", "suspend"].includes(p.action)
              ? s.all(
                  "SELECT id FROM repositories WHERE installation=?",
                  installation,
                )
              : [];
        for (const r of removed) {
          if (
            s.run(
              "UPDATE repositories SET enabled=0,mode='comment' WHERE id=? AND installation=?",
              id.parse(r.id),
              installation,
            ).changes
          )
            cancel(s, "repo=?", r.id);
        }
        return 204;
      }
      const repo = id.parse(p.repository.id),
        pr = id.parse(p.number);
      if (
        !s.one(
          "SELECT id FROM repositories WHERE installation=? AND id=? AND enabled=1",
          installation,
          repo,
        )
      )
        return 204;
      if (["closed", "converted_to_draft"].includes(p.action)) {
        cancel(s, "repo=? AND pr=?", repo, pr);
        return 204;
      }
      if (
        p.pull_request.draft ||
        !(
          ["opened", "synchronize", "ready_for_review", "reopened"].includes(
            p.action,
          ) ||
          (p.action === "edited" && p.changes?.base)
        )
      )
        return 204;
      const sha = z.string().regex(/^[a-f0-9]{40}([a-f0-9]{24})?$/);
      return enqueue(
        s,
        repo,
        pr,
        sha.parse(p.pull_request.head.sha),
        sha.parse(p.pull_request.base.sha),
        false,
        ["reopened", "ready_for_review"].includes(p.action),
      )
        ? 202
        : 204;
    });
    return new Response(null, { status });
  } catch (e) {
    return new Response(null, {
      status:
        e instanceof SyntaxError ||
        e instanceof TypeError ||
        e instanceof z.ZodError
          ? 400
          : 503,
    });
  }
}
function safe(t: string) {
  return t
    .replaceAll("@", "＠")
    .replace(/[<>&[\]*_`#!~|\\]/g, "\\$&")
    .replace(/https?:/gi, "link:");
}
const failures: Record<string, string> = {
  "Incomplete review": "Model could not verify coverage",
  "Context budget": "Supplemental context budget exceeded",
  "Tool budget exceeded": "Tool call budget exceeded",
  "Unknown tool": "Model requested an unsupported tool",
  "Incomplete inference": "Model returned no final review",
  Coverage: "Changed files exceed the review budget",
};
export async function processJob(
  s: Store,
  keys: ReturnType<typeof vault>,
  connect = github,
  model = infer,
) {
  const now = Date.now(),
    lease = crypto.randomUUID();
  const j = s.tx(() => {
    s.run(
      "UPDATE reviews SET state=CASE WHEN intent IS NULL THEN 'queued' ELSE 'uncertain' END,reason='Worker lease expired' WHERE state='running' AND expires<=?",
      now,
    );
    return s.one(
      `UPDATE reviews SET state='running',lease=?,expires=? WHERE id=(SELECT id FROM reviews WHERE state IN ('queued','waiting') AND due<=? AND (SELECT paused FROM settings)=0 ORDER BY due LIMIT 1) RETURNING *`,
      lease,
      now + 60000,
      now,
    );
  });
  if (!j) return false;
  const update = (fields: string, ...args: (string | number | null)[]) => {
    if (
      !s.run(
        "UPDATE reviews SET " +
          fields +
          " WHERE id=? AND lease=? AND state='running' AND expires>?",
        ...args,
        j.id,
        lease,
        Date.now(),
      ).changes
    )
      throw Error("Lease lost");
  };
  const abort = new AbortController(),
    timer = setTimeout(() => abort.abort(), 300000);
  const renew = setInterval(() => {
    try {
      update("expires=?", Date.now() + 60000);
    } catch {
      abort.abort();
    }
  }, 20000);
  try {
    const repo = s.one("SELECT * FROM repositories WHERE id=?", j.repo);
    const api = await connect(repo.installation, j.repo, abort.signal),
      root = "/repos/" + repo.name,
      path = root + "/pulls/" + j.pr;
    const current = async () => {
      const pr = await api(path);
      abort.signal.throwIfAborted();
      if (
        !s.one(
          "SELECT id FROM reviews WHERE id=? AND state='running' AND lease=? AND expires>?",
          j.id,
          lease,
          Date.now(),
        )
      )
        throw Error("Lease lost");
      const settings = s.one("SELECT * FROM settings");
      if (
        settings.paused ||
        !s.one(
          "SELECT id FROM repositories WHERE id=? AND enabled=1 AND revision=?",
          j.repo,
          j.revision,
        ) ||
        pr.base.repo.id !== repo.id ||
        pr.state !== "open" ||
        pr.draft
      ) {
        update("state='cancelled',reason='No longer eligible'");
        return;
      }
      if (pr.head.sha !== j.sha || pr.base.sha !== j.base) {
        s.tx(() => {
          update("state='superseded',reason='Commit changed'");
          enqueue(s, j.repo, j.pr, pr.head.sha, pr.base.sha);
        });
        return;
      }
      return pr;
    };
    const pr = await current();
    if (!pr) return true;
    if (j.remote) {
      if (Date.now() >= j.deadline) {
        update("state='completed',reason='Merge checks timed out'");
        return true;
      }
      if (
        !(await protection(api, root, repo.branch, true)) ||
        !(await mergeReady(api, root, pr, +j.remote))
      ) {
        update(
          "state='waiting',due=?,reason='Waiting for required checks or reviews'",
          Date.now() + 60000,
        );
        return true;
      }
      const fresh = await current();
      if (!fresh) return true;
      if (
        decision(repo.mode, false, false, fresh, repo.branch) ||
        repo.mode !== "merge" ||
        fresh.mergeable_state !== "clean"
      ) {
        update("state='completed',reason='Merge eligibility changed'");
        return true;
      }
      update("intent='merge'");
      const merged = await api(
        path + "/merge",
        { sha: j.sha, merge_method: "squash" },
        "PUT",
      );
      if (!merged.merged) throw Error("Merge uncertain");
      update(
        "intent=NULL,state='completed',action='merged',reason=?",
        merged.sha,
      );
      return true;
    }
    const profile = s.one("SELECT * FROM profiles WHERE id=?", repo.profile),
      provider = s.one(
        "SELECT * FROM providers WHERE id=? AND tested=1",
        repo.provider,
      );
    if (!provider || !profile) throw Error("Configuration missing");
    if (!pr.changed_files || pr.changed_files > 100) throw Error("Coverage");
    const files: FileDiff[] = (await pages(api, path + "/files")).map(
      ({ filename, previous_filename, patch, additions, deletions }) => ({
        filename,
        previous_filename,
        patch,
        additions,
        deletions,
      }),
    );
    if (
      files.length !== pr.changed_files ||
      files.reduce((n, f) => n + Buffer.byteLength(f.patch || ""), 0) > 262144
    )
      throw Error("Coverage");
    files.forEach(anchors);
    const compare = await api(
      root + "/compare/" + j.base + "..." + j.sha + "?per_page=1",
    );
    if (!compare.merge_base_commit?.sha) throw Error("Unknown merge base");
    if (!(await current())) return true;
    let usage: number | null = null;
    const output = await model(
      { ...provider, key: keys.read(provider.key, String(provider.id)) },
      profile.instructions,
      files,
      (file, ref) =>
        readFile(
          api,
          root,
          ref === "head" ? j.sha : compare.merge_base_commit.sha,
          file,
        ),
      abort.signal,
      false,
      (n) => {
        usage = n;
      },
    );
    const { r, blocked, sensitive } = assess(
      files,
      output,
      profile.threshold,
      repo.paths,
    );
    let reason = decision(repo.mode, blocked, sensitive, pr, repo.branch);
    if (
      !reason &&
      !(await protection(api, root, repo.branch, repo.mode === "merge").catch(
        () => false,
      ))
    )
      reason = "Branch protection unverified";
    const fresh = await current();
    if (!fresh) return true;
    reason ||= decision(repo.mode, blocked, sensitive, fresh, repo.branch);
    const approve = !reason,
      wait = approve && repo.mode === "merge";
    const comments = r.findings.slice(0, profile.cap).map((f) => ({
      path: f.path,
      side: f.side,
      line: f.line,
      body: safe([f.severity, f.title, f.evidence, f.suggestion].join("\n\n")),
    }));
    const body =
      [
        safe(r.summary),
        reason,
        ...r.findings
          .slice(profile.cap)
          .map((f) => safe(f.severity + " " + f.path + " " + f.title)),
      ]
        .join("\n\n")
        .slice(0, 60000) +
      "\n\n<!-- mummy:" +
      j.id +
      ":" +
      j.sha +
      " -->";
    update(
      "intent='review',coverage=?,usage=?,summary=?,findings=?,verdict=?,reason=?",
      files.length,
      usage,
      r.summary,
      JSON.stringify(r.findings),
      blocked ? "findings" : "passed",
      reason,
    );
    const review = await api(
      path + "/reviews",
      {
        commit_id: j.sha,
        body,
        comments,
        event: approve ? "APPROVE" : "COMMENT",
      },
      "POST",
    );
    if (
      !review.id ||
      review.commit_id !== j.sha ||
      review.state !== (approve ? "APPROVED" : "COMMENTED")
    )
      throw Error("Review uncertain");
    update(
      "intent=NULL,state=?,remote=?,action=?,due=?,deadline=?,attempt=0",
      wait ? "waiting" : "completed",
      String(review.id),
      approve ? "approved" : "commented",
      Date.now() + 60000,
      Date.now() + 3600000,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    const transient = /HTTP (429|5\d\d)|fetch failed|timed out/.test(msg);
    const retry = transient && j.attempt < 2;
    const reason =
      e instanceof Error && ["AbortError", "TimeoutError"].includes(e.name)
        ? "Review exceeded its time budget"
        : e instanceof z.ZodError || e instanceof SyntaxError
          ? "Invalid model output"
          : /^(GitHub|Inference) HTTP \d+$/.test(msg)
            ? msg
            : (failures[msg] ??
              "Could not verify full review. Check configuration and coverage.");
    const state = retry ? "queued" : transient ? "failed" : "incomplete";
    console.error("Review " + j.id + " " + state + ": " + reason);
    s.run(
      `UPDATE reviews SET state=CASE WHEN intent IS NOT NULL THEN 'uncertain' ELSE ? END,reason=CASE WHEN intent IS NOT NULL THEN 'Check GitHub before retrying' ELSE ? END,attempt=attempt+1,due=? WHERE id=? AND lease=? AND state='running'`,
      state,
      reason,
      Date.now() + 30000 * 2 ** j.attempt,
      j.id,
      lease,
    );
  } finally {
    clearTimeout(timer);
    clearInterval(renew);
  }
  return true;
}
