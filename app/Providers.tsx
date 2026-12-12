import { useState } from "react";
import { useFetcher, useLocation } from "react-router";
import {
  ArrowUpRight,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CodeXml,
  Network,
  Plus,
  Server,
  ShieldCheck,
  Hexagon,
  LoaderCircle,
  CircleAlert,
  KeyRound,
} from "lucide-react";
import type { View } from "./view";
import "./providers.css";

const presets = {
  opencode: {
    label: "OpenCode Go",
    icon: CodeXml,
    host: "opencode.ai",
    href: "https://opencode.ai/console",
    hint: "Go workspace key",
  },
  openai: {
    label: "OpenAI",
    icon: Hexagon,
    host: "api.openai.com",
    href: "https://platform.openai.com/api-keys",
    hint: "Project API key",
  },
  openrouter: {
    label: "OpenRouter",
    icon: Network,
    host: "openrouter.ai",
    href: "https://openrouter.ai/settings/keys",
    hint: "OpenRouter API key",
  },
  custom: {
    label: "Custom",
    icon: Server,
    host: "",
    href: "",
    hint: "OpenAI-compatible",
  },
};
type Kind = keyof typeof presets;
type Provider = View["providers"][number];
function Glyph({ kind }: { kind: Kind }) {
  const Icon = presets[kind].icon;
  return (
    <span className={"pv-icon " + kind}>
      <Icon size={21} />
    </span>
  );
}
export default function Providers({
  data,
  selected,
  create,
}: {
  data: View;
  selected?: number;
  create?: boolean;
}) {
  const query = new URLSearchParams(useLocation().search);
  const verified = data.providers.find(
    (p) => String(p.id) === query.get("verified"),
  );
  const saved = data.providers.find((p) => p.id === selected);
  if (selected && !saved)
    return <a href="/providers">Provider unavailable. Return to providers</a>;
  if (create || saved)
    return <Editor key={selected || "new"} data={data} saved={saved} />;
  return (
    <div className="pv">
      <div className="page-title">
        <div>
          <h1>Providers</h1>
          <p>Choose where Mummy sends pull request diffs and source context.</p>
        </div>
        <a href="/providers/new" className="button button-primary">
          <Plus size={17} />
          Add provider
        </a>
      </div>
      {verified && (
        <div className="pv-success" role="status">
          <CheckCircle2 size={20} />
          <div>
            <b>{verified.name} saved</b>
            <br />
            The model called a tool and returned a valid sample review.
          </div>
          <a href="/repositories">
            Configure repositories <ArrowRight size={15} />
          </a>
        </div>
      )}
      <div className="pv-cards">
        {data.providers.map((p) => {
          const kind = p.kind as Kind;
          const count = data.repositories.filter(
            (r) => r.provider === p.id,
          ).length;
          return (
            <a className="pv-card" href={"/providers/" + p.id} key={p.id}>
              <div className="pv-line">
                <Glyph kind={kind} />
                <div>
                  <b>{p.name}</b>
                  <span>{presets[kind].label}</span>
                </div>
                <small className={p.tested ? "pv-pass" : ""}>
                  {p.tested ? (
                    <>
                      <CheckCircle2 size={14} />
                      Test passed
                    </>
                  ) : (
                    "Untested"
                  )}
                </small>
              </div>
              <dl>
                <dt>Model</dt>
                <dd>{p.model}</dd>
                <dt>Destination</dt>
                <dd>{new URL(p.endpoint).host}</dd>
              </dl>
              <footer>
                {count === 0
                  ? "No repositories linked"
                  : count === 1
                    ? "1 repository"
                    : count + " repositories"}
                <span>
                  Manage <ChevronRight size={15} />
                </span>
              </footer>
            </a>
          );
        })}
      </div>
      {!data.providers.length && (
        <div className="pv-empty">
          <KeyRound />
          <h2>Connect your first provider</h2>
          <p>
            Bring an API key or connect a local model. Mummy checks
            compatibility with a sample review before saving.
          </p>
          <a href="/providers/new" className="button button-primary">
            Get started <ArrowRight size={16} />
          </a>
        </div>
      )}
    </div>
  );
}
function Editor({ data, saved }: { data: View; saved?: Provider }) {
  const [kind, pick] = useState<Kind>((saved?.kind as Kind) || "opencode");
  const [name, rename] = useState(saved?.name || "OpenCode Go");
  const [model, select] = useState(saved?.model || "");
  const [key, setKey] = useState("");
  const [endpoint, setEndpoint] = useState(
    saved?.kind === "custom" ? saved.endpoint : "",
  );
  const [list, setList] = useState<string[]>([]),
    [manual, setManual] = useState(false);
  const [loading, setLoading] = useState(false),
    [warning, warn] = useState("");
  const save = useFetcher<{ error?: string }>();
  const busy = save.state !== "idle";
  const preset = presets[kind],
    go = kind === "opencode",
    custom = kind === "custom";
  const same =
    saved?.kind === kind &&
    (!custom || saved.endpoint === endpoint.replace(/\/+$/, ""));
  const affected = data.repositories.filter(
    (r) => r.provider === saved?.id && r.mode !== "comment",
  );
  const changed = !same || !!key.trim() || model.trim() !== saved?.model;
  const [dirty, setDirty] = useState(false);
  const reset = () => {
    setList([]);
    warn("");
    setManual(false);
  };
  async function load() {
    setLoading(true);
    reset();
    setDirty(true);
    try {
      const response = await fetch("/api/go-models", {
        method: "POST",
        body: new URLSearchParams({
          intent: "models",
          kind,
          key,
          id: String(saved?.id || ""),
          csrf: data.csrf,
        }),
      });
      if (response.status === 401 || response.status === 403) {
        warn("Session expired. Sign in again.");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        warn(result.error);
        return;
      }
      setList(result.models);
      if (!result.models.includes(model)) select("");
    } catch {
      warn("Could not load models. Retry or enter the model ID manually.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="pv">
      <div className="breadcrumb">
        <a href="/providers">Providers</a>
        <ChevronRight size={14} />
        {saved ? "Manage" : "Connect"}
      </div>
      <h1>{saved ? "Manage provider" : "Add a provider"}</h1>
      <p>Connect a model that can read code and return structured reviews.</p>
      <save.Form
        method="post"
        onSubmit={() => setDirty(false)}
        onChange={() => setDirty(true)}
      >
        <input type="hidden" name="intent" value="provider" />
        <input type="hidden" name="csrf" value={data.csrf} />
        <input type="hidden" name="id" value={saved?.id || ""} />
        <fieldset disabled={busy || loading}>
          <legend>1 · Choose a provider</legend>
          <div className="pv-choices">
            {(Object.keys(presets) as Kind[]).map((k) => (
              <button
                type="button"
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  if (k === kind) return;
                  if (name === preset.label) rename(presets[k].label);
                  pick(k);
                  reset();
                  select("");
                  setKey("");
                  setDirty(true);
                }}
              >
                <Glyph kind={k} />
                <span>
                  <b>{presets[k].label}</b>
                  <span>{presets[k].hint}</span>
                </span>
              </button>
            ))}
          </div>
          <input type="hidden" name="kind" value={kind} />
        </fieldset>
        <div className="pv-layout">
          <section>
            <fieldset disabled={busy || loading}>
              <legend>2 · Connection details</legend>
              <label>
                Display name
                <input
                  required
                  maxLength={80}
                  name="name"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              {custom && (
                <label>
                  API base URL
                  <input
                    name="endpoint"
                    type="url"
                    required
                    value={endpoint}
                    placeholder="http://ollama:11434/v1"
                    onChange={(e) => {
                      setEndpoint(e.target.value);
                      setKey("");
                    }}
                  />
                  <small>
                    Use a server-accessible URL. HTTP sends code and credentials
                    without encryption.
                  </small>
                </label>
              )}
              <label>
                API key{custom ? " (optional)" : ""}
                <input
                  name="key"
                  type="password"
                  autoComplete="new-password"
                  required={!same && !custom}
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value);
                    reset();
                  }}
                  placeholder={
                    same
                      ? "Leave blank to reuse the saved key"
                      : "Paste your API key"
                  }
                />
              </label>
              {go && (
                <div className="pv-tools">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={load}
                    disabled={!key.trim() && !same}
                  >
                    {loading ? "Loading models…" : "Load models"}
                  </button>
                  <span>
                    {list.length
                      ? list.length + " models available"
                      : "Lists models available to your Go key."}
                  </span>
                </div>
              )}
              {warning && (
                <div className="pv-error" role="alert">
                  {warning}
                </div>
              )}
              <label>
                {list.length && !manual ? "Model" : "Model ID"}
                {list.length && !manual ? (
                  <select
                    name="model"
                    required
                    value={model}
                    onChange={(e) => select(e.target.value)}
                  >
                    <option value="">Select a chat model</option>
                    {list.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    name="model"
                    required
                    maxLength={200}
                    value={model}
                    onChange={(e) => select(e.target.value)}
                    placeholder={
                      go
                        ? "Load models above or enter an exact ID"
                        : "Enter the provider’s model ID"
                    }
                  />
                )}
              </label>
              {!!list.length && (
                <button
                  type="button"
                  className="pv-link"
                  onClick={() => {
                    setManual(!manual);
                    select("");
                    setDirty(true);
                  }}
                >
                  {manual ? "Choose from list" : "Enter ID manually"}
                </button>
              )}
            </fieldset>
            <div className="pv-validation">
              <h2>3 · Verify compatibility</h2>
              <p>
                Mummy asks the model to read a sample file and return a JSON
                review. This uses provider quota and sends no repository data.
              </p>
              {!!affected.length && changed && (
                <div role="status" className="pv-error">
                  Saving changes resets automation to comment mode for{" "}
                  {affected.map((r) => r.name).join(", ")}.
                </div>
              )}
              {busy ? (
                <div role="status" className="pv-tools">
                  <LoaderCircle size={17} />
                  Testing tool calls and review format…
                </div>
              ) : (
                !dirty &&
                save.data?.error && (
                  <div className="pv-error" role="alert">
                    <CircleAlert size={17} />
                    <div>
                      <b>Could not save provider</b>
                      <br />
                      {save.data.error}
                    </div>
                  </div>
                )
              )}
              <div className="pv-tools">
                <button
                  type="submit"
                  disabled={busy || loading}
                  className="button button-primary"
                >
                  {busy
                    ? "Testing…"
                    : saved && !changed && name === saved.name
                      ? "Retest connection"
                      : "Test and save"}
                </button>
                <a href="/providers">Cancel</a>
              </div>
            </div>
          </section>
          <aside>
            <Glyph kind={kind} />
            <h2>{preset.label} setup</h2>
            {go ? (
              <ol>
                <li>
                  Open the account menu in the OpenCode Console and choose{" "}
                  <b>Account</b>.
                </li>
                <li>
                  Under <b>Personal API keys</b>, click <b>Add API key</b>.
                  Choose the workspace with your Go subscription and create the
                  key.
                </li>
                <li>
                  Paste the key here and click <b>Load models</b>. Choose a chat
                  model that supports tool calls.
                </li>
              </ol>
            ) : (
              <p>
                {custom
                  ? "Use an OpenAI-compatible server supporting Chat Completions, tool calls and JSON mode. Leave the key empty if authentication is disabled."
                  : "Create an API key with inference access, then copy the exact model ID from the provider catalog."}
              </p>
            )}
            {preset.href && (
              <a
                className="pv-link"
                target="_blank"
                rel="noreferrer"
                href={preset.href}
              >
                Open {go ? "OpenCode Console" : preset.label + " keys"}{" "}
                <ArrowUpRight size={15} />
              </a>
            )}
            <div className="pv-note">
              <ShieldCheck size={18} />
              <div>
                <b>{preset.host || "Custom destination"}</b>
                <p>
                  Keys are encrypted on this server. Once linked, reviews send
                  diffs and selected files to this provider.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </save.Form>
      {saved && !data.repositories.some((r) => r.provider === saved.id) && (
        <form
          method="post"
          onSubmit={(e) => {
            if (!confirm("Delete this provider?")) e.preventDefault();
          }}
        >
          <input type="hidden" name="csrf" value={data.csrf} />
          <input type="hidden" name="id" value={saved.id} />
          <button
            className="button button-danger"
            name="intent"
            value="deleteProvider"
          >
            Delete provider
          </button>
        </form>
      )}
    </div>
  );
}
