import { redirect } from "react-router";
import { z } from "zod";
import { runtime } from "./runtime";
import { configured, github, sync } from "./github";
import { cancel, enqueue } from "./jobs";
import { credentials, probe, SetupError } from "./provider";
import { levels } from "./policy";
import type { View } from "../view";
export function view(req: Request): View {
  const { s, access, url } = runtime(),
    a = access.session(req),
    path = new URL(req.url).pathname;
  const base = {
    path,
    url,
    csrf: a.csrf,
    github: false,
    paused: false,
    profiles: [],
    providers: [],
    repositories: [],
    reviews: [],
  };
  if (!a.logged) {
    if (path !== a.page) throw redirect(a.page);
    return base;
  }
  if (["/login", "/setup"].includes(path)) throw redirect("/");
  return {
    ...base,
    github: configured(),
    paused: !!s.one("SELECT paused FROM settings").paused,
    profiles: s.all("SELECT * FROM profiles"),
    providers: s.all(
      "SELECT id,name,kind,model,endpoint,tested FROM providers",
    ),
    repositories: s.all("SELECT * FROM repositories"),
    reviews: s
      .all(
        "SELECT id,repo,pr,sha,state,verdict,action,reason,created,summary,usage,coverage,snapshot,findings FROM reviews ORDER BY id DESC",
      )
      .map((r) => ({
        ...r,
        snapshot: JSON.parse(r.snapshot),
        findings: JSON.parse(r.findings),
      })),
  };
}
const positive = z.coerce.number().int().positive();
const name = z.string().trim().min(1).max(80);
export async function edit(req: Request) {
  const { s, access, keys } = runtime(),
    f = await access.mutate(req);
  const id = f.id ? positive.parse(f.id) : 0;
  function change(fn: () => void, field?: "profile" | "provider" | "id") {
    const filter = field ? field + "=?" : "1",
      args = field ? [id] : [];
    s.tx(() => {
      fn();
      s.run(
        "UPDATE repositories SET revision=revision+1 WHERE " + filter,
        ...args,
      );
      cancel(
        s,
        "repo IN (SELECT id FROM repositories WHERE " + filter + ")",
        ...args,
      );
    });
  }
  switch (f.intent) {
    case "pause":
      change(() => s.run("UPDATE settings SET paused=1-paused"));
      break;
    case "sync":
      await sync(s);
      break;
    case "resolve":
      s.run(
        "UPDATE reviews SET state='completed',intent=NULL,reason=? WHERE id=? AND state='uncertain'",
        z.enum(["linked", "none"]).parse(f.resolution) === "linked"
          ? "Operator found action on GitHub"
          : "Operator confirmed no action",
        id,
      );
      break;
    case "profile": {
      const fields = [
        name.parse(f.name),
        z.string().trim().min(1).max(8000).parse(f.instructions),
        z.enum(levels).parse(f.threshold),
        z.coerce.number().int().min(0).max(20).parse(f.cap),
      ];
      if (id)
        change(() => {
          s.run(
            "UPDATE profiles SET name=?,instructions=?,threshold=?,cap=? WHERE id=?",
            ...fields,
            id,
          );
          s.run("UPDATE repositories SET mode='comment' WHERE profile=?", id);
        }, "profile");
      else
        s.run(
          "INSERT INTO profiles(name,instructions,threshold,cap) VALUES(?,?,?,?)",
          ...fields,
        );
      return "/profiles";
    }
    case "provider": {
      const { kind, key, endpoint: dest, old } = credentials(f, id, s, keys);
      const model = z.string().trim().min(1).max(200).parse(f.model),
        label = name.parse(f.name);
      await probe(key, dest, model);
      if (
        id &&
        s.one("SELECT key FROM providers WHERE id=?", id)?.key !== old.key
      )
        throw new SetupError(
          "This provider changed during validation. Reload and try again.",
        );
      if (
        old &&
        old.model === model &&
        old.kind === kind &&
        old.endpoint === dest &&
        !f.key?.trim()
      ) {
        s.run("UPDATE providers SET name=?,tested=1 WHERE id=?", label, id);
        return "/providers?verified=" + id;
      }
      let saved = id;
      change(() => {
        const pid = (saved =
          id ||
          Number(
            s.run("INSERT INTO providers(tested) VALUES(0)").lastInsertRowid,
          ));
        s.run(
          "UPDATE providers SET name=?,kind=?,model=?,endpoint=?,key=?,tested=1 WHERE id=?",
          label,
          kind,
          model,
          dest,
          keys.seal(key, String(pid)),
          pid,
        );
        s.run("UPDATE repositories SET mode='comment' WHERE provider=?", pid);
      }, "provider");
      return "/providers?verified=" + saved;
    }
    case "deleteProvider":
      s.run("DELETE FROM providers WHERE id=?", id);
      return "/providers";
    case "deleteProfile":
      s.run("DELETE FROM profiles WHERE id=?", id);
      return "/profiles";
    case "repository": {
      const repo = s.one("SELECT * FROM repositories WHERE id=?", id);
      const mode = z.enum(["comment", "approve", "merge"]).parse(f.mode);
      if (
        !repo ||
        (mode !== "comment" && f.confirm !== repo.name) ||
        !s.one(
          "SELECT id FROM providers WHERE id=? AND tested=1",
          positive.parse(f.provider),
        )
      )
        throw Error();
      change(
        () =>
          s.run(
            "UPDATE repositories SET enabled=?,profile=?,provider=?,mode=?,paths=? WHERE id=?",
            f.enabled ? 1 : 0,
            positive.parse(f.profile),
            positive.parse(f.provider),
            mode,
            z
              .string()
              .max(2000)
              .parse(f.paths || ""),
            id,
          ),
        "id",
      );
      return "/repositories";
    }
    case "run": {
      const repo = s.one(
        "SELECT * FROM repositories WHERE id=? AND enabled=1",
        id,
      );
      const api = await github(repo.installation, id),
        n = positive.parse(f.pr),
        pr = await api("/repos/" + repo.name + "/pulls/" + n);
      if (pr.draft || pr.state !== "open" || pr.base.repo.id !== id)
        throw Error();
      const run = s.tx(() => enqueue(s, id, n, pr.head.sha, pr.base.sha, true));
      if (!run) throw Error();
      return "/reviews/" + run;
    }
    default:
      throw Error();
  }
  return new URL(req.url).pathname;
}
