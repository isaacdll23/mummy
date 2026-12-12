import Inbox, { Navigation, Mark } from "./Inbox";
import { useLocation } from "react-router";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Boxes,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Code2,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  KeyRound,
  LoaderCircle,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { View } from "./view";
import "./dashboard.css";

type IconType = typeof Activity;
const humanize = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const shortSha = (sha: string) => sha.slice(0, 7);
const date = (epoch: number) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(epoch);
const ago = (epoch: number) => {
  const mins = Math.max(0, Math.floor((Date.now() - epoch) / 60_000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / 1440)}d ago`;
};
const repoById = (data: View, id: number) =>
  data.repositories.find((r) => r.id === id);
const profileById = (data: View, id: number) =>
  data.profiles.find((p) => p.id === id);
const providerById = (data: View, id: number) =>
  data.providers.find((p) => p.id === id);
const repoName = (data: View, id: number) =>
  repoById(data, id)?.name ?? `Repository ${id}`;
const token = (csrf: string) => (
  <input type="hidden" name="csrf" value={csrf} />
);

function PostForm({
  data,
  intent,
  children,
  className = "",
  confirm,
}: {
  data: View;
  intent: string;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
}) {
  return (
    <form
      method="post"
      action={data.path === "/" ? "/?index" : undefined}
      className={className}
      onSubmit={
        confirm
          ? (e) => {
              if (!window.confirm(confirm)) e.preventDefault();
            }
          : undefined
      }
    >
      {token(data.csrf)}
      <input type="hidden" name="intent" value={intent} />
      {children}
    </form>
  );
}
function PageTitle({
  eyebrow,
  title,
  detail,
  actions,
}: {
  eyebrow?: string;
  title: string;
  detail?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="page-title">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {detail && <p className="page-detail">{detail}</p>}
      </div>
      {actions && <div className="title-actions">{actions}</div>}
    </header>
  );
}
function Button({
  children,
  kind = "secondary",
  type = "submit",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "secondary" | "danger";
}) {
  return (
    <button className={`button button-${kind}`} type={type} {...props}>
      {children}
    </button>
  );
}
function LinkButton({
  href,
  children,
  kind = "secondary",
}: {
  href: string;
  children: React.ReactNode;
  kind?: "primary" | "secondary";
}) {
  return (
    <a className={`button button-${kind}`} href={href}>
      {children}
    </a>
  );
}
function Status({ value }: { value: string }) {
  const key = value.toLowerCase();
  const good = [
    "passed",
    "completed",
    "approved",
    "merged",
    "tested",
    "healthy",
    "enabled",
  ].includes(key);
  const bad = [
    "failed",
    "error",
    "incomplete",
    "uncertain",
    "findings",
    "blocked",
  ].includes(key);
  const pending = [
    "queued",
    "running",
    "waiting",
    "pending",
    "reviewing",
  ].includes(key);
  const Icon = good
    ? CircleCheck
    : bad
      ? CircleAlert
      : pending
        ? LoaderCircle
        : CircleHelp;
  return (
    <span
      className={`status status-${good ? "good" : bad ? "bad" : pending ? "pending" : "neutral"}`}
    >
      <Icon size={14} aria-hidden="true" />
      {humanize(value)}
    </span>
  );
}
function Notice({ data }: { data: View }) {
  return (
    <>
      {data.error && (
        <div className="alert alert-error" role="alert">
          <CircleAlert size={17} />
          {data.error}
        </div>
      )}
      {data.notice && (
        <div className="alert alert-success" role="status">
          <CircleCheck size={17} />
          {data.notice}
        </div>
      )}
    </>
  );
}
function Empty({
  icon: Icon = Sparkles,
  title,
  detail,
  action,
}: {
  icon?: IconType;
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={22} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}
function RunTable({ data, rows }: { data: View; rows: View["reviews"] }) {
  if (!rows.length)
    return (
      <Empty
        icon={Activity}
        title="No reviews yet"
        detail="When an eligible pull request arrives, its review will show up here."
      />
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pull request</th>
            <th>Commit</th>
            <th>Review</th>
            <th>GitHub action</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <a className="pr-link" href={`/reviews/${r.id}`}>
                  {repoName(data, r.repo)} <span>#{r.pr}</span>
                  <ArrowUpRight size={13} />
                </a>
              </td>
              <td>
                <code>{shortSha(r.sha)}</code>
              </td>
              <td>
                <Status value={r.verdict} />
              </td>
              <td>{humanize(r.action)}</td>
              <td className="muted">{ago(r.created)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Setup({ data, login = false }: { data: View; login?: boolean }) {
  return (
    <main className="auth-page">
      <a href="/" className="brand brand-auth">
        <Mark />
        <span>Mummy</span>
      </a>
      <section className="auth-card">
        <div className="auth-icon">
          {login ? <ShieldCheck /> : <Sparkles />}
        </div>
        <p className="eyebrow">
          {login ? "Welcome back" : "Your own PR reviewer"}
        </p>
        <h1>{login ? "Sign in to Mummy" : "Set up your instance"}</h1>
        <p className="muted">
          {login
            ? "Manage reviews and repository policies from your self-hosted dashboard."
            : "Create the administrator account to begin configuring your reviewer."}
        </p>
        <Notice data={data} />
        <PostForm
          data={data}
          intent={login ? "login" : "setup"}
          className="form-stack"
        >
          {!login && (
            <label>
              Bootstrap token
              <input autoComplete="off" name="token" type="password" required />
            </label>
          )}
          <label>
            {login ? "Password" : "Administrator password"}
            <input
              autoComplete={login ? "current-password" : "new-password"}
              name="password"
              type="password"
              minLength={12}
              required
            />
          </label>
          <Button kind="primary" type="submit">
            {login ? "Sign in" : "Create administrator"}
            <ArrowRight size={16} />
          </Button>
        </PostForm>
      </section>
      <p className="auth-foot">Self-hosted · Your keys stay on your server</p>
    </main>
  );
}

function Reviews({ data }: { data: View }) {
  return (
    <>
      <PageTitle
        eyebrow="Review history"
        title="Reviews"
        detail="Every run, decision and GitHub action in one place."
      />
      <form method="get" className="filter-bar">
        <label>
          <span>Repository</span>
          <select name="repo" defaultValue="">
            <option value="">All repositories</option>
            {data.repositories.map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Verdict</span>
          <select name="verdict" defaultValue="">
            <option value="">All verdicts</option>
            {["passed", "findings", "incomplete", "unknown"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span>GitHub action</span>
          <select name="action" defaultValue="">
            <option value="">All actions</option>
            {["pending", "commented", "approved", "merged", "failed"].map(
              (x) => (
                <option key={x}>{x}</option>
              ),
            )}
          </select>
        </label>
        <label className="filter-search">
          <span>PR number</span>
          <div className="search-input">
            <Search size={15} />
            <input name="pr" inputMode="numeric" placeholder="Search PR" />
          </div>
        </label>
        <Button type="submit">Filter</Button>
      </form>
      <RunTable data={data} rows={data.reviews} />
    </>
  );
}

function ReviewDetail({ data, id }: { data: View; id: number }) {
  const review = data.reviews.find((r) => r.id === id);
  if (!review)
    return (
      <>
        <PageTitle title="Review not found" />
        <Empty
          title="This review is unavailable"
          detail="It may have been removed or the link may be incorrect."
          action={<LinkButton href="/reviews">Back to reviews</LinkButton>}
        />
      </>
    );
  const repo = repoById(data, review.repo);
  return (
    <>
      <div className="breadcrumb">
        <a href="/reviews">Reviews</a>
        <ChevronRight size={14} />
        <span>
          {repo?.name} / #{review.pr}
        </span>
      </div>
      <PageTitle
        eyebrow="Review details"
        title={`${repo?.name ?? repoName(data, review.repo)} / #${review.pr}`}
        detail={review.summary}
        actions={
          <>
            <a
              className="button button-secondary"
              href={`https://github.com/${repo?.name}/pull/${review.pr}`}
              target="_blank"
              rel="noreferrer"
            >
              Open on GitHub <ExternalLink size={14} />
            </a>
            <PostForm data={data} intent="run">
              <input type="hidden" name="id" value={review.repo} />
              <input name="pr" type="hidden" value={review.pr} />
              <Button kind="primary" type="submit">
                <RefreshCw size={15} />
                Rerun current head
              </Button>
            </PostForm>
          </>
        }
      />
      <div className="detail-status">
        <Status value={review.state} />
        <Status value={review.verdict} />
        <span className="muted">GitHub · {humanize(review.action)}</span>
      </div>
      {review.reason && (
        <div className="reason-card">
          <CircleAlert size={17} />
          <div>
            <strong>Decision details</strong>
            <p>{review.reason}</p>
          </div>
        </div>
      )}
      <div className="detail-grid">
        <div className="detail-primary">
          <section className="panel">
            <div className="panel-heading">
              <h2>
                Findings{" "}
                <span className="count-pill">{review.findings.length}</span>
              </h2>
            </div>
            {review.findings.length ? (
              <div className="finding-list">
                {review.findings.map((f, i) => (
                  <article className="finding" key={i}>
                    <div className="finding-top">
                      <Status value={f.severity} />
                      <code>
                        {f.path}
                        {f.line ? `:${f.line}` : ""}
                      </code>
                    </div>
                    <h3>{f.title}</h3>
                    <p>{f.evidence}</p>
                    {f.suggestion && (
                      <div className="suggestion">
                        <strong>Suggested fix</strong>
                        <p>{f.suggestion}</p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                icon={CircleCheck}
                title="No findings"
                detail="The review did not report actionable issues."
              />
            )}
          </section>
        </div>
        <aside className="detail-aside">
          <section className="panel">
            <div className="panel-heading">
              <h2>Run information</h2>
            </div>
            <dl className="meta-list">
              <div>
                <dt>Commit</dt>
                <dd>
                  <code>{shortSha(review.sha)}</code>
                </dd>
              </div>
              <div>
                <dt>Model</dt>
                <dd>{review.snapshot.model ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Tokens</dt>
                <dd>{review.usage ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt>Files reviewed</dt>
                <dd>{review.coverage ?? "Unverified"}</dd>
              </div>
              <div>
                <dt>Policy revision</dt>
                <dd>{review.snapshot.revision ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{date(review.created)}</dd>
              </div>
              <div>
                <dt>Repository</dt>
                <dd>{repo?.name ?? repoName(data, review.repo)}</dd>
              </div>
              <div>
                <dt>Pull request</dt>
                <dd>#{review.pr}</dd>
              </div>
              {repo && (
                <>
                  <div>
                    <dt>Profile</dt>
                    <dd>{review.snapshot.profile ?? "Unavailable"}</dd>
                  </div>
                  <div>
                    <dt>Mode</dt>
                    <dd>{humanize(review.snapshot.mode || "unknown")}</dd>
                  </div>
                </>
              )}
            </dl>
          </section>
          {review.state === "uncertain" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Resolve delivery</h2>
              </div>
              <p className="muted">
                Check GitHub for an existing action before marking this run
                resolved.
              </p>
              <PostForm data={data} intent="resolve">
                <input type="hidden" name="id" value={review.id} />
                <label>
                  Resolution
                  <select name="resolution" required>
                    <option value="">Choose…</option>
                    <option value="linked">Matching action found</option>
                    <option value="none">No action was applied</option>
                  </select>
                </label>
                <Button type="submit">Save resolution</Button>
              </PostForm>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function Repositories({ data, selected }: { data: View; selected?: number }) {
  if (selected !== undefined) {
    const r = repoById(data, selected);
    if (!r)
      return (
        <>
          <PageTitle title="Repository unavailable" />
          <Empty
            title="Repository not found"
            detail="Sync GitHub installations to refresh available repositories."
            action={
              <LinkButton href="/repositories">Back to repositories</LinkButton>
            }
          />
        </>
      );
    return (
      <>
        <div className="breadcrumb">
          <a href="/repositories">Repositories</a>
          <ChevronRight size={14} />
          <span>{r.name}</span>
        </div>
        <PageTitle
          eyebrow="Repository settings"
          title={r.name}
          detail={`Default branch · ${r.branch}`}
          actions={<Status value={r.enabled ? "enabled" : "paused"} />}
        />
        <section className="panel form-panel">
          <div className="panel-heading">
            <h2>Review policy</h2>
            <p>Choose what Mummy may do for this repository.</p>
          </div>
          <PostForm
            data={data}
            intent="repository"
            className="form-stack"
            confirm={
              r.mode === "comment"
                ? undefined
                : `Update automation for ${r.name} on ${r.branch}?`
            }
          >
            <input type="hidden" name="id" value={r.id} />
            <label className="check-row">
              <input
                type="checkbox"
                name="enabled"
                value="1"
                defaultChecked={Boolean(r.enabled)}
              />
              <span>
                <strong>Review pull requests</strong>
                <small>
                  Automatically review eligible pull requests in this
                  repository.
                </small>
              </span>
            </label>
            <div className="field-grid">
              <label>
                Review profile
                <select name="profile" defaultValue={r.profile}>
                  {data.profiles.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Inference provider
                <select name="provider" defaultValue={r.provider}>
                  {data.providers.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name} · {p.model} · {new URL(p.endpoint).host}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Automation mode
              <select name="mode" defaultValue={r.mode}>
                <option value="comment">Comment only</option>
                <option value="approve">Auto-approve qualifying reviews</option>
                <option value="merge">Approve and merge after checks</option>
              </select>
              <small>
                Comment only is the safest default. Higher authority requires
                repository protection checks.
              </small>
            </label>
            <label>
              Protected paths
              <textarea
                name="paths"
                rows={4}
                defaultValue={r.paths}
                placeholder=".github/**&#10;secrets/**"
              />
              <small>
                One glob per line. Changes to protected paths can only receive
                comments.
              </small>
            </label>
            <label>
              Confirm repository name when enabling automation
              <input name="confirm" placeholder={r.name} autoComplete="off" />
              <small>
                Required when selecting approval or merge automation.
              </small>
            </label>
            <div className="form-actions">
              <Button kind="primary" type="submit">
                Save repository policy
              </Button>
            </div>
          </PostForm>
        </section>
        <section className="panel form-panel">
          <div className="panel-heading">
            <h2>Review a pull request</h2>
            <p>Start a review for the current head of an existing PR.</p>
          </div>
          <PostForm data={data} intent="run" className="inline-run">
            <input type="hidden" name="id" value={r.id} />
            <label>
              Pull request number
              <input
                name="pr"
                type="number"
                min="1"
                required
                placeholder="42"
              />
            </label>
            <Button type="submit">
              <Play size={15} />
              Run review
            </Button>
          </PostForm>
        </section>
      </>
    );
  }
  return (
    <>
      <PageTitle
        eyebrow="GitHub"
        title="Repositories"
        detail="Select where Mummy reviews pull requests."
        actions={
          <PostForm data={data} intent="sync">
            <Button>
              <RefreshCw size={15} />
              Sync GitHub
            </Button>
          </PostForm>
        }
      />
      {!data.github && (
        <div className="alert alert-warn">
          <GitPullRequest size={17} />
          Connect a GitHub App in <a href="/settings">Settings</a> to discover
          repositories.
        </div>
      )}
      {data.repositories.length ? (
        <div className="repo-grid">
          {data.repositories.map((r) => (
            <a href={`/repositories/${r.id}`} className="repo-card" key={r.id}>
              <span className="repo-icon">
                <Code2 size={19} />
              </span>
              <div className="repo-copy">
                <strong>{r.name}</strong>
                <span>
                  <GitBranch size={13} />
                  {r.branch || "Default branch"}
                </span>
              </div>
              <Status value={r.enabled ? "enabled" : "disabled"} />
              <ChevronRight size={16} />
            </a>
          ))}
        </div>
      ) : (
        <Empty
          icon={Boxes}
          title="No repositories connected"
          detail="Sync your GitHub App installation to choose repositories."
          action={
            <PostForm data={data} intent="sync">
              <Button kind="primary">
                <RefreshCw size={15} />
                Sync GitHub
              </Button>
            </PostForm>
          }
        />
      )}
    </>
  );
}

function Profiles({
  data,
  selected,
  create,
}: {
  data: View;
  selected?: number;
  create?: boolean;
}) {
  const profile =
    selected === undefined ? undefined : profileById(data, selected);
  if (selected !== undefined && !profile)
    return (
      <>
        <PageTitle title="Profile unavailable" />
        <Empty
          title="Profile not found"
          detail="Return to the profiles list to see available review styles."
          action={<LinkButton href="/profiles">Back to profiles</LinkButton>}
        />
      </>
    );
  if (selected !== undefined || create)
    return (
      <>
        <div className="breadcrumb">
          <a href="/profiles">Profiles</a>
          <ChevronRight size={14} />
          <span>{profile?.name ?? "New profile"}</span>
        </div>
        <PageTitle
          eyebrow="Review style"
          title={profile?.name ?? "Create a profile"}
          detail="Define the review guidance. Repository automation is configured separately."
        />
        <section className="panel form-panel">
          <PostForm data={data} intent="profile" className="form-stack">
            {profile && <input type="hidden" name="id" value={profile.id} />}
            <label>
              Profile name
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={profile?.name}
                placeholder="Pragmatic reviewer"
              />
            </label>
            <label>
              Review instructions
              <textarea
                name="instructions"
                required
                minLength={1}
                maxLength={8000}
                rows={12}
                defaultValue={profile?.instructions}
                placeholder="Focus on correctness, regressions, and actionable findings. Avoid style comments."
              />
              <small>
                1–8,000 characters. Describe what the reviewer should
                prioritize.
              </small>
            </label>
            <div className="field-grid">
              <label>
                Block approval at
                <select
                  name="threshold"
                  defaultValue={profile?.threshold ?? "medium"}
                >
                  {["low", "medium", "high", "critical"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <small>
                  Findings at this severity or above prevent approval.
                </small>
              </label>
              <label>
                Inline comment limit
                <input
                  name="cap"
                  type="number"
                  min="0"
                  max="20"
                  defaultValue={profile?.cap ?? 5}
                />
                <small>Additional findings remain in the summary.</small>
              </label>
            </div>
            <div className="form-actions">
              <Button kind="primary" type="submit">
                {profile ? "Save new revision" : "Create profile"}
              </Button>
              {profile &&
                data.repositories.some((r) => r.profile === profile.id) && (
                  <span className="muted">
                    Used by{" "}
                    {data.repositories
                      .filter((r) => r.profile === profile.id)
                      .map((r) => r.name)
                      .join(", ")}
                  </span>
                )}
              {profile &&
                !data.repositories.some((r) => r.profile === profile.id) && (
                  <PostForm data={data} intent="deleteProfile">
                    <input type="hidden" name="id" value={profile.id} />
                    <Button kind="danger" type="submit">
                      <Trash2 size={15} />
                      Delete profile
                    </Button>
                  </PostForm>
                )}
            </div>
          </PostForm>
        </section>
      </>
    );
  return (
    <>
      <PageTitle
        eyebrow="Review guidance"
        title="Profiles"
        detail="Reusable instructions for how Mummy reviews code."
        actions={
          <LinkButton href="/profiles/new" kind="primary">
            <Plus size={16} />
            New profile
          </LinkButton>
        }
      />
      {data.profiles.length ? (
        <div className="entity-grid">
          {data.profiles.map((p) => (
            <a className="entity-card" href={`/profiles/${p.id}`} key={p.id}>
              <div className="entity-head">
                <span className="repo-icon">
                  <SlidersHorizontal size={18} />
                </span>
                <ChevronRight size={16} />
              </div>
              <h2>{p.name}</h2>
              <p>{p.instructions}</p>
              <div className="entity-meta">
                <span>
                  Blocks at <strong>{humanize(p.threshold)}</strong>
                </span>
                <span>{p.cap} inline comments</span>
                <span>
                  {data.repositories.filter((r) => r.profile === p.id).length}{" "}
                  repositories
                </span>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <Empty
          icon={SlidersHorizontal}
          title="No review profiles"
          detail="Create a review style to tell Mummy which findings matter to you."
          action={
            <LinkButton href="/profiles/new" kind="primary">
              <Plus size={15} />
              Create profile
            </LinkButton>
          }
        />
      )}
    </>
  );
}

function Providers({
  data,
  selected,
  create,
}: {
  data: View;
  selected?: number;
  create?: boolean;
}) {
  const provider =
    selected === undefined ? undefined : providerById(data, selected);
  if (selected !== undefined && !provider)
    return (
      <>
        <PageTitle title="Provider unavailable" />
        <Empty
          title="Provider not found"
          detail="Return to the providers list to see configured providers."
          action={<LinkButton href="/providers">Back to providers</LinkButton>}
        />
      </>
    );
  if (selected !== undefined || create)
    return (
      <>
        <div className="breadcrumb">
          <a href="/providers">Providers</a>
          <ChevronRight size={14} />
          <span>{provider?.name ?? "New provider"}</span>
        </div>
        <PageTitle
          eyebrow="Inference"
          title={provider?.name ?? "Add a provider"}
          detail="Review content is sent to the selected provider for inference."
        />
        <section className="panel form-panel">
          <PostForm data={data} intent="provider" className="form-stack">
            {provider && <input type="hidden" name="id" value={provider.id} />}
            <label>
              Display name
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={provider?.name}
                placeholder="OpenAI"
              />
            </label>
            <div className="field-grid">
              <label>
                Provider
                <select name="kind" defaultValue={provider?.kind ?? "openai"}>
                  {[
                    ["openai", "OpenAI"],
                    ["openrouter", "OpenRouter"],
                    ["opencode", "OpenCode Go"],
                    ["custom", "Custom OpenAI-compatible"],
                  ].map(([v, l]) => (
                    <option value={v} key={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Model
                <input
                  name="model"
                  required
                  defaultValue={provider?.model}
                  placeholder="Model identifier"
                />
              </label>
            </div>
            <label>
              Custom API endpoint
              <input
                name="endpoint"
                type="url"
                defaultValue={provider?.endpoint}
                placeholder="https://api.example.com/v1"
              />
              <small>
                Only used by custom providers. Local endpoints may use HTTP;
                credentials should only be sent over trusted networks.
              </small>
            </label>
            <label>
              {provider
                ? "Replace API key (leave blank to keep current key)"
                : "API key"}
              <input name="key" type="password" autoComplete="new-password" />
              <small>Saved keys are encrypted and never shown again.</small>
            </label>
            <div className="provider-data-note">
              <Shield size={17} />
              <p>
                <strong>What gets sent</strong>
                <br />
                Pull request diffs and relevant source files are sent to this
                provider. Mummy does not execute repository code.
              </p>
            </div>
            <div className="form-actions">
              <Button kind="primary" type="submit">
                <Activity size={15} />
                Save and test provider
              </Button>
              {provider &&
                !data.repositories.some((r) => r.provider === provider.id) && (
                  <PostForm data={data} intent="deleteProvider">
                    <input type="hidden" name="id" value={provider.id} />
                    <Button kind="danger" type="submit">
                      <Trash2 size={15} />
                      Delete provider
                    </Button>
                  </PostForm>
                )}
            </div>
          </PostForm>
        </section>
      </>
    );
  return (
    <>
      <PageTitle
        eyebrow="Inference"
        title="Providers"
        detail="Choose where Mummy sends review context."
        actions={
          <LinkButton href="/providers/new" kind="primary">
            <Plus size={16} />
            Add provider
          </LinkButton>
        }
      />
      {data.providers.length ? (
        <div className="entity-grid">
          {data.providers.map((p) => (
            <a className="entity-card" href={`/providers/${p.id}`} key={p.id}>
              <div className="entity-head">
                <span className="repo-icon">
                  <Bot size={19} />
                </span>
                <Status value={p.tested ? "tested" : "needs testing"} />
              </div>
              <h2>{p.name}</h2>
              <p className="provider-model">{p.model}</p>
              <div className="entity-meta">
                <span>{humanize(p.kind)}</span>
                <span>{p.endpoint || "Default endpoint"}</span>
                <span>
                  {data.repositories.filter((r) => r.provider === p.id).length}{" "}
                  repositories
                </span>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <Empty
          icon={Bot}
          title="No inference provider"
          detail="Add OpenAI, OpenRouter, OpenCode Go or a compatible endpoint to review pull requests."
          action={
            <LinkButton href="/providers/new" kind="primary">
              <Plus size={15} />
              Add provider
            </LinkButton>
          }
        />
      )}
    </>
  );
}

function Settings({ data }: { data: View }) {
  return (
    <>
      <PageTitle
        eyebrow="Instance"
        title="Settings"
        detail="Connection status and instance-wide controls."
      />
      <div className="settings-stack">
        <section className="panel settings-card">
          <div className="settings-icon">
            <GitPullRequest />
          </div>
          <div className="settings-content">
            <div className="settings-heading">
              <h2>GitHub App</h2>
              <Status value={data.github ? "configured" : "not configured"} />
            </div>
            <p className="muted">
              {data.github
                ? "Sync to test credentials and discover installations. Check webhook delivery in GitHub."
                : "Add your GitHub App details in the server environment to connect repositories."}
            </p>
            <div className="setting-detail">
              <span>Webhook URL</span>
              <code>{data.url}/webhooks/github</code>
            </div>
            <div className="setting-detail">
              <span>Events</span>
              <span>Pull requests · Installations · Repository access</span>
            </div>
            <PostForm data={data} intent="sync">
              <Button>
                <RefreshCw size={15} />
                Test and sync GitHub
              </Button>
            </PostForm>
          </div>
        </section>
        <section className="panel settings-card">
          <div className="settings-icon">
            <Activity />
          </div>
          <div className="settings-content">
            <div className="settings-heading">
              <h2>Automation</h2>
              <Status value={data.paused ? "paused" : "active"} />
            </div>
            <p className="muted">
              {data.paused
                ? "New reviews are paused until you resume the worker."
                : "Enabled repositories are receiving eligible review jobs."}
            </p>
            <PostForm data={data} intent="pause">
              <Button kind={data.paused ? "primary" : "secondary"}>
                {data.paused ? <Play size={15} /> : <Pause size={15} />}
                {data.paused ? "Resume automation" : "Pause all automation"}
              </Button>
            </PostForm>
          </div>
        </section>
        <section className="panel settings-card">
          <div className="settings-icon">
            <KeyRound />
          </div>
          <div className="settings-content">
            <div className="settings-heading">
              <h2>Inference providers</h2>
              <span>{data.providers.length} configured</span>
            </div>
            <p className="muted">
              Provider credentials are encrypted in the instance database. Saved
              credentials are not returned to the dashboard.
            </p>
            <a className="button button-secondary" href="/providers">
              Manage providers <ArrowRight size={15} />
            </a>
          </div>
        </section>
        <section className="panel settings-card">
          <div className="settings-icon">
            <LogOut />
          </div>
          <div className="settings-content">
            <div className="settings-heading">
              <h2>Administrator session</h2>
            </div>
            <p className="muted">Sign out of this dashboard on this device.</p>
            <PostForm data={data} intent="logout">
              <Button>Sign out</Button>
            </PostForm>
          </div>
        </section>
      </div>
    </>
  );
}

function NotFound() {
  return (
    <>
      <PageTitle
        title="Page not found"
        detail="That Mummy page does not exist."
      />
      <LinkButton href="/" kind="primary">
        Back to overview
      </LinkButton>
    </>
  );
}
export default function Dashboard({ data }: { data: View }) {
  const location = useLocation();
  const path = location.pathname;
  if (path === "/setup") return <Setup data={data} />;
  if (path === "/login") return <Setup data={data} login />;
  let page: React.ReactNode;
  if (path === "/")
    return (
      <>
        <Navigation data={data} />
        <Inbox data={data} />
      </>
    );
  else if (path === "/reviews") page = <Reviews data={data} />;
  else if (/^\/reviews\/\d+$/.test(path))
    page = <ReviewDetail data={data} id={Number(path.split("/")[2])} />;
  else if (path === "/repositories") page = <Repositories data={data} />;
  else if (/^\/repositories\/\d+$/.test(path))
    page = <Repositories data={data} selected={Number(path.split("/")[2])} />;
  else if (path === "/profiles") page = <Profiles data={data} />;
  else if (path === "/profiles/new") page = <Profiles data={data} create />;
  else if (/^\/profiles\/\d+$/.test(path))
    page = <Profiles data={data} selected={Number(path.split("/")[2])} />;
  else if (path === "/providers") page = <Providers data={data} />;
  else if (path === "/providers/new") page = <Providers data={data} create />;
  else if (/^\/providers\/\d+$/.test(path))
    page = <Providers data={data} selected={Number(path.split("/")[2])} />;
  else if (path === "/settings") page = <Settings data={data} />;
  else page = <NotFound />;
  return (
    <>
      <Navigation data={data} />
      <main className="content">
        <Notice data={data} />
        {page}
      </main>
    </>
  );
}
