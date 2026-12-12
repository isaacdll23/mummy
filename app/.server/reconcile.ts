import { github, pages } from "./github";
import type { Store } from "./store";

// Only reconcile positive evidence. An absent review is never proof of non-delivery.
export async function reconcile(s: Store, connect = github) {
  const job = s.one(
    `SELECT r.*,p.installation,p.name FROM reviews r JOIN repositories p ON p.id=r.repo
 WHERE state='uncertain' AND intent IS NOT NULL AND due<=? ORDER BY due LIMIT 1`,
    Date.now(),
  );
  if (!job) return;
  s.run("UPDATE reviews SET due=? WHERE id=?", Date.now() + 300000, job.id);
  const signal = AbortSignal.timeout(30000);
  const api = await connect(job.installation, job.repo, signal);
  const app = await connect(undefined, undefined, signal);
  const slug = (await app("/app")).slug;
  if (!slug) return;
  const author = slug + "[bot]",
    path = "/repos/" + job.name + "/pulls/" + job.pr;
  let action: string, remote: string;
  if (job.intent === "review") {
    const reviews = await pages(api, path + "/reviews");
    const matches = reviews.filter(
      (r) =>
        r.user?.login === author &&
        r.commit_id === job.sha &&
        r.body?.includes("<!-- mummy:" + job.id + ":" + job.sha + " -->") &&
        ["COMMENTED", "APPROVED"].includes(r.state),
    );
    if (matches.length !== 1) return;
    action = matches[0].state === "APPROVED" ? "approved" : "commented";
    remote = String(matches[0].id);
  } else {
    const pr = await api(path);
    if (
      !pr.merged ||
      pr.head.sha !== job.sha ||
      pr.merged_by?.login !== author ||
      !pr.merge_commit_sha
    )
      return;
    action = "merged";
    remote = pr.merge_commit_sha;
  }
  s.run(
    "UPDATE reviews SET state='completed',intent=NULL,action=?,remote=?,reason='Verified on GitHub after interrupted delivery' WHERE state='uncertain' AND id=?",
    action,
    remote,
    job.id,
  );
}
