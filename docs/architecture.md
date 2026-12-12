# Architecture and operations

## Runtime

One Node.js process runs React Router v8 Framework Mode and an embedded async worker. A custom server entry owns startup and shutdown. The web application and worker call shared TypeScript services. Use React Router resource routes for webhooks and health checks. Use the built-in Node SQLite driver with versioned SQL for durable state. Verify compatible package versions in the first build.

```mermaid
flowchart LR
  Admin -->|HTTPS| Web
  GitHub -->|signed event| Web
  subgraph Container
    Web[React Router] --> DB[(SQLite)]
    Worker --> DB
    Worker --> Engine[Review engine]
    Engine --> Policy[Policy evaluator]
  end
  Engine -->|scoped reads| GitHub
  Engine -->|selected context| Provider
  Worker -->|authorized actions| GitHub
```

The diagram shows logical components. SQLite lives on the local /data volume. Reviewed repositories never need a working directory. Keep patches and source context in memory. Persisted findings may quote code and need the same protection as the repository.

## Ingress and identity

- Terminate HTTPS at the operator's reverse proxy. Only POST /webhooks/github needs public ingress. Keep the dashboard private where possible.
- Set MUMMY_URL, MUMMY_SECRET, MUMMY_BOOTSTRAP_TOKEN and GitHub App ID, private key and webhook secret via deployment secrets. Support mounted secret files. Use a random 32-byte encryption key stored outside /data. Refuse insecure defaults.
- On first setup verify the bootstrap token, atomically create one admin with an Argon2id password hash, and permanently close enrollment. Rate limit login. Store hashed opaque session tokens, expire after 24 hours and revoke on logout. Use Secure, HttpOnly, SameSite cookies, CSRF tokens and origin validation for browser mutations. Authorize every loader and action separately.
- Validate the raw webhook body using HMAC-SHA256 and constant-time comparison before parsing. Reject invalid signatures with 401, malformed events with 400. Return 202 after commit, 204 for ignored or duplicate events and 503 on transient storage failure. Record delivery IDs. Surface missed deliveries for manual redelivery since GitHub does not guarantee automatic retries.
- Subscribe to pull_request, installation and installation_repositories. Use short-lived installation tokens scoped to selected repositories. Request metadata read, contents read and pull requests write for reviews. Approval rule inspection may require administration read. Merge additionally needs contents write, checks read and commit statuses read. Verify actual permission and ruleset visibility before enabling each mode. Never grant bypass.

## Inference boundary

Use a Chat Completions adapter that accepts trusted instructions, untrusted evidence, read tools, cancellation and budget. Return structured results and optional usage. Probe tool calling and schema compliance with synthetic fixtures before enabling a model. A successful probe costs provider usage and does not prove review quality.

OpenAI and OpenRouter use their provider adapters. For [OpenCode Go](https://opencode.ai/console/go#api), confirm current model paths and subscription eligibility, identify Mummy with its own User-Agent and send a stable x-opencode-session per review conversation. Custom OpenAI-compatible endpoints can point to a local service reachable from the container. Require operator-approved destinations, disallow redirects and never use a URL supplied by a PR. Flag plain HTTP before enabling a local endpoint.

Encrypt keys with authenticated encryption using a fresh nonce per write and provider identity as associated data. Keep secrets, raw requests, model transcripts and installation tokens out of logs and client payloads. Do not send repository content to another provider on failure. Treat usage and cost as unknown when unavailable.

## Durable state

| Tables | Essential constraints and ownership |
| --- | --- |
| users, sessions, settings | Singleton operator, session expiry, pause state and bootstrap completion |
| installations, repositories | Stable GitHub IDs, installation scope, activation and branch |
| providers, profiles, policy_revisions | Encrypted credential, immutable non-secret settings snapshots, confirmation timestamp |
| deliveries, jobs | Unique delivery ID, work key, availability, attempts, lease owner and expiry |
| reviews, findings | Run ID, parent, commit pair, revision, coverage, verdict, reasons, usage and sanitized findings |
| publications | Unique run and action, intent state, GitHub ID, reviewed SHA and reconciliation outcome |

Index due jobs by state and availability, reviews by repository and time, and findings by run. Use foreign keys, WAL, synchronous FULL and a five-second busy timeout. Keep transactions short. Never hold one during network calls.

## Worker contract

1. Insert delivery and work in one transaction. Atomically claim a due job with a unique lease token, enforcing one active lease per PR. Renew a 60-second lease every 20 seconds. Fence updates by token and abort work on lease loss.
2. Resolve snapshot, review, evaluate policy and persist the result. Retry transient reads or inference up to three total attempts with exponential backoff and jitter. Honor Retry-After. Surface exhausted quotas and invalid credentials for operator action.
3. Commit a publication intent before a remote write. On timeout or crash, reconcile using the App author, run marker, commit and GitHub review or merge state. If uncertain, stop and flag the run. An operator can link a verified matching action or close the run unresolved. Never resend an ambiguous write automatically.
4. Resume expired leases at startup after reconciliation. On shutdown stop claims, cancel in-flight inference and leave durable work recoverable. A superseded job cannot publish. GitHub and SQLite share no atomic transaction, so recheck eligibility at the point of use.

Store execution (queued, running, waiting, completed, incomplete, failed, cancelled, superseded, uncertain), verdict (unknown, passed, findings) and publication history separately. An approved PR with expired CI wait remains approved and unmerged.

## Operation

Run migrations once before claiming work. GET /health/live reports process health. GET /health/ready checks schema, database access and worker heartbeat. Report provider outages in the dashboard without triggering container restart loops. Expose no sensitive diagnostics publicly.

Mount a local filesystem at /data, never a shared network database file. Back up /data/mummy.db with the SQLite online backup API and protect the encryption key separately. Restore with workers paused, check integrity, verify key access, and reconcile outstanding writes before resuming. Prune terminal history after retention, excluding unresolved intents. Retain delivery tombstones for at least the same period.
