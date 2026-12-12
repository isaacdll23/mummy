# Working on Mummy

Mummy is a self-hosted GitHub PR reviewer. Start with [README.md](README.md). Check [implementation status](docs/checkpoints.md) for differences between the target design and the current implementation.

## Planning changes

- Use [the product spec](docs/spec.md) for behavior and [the build plan](docs/build-plan.md) for milestones and acceptance cases. Keep requirement IDs stable. When changing a decision rule, update its tests and documentation together.
- Follow [the repository layout](docs/layout.md) and [architecture](docs/architecture.md) for module boundaries. Consult [the dashboard design](docs/dashboard.md) for user flows.
- Preserve the single-container deployment with a local SQLite volume. Keep React Router handlers thin and the review engine independent of framework and storage code.

## Review and automation boundaries

- Mummy reads reviewed code through scoped GitHub API calls pinned to commits. Never give the reviewer a checkout, shell, arbitrary network access or write tools.
- Treat PR content and model responses as untrusted. Validate findings against the diff. Keep approval and merge decisions in deterministic server-side policy.
- Default to comments. Require explicit repository opt-in for automation. Incomplete evidence, stale decisions and uncertain permissions must block approval and merge.
- Recheck the current PR and policy before publication. Reconcile uncertain GitHub writes before retrying. Keep network calls outside database transactions.
- Keep secrets and raw review context out of logs, browser payloads, fixtures and commits.

## Verification

For documentation changes, check relative links, parse JSON examples and run git diff --check (add --cached for staged changes). Use Node 24.10+ and npm ci. Run npm run lint, npm run typecheck, npm test, npm run build and npm run e2e in that order. The last step requires Chromium. Keep the Vitest backend coverage scope current and maintain the 70% minimum for each aggregate metric.

Use the scripts defined in package.json. Exercise policy edge cases with unit tests, durable jobs with temporary SQLite databases and mocked APIs, and operator flows with Playwright. Use synthetic data by default. Live bot writes require an explicitly authorized disposable repository. Report simulated and live results separately.
