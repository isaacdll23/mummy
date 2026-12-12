# Implementation checkpoints

This is the first working pass. The [acceptance matrix](build-plan.md) remains the release target. Use a disposable GitHub repository before trusting automation on production code.

| Checkpoint | Implemented | Evidence and remaining gates |
| --- | --- | --- |
| 1. Boot and persist | React Router 8, Node 24, migrations, Argon2id enrollment, sessions, CSRF, responsive dashboard | Local Chromium ran enrollment, profile creation, pause, logout and login. Restart retained the administrator. |
| 2. Review a synthetic PR | Signed webhook, deduplication, leased SQLite jobs, coverage and line checks, review history and publication intents | Vitest uses real temporary databases, fake GitHub calls and synthetic provider responses. No repository checkout. |
| 3. Connect services | GitHub App sync, protected credential storage, provider probe, reusable profiles, repository selection, manual reviews | Network adapters implemented. Live installation, model compatibility and a real GitHub comment remain unverified. |
| 4. Control writes | Default comment mode, opt-in approval, branch protection inspection, strict CI and squash merge guarded by SHA, uncertain delivery reconciliation | Simulated tests cover stale commits, hidden findings, pause, CI failures, merge and interrupted writes. Verify App permissions, branch rules, and actual review dismissal on a sandbox. |
| 5. Package | Compose, non-root image, local data volume, readiness and liveness | Image built and exercised with synthetic secrets. Restore from an independent backup and an upgrade from an earlier release remain untested. |

## Implementation choices

- Node 24 supplies SQLite and Argon2id. Versioned SQL in app/.server/store.ts runs transactionally. Review rows also serve as queue records. Run snapshots retain profile, policy and model information.
- The React Router Express adapter in server/index.mjs serves production assets and derives the public request origin from MUMMY_URL. The in-process worker starts with the production server. Development initializes on first request.
- Provider presets use the Chat Completions HTTP interface. A model must accept JSON mode and tool calls. The synthetic probe can consume paid usage. OpenCode Go sends a stable session header for each conversation. Only the pinned read_file tool is exposed.
- The dashboard uses local CSS and Lucide icons. It loads retained history in memory. Large installations will need server-side pagination. The lint script runs Oxlint and Prettier. Vitest enforces 70% aggregate backend coverage for each metric. Typecheck runs the TypeScript compiler separately.
- Profile edits and changes to provider credentials, models or destinations reset affected repositories to comment mode. Pausing cancels pending runs. Resume and request a fresh review for a missed PR. Uncertain writes block new work on that PR until reconciliation or operator resolution.
- Missing coverage or invalid model output stops the run locally. No partial GitHub review is posted. A failed supplemental read is returned to the model as a tool error so it can continue. The stored reason names the specific failure (model coverage, read or time budget, invalid output) instead of one generic message. Merge checks require classic branch protection and an identifiable GitHub App source for each check. Unsupported rules and checks cannot authorize a merge.

## Next validation

1. Install a dedicated GitHub App on an approved sandbox and sync it. Start with a low-cost provider and a small text-only PR. Confirm one signed delivery, one review on the expected SHA and valid inline anchors.
2. Repeat with a force push, binary patch, fork, protected path and interrupted provider. Check no unintended approval is issued. Verify quota behavior for the selected provider.
3. With explicit permission for sandbox writes, test approvals and merges separately. Verify stale dismissal, strict checks and blocked merges on the actual GitHub configuration. Leave automation disabled on real repositories until this passes.
4. Exercise the backup and restore procedure on a separate volume. Verify the operator can sign in and retest the saved provider key.
