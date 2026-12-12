import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  GitPullRequest,
  GitMerge,
  Settings2,
  Search,
  RotateCw,
  FileCode2,
  ArrowRight,
  ChevronRight,
  GitCommitHorizontal,
  BookOpen,
  Inbox as Mail,
  Layers,
  Plug,
  ShieldCheck,
} from "lucide-react";
import type { View } from "./view";
import "./inbox.css";
type Run = View["reviews"][number];
function status(r: Run) {
  if (["failed", "incomplete", "uncertain"].includes(r.state))
    return "Incomplete";
  if (r.verdict === "findings") return "Findings";
  if (r.action === "merged") return "Merged";
  if (r.action === "approved") return "Approved";
  if (r.state === "running") return "Reviewing";
  return r.state;
}
const needs = (r: Run) => ["Incomplete", "Findings"].includes(status(r));
function Badge({ run }: { run: Run }) {
  const label = status(run),
    Icon = needs(run)
      ? CircleAlert
      : label === "Merged"
        ? GitMerge
        : label === "Approved"
          ? CircleCheck
          : RotateCw;
  return (
    <span className={"ib-badge " + label}>
      <Icon size={14} />
      {label}
    </span>
  );
}
export function Mark() {
  return (
    <svg
      width="39"
      height="40"
      viewBox="0 0 40 40"
      fill="#cab7ff"
      aria-hidden="true"
    >
      <path d="M4 16Q6 2 21 3Q31 3 35 11Z M4 13L36 16L36 19L4 16Z M4 27L36 22L36 28L5 32Z M7 34L32 30Q23 42 7 34Z" />
      <circle cx="14" cy="21" r="2.2" />
      <circle cx="25" cy="20" r="2.2" />
    </svg>
  );
}
export default function Inbox({ data: d }: { data: View }) {
  const [tab, setTab] = useState(0),
    [repo, setRepo] = useState(""),
    [q, search] = useState(""),
    [chosen, choose] = useState(0);
  const name = (r: Run) =>
    d.repositories.find((x) => x.id === r.repo)?.name || "Unknown";
  const title = (r: Run) =>
    r.findings[0]?.title || r.summary || r.reason || "Pull request review";
  const all = d.reviews.filter(
    (r) =>
      (!repo || String(r.repo) === repo) &&
      [name(r), title(r), r.sha, "#" + r.pr]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const groups = [
    all,
    all.filter(needs),
    all.filter((r) => r.action === "approved" || r.action === "merged"),
  ];
  const rows = groups[tab],
    r = rows.find((x) => x.id === chosen) || rows[0];
  return (
    <div className="ib">
      <main>
        <div className="ib-heading">
          <h1>Review inbox</h1>
          <label>
            <Layers />
            <select
              aria-label="Repository"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            >
              <option value="">All repositories</option>
              {d.repositories.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </div>
        <div className="ib-grid">
          <section>
            <div className="ib-tabs">
              {["All", "Needs attention", "Accepted"].map((text, i) => (
                <button
                  key={i}
                  aria-pressed={i === tab}
                  onClick={() => setTab(i)}
                >
                  {text} <small>{groups[i].length}</small>
                </button>
              ))}
            </div>
            <label className="ib-search">
              <Search />
              <input
                type="search"
                placeholder="Search reviews, PRs, commits…"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {rows.map((x) => (
              <button
                key={x.id}
                className="ib-row"
                aria-pressed={x === r}
                onClick={() => choose(x.id)}
              >
                <span>
                  <GitPullRequest />
                  {name(x)} <code>#{x.pr}</code>
                  <time>
                    {new Date(x.created).toISOString().slice(11, 16)} UTC
                  </time>
                </span>
                <strong>{title(x)}</strong>
                <span>
                  <Badge run={x} />
                  <code>
                    <GitCommitHorizontal />
                    {x.sha.slice(0, 7)}
                  </code>
                  {x === r && <ChevronRight />}
                </span>
              </button>
            ))}
            {!r && (
              <p>
                {d.reviews.length
                  ? "No reviews match these filters."
                  : "No reviews yet."}
              </p>
            )}
          </section>
          {r ? (
            <article key={r.id}>
              <div className="ib-top">
                <a href={"https://github.com/" + name(r) + "/pull/" + r.pr}>
                  <GitPullRequest />
                  {name(r)} <code>#{r.pr}</code>
                  <ArrowUpRight />
                </a>
                <Badge run={r} />
              </div>
              <h2>{r.summary || title(r)}</h2>
              <div className="ib-meta">
                <span>
                  <ShieldCheck />
                  {r.snapshot.profile || "Default"}
                </span>
                <span>
                  <GitCommitHorizontal />
                  {r.sha.slice(0, 7)}
                </span>
                <span>
                  <FileCode2 />
                  {r.coverage ?? "—"} files
                </span>
              </div>
              {r.reason && (
                <div className="ib-reason">
                  {needs(r) ? <CircleAlert /> : <Check />}
                  {r.reason}
                </div>
              )}
              <h3>
                Findings <small>{r.findings.length}</small>
              </h3>
              {r.findings.map((f, i) => (
                <details key={i} open={i === 0}>
                  <summary>
                    <em>{f.severity}</em>
                    {f.title}
                    <ChevronDown />
                  </summary>
                  <code>
                    <FileCode2 />
                    {f.path}:{f.line}
                  </code>
                  <p>{f.evidence}</p>
                  <div className="ib-fix">
                    <strong>
                      <ArrowRight />
                      Suggested fix
                    </strong>
                    {f.suggestion}
                  </div>
                </details>
              ))}
              {!r.findings.length && <p>No findings recorded for this run.</p>}
              <footer>
                <span>
                  {r.snapshot.model}{" "}
                  {r.usage != null &&
                    " · " + r.usage.toLocaleString("en-US") + " tokens"}
                </span>
                <a href={"/reviews/" + r.id}>
                  Full review <ArrowRight />
                </a>
              </footer>
            </article>
          ) : (
            <article>
              <Mark />
              <h2>
                {d.reviews.length
                  ? "Select a different filter"
                  : "Set up your first review"}
              </h2>
              <p>
                {d.reviews.length
                  ? "Try another repository or clear your search."
                  : "Connect GitHub, choose a provider, and enable a repository to start receiving reviews."}
              </p>
              {!d.reviews.length && (
                <div className="ib-steps">
                  {[
                    ["/settings", "Configure GitHub", d.github],
                    [
                      "/providers",
                      "Add an inference provider",
                      d.providers.some((p) => p.tested),
                    ],
                    [
                      "/repositories",
                      "Enable a repository",
                      d.repositories.some((r) => r.enabled),
                    ],
                  ].map(([href, label, done]) => (
                    <a key={String(href)} href={String(href)}>
                      {done ? <CircleCheck /> : <ArrowRight />}
                      {label}
                    </a>
                  ))}
                </div>
              )}
            </article>
          )}
        </div>
      </main>
    </div>
  );
}

export function Navigation({ data: d }: { data: View }) {
  return (
    <div className="ib ib-navigation">
      {" "}
      <header>
        <div>
          <a className="ib-logo" href="/">
            <Mark />
            Mummy
          </a>
          <nav aria-label="Main navigation">
            <a
              href="/"
              aria-current={d.path.split("/")[1] === "" ? "page" : undefined}
            >
              <Mail />
              Inbox
            </a>
            <a
              href="/repositories"
              aria-current={
                d.path.split("/")[1] === "repositories" ? "page" : undefined
              }
            >
              <Layers />
              Repositories
            </a>
            <a
              href="/profiles"
              aria-current={
                d.path.split("/")[1] === "profiles" ? "page" : undefined
              }
            >
              <BookOpen />
              Profiles
            </a>
            <a
              href="/providers"
              aria-current={
                d.path.split("/")[1] === "providers" ? "page" : undefined
              }
            >
              <Plug />
              Providers
            </a>
            <a
              href="/reviews"
              aria-current={d.path.startsWith("/reviews") ? "page" : undefined}
            >
              <RotateCw />
              History
            </a>
          </nav>
          <a href="/settings" aria-label="Settings" className="ib-user">
            <i style={{ background: d.paused ? "orange" : undefined }} />
            {d.paused ? "Paused" : "Online"}
            <Settings2 />
            <b>M</b>
          </a>
        </div>
      </header>
    </div>
  );
}
