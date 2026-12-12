# Build and acceptance plan

Implement one working path at a time. Use deterministic fake GitHub and inference servers for development. Keep live credentials and external writes out of the default test suite.

## Milestones

1. **Boot and persist.** Verify React Router v8, the Node LTS runtime, native SQLite driver and AI SDK compatibility. Pin versions and commit a lockfile. Build the custom server, migration runner, health routes, setup, login and dashboard shell. Demonstrate a restart with an existing administrator.
2. **Complete a simulated review.** Seed a synthetic installation, repository and provider in tests. Send a signed fixture through the actual webhook, durable queue, review engine and comment publisher. Show the resulting history and detail page. This is the first end-to-end demo.
3. **Connect real services.** Build the GitHub App enrollment guide, installation discovery, provider probes, profile editing, repository activation and manual reruns. Verify a comment on an operator-authorized sandbox PR before expanding permissions.
4. **Enable controlled automation.** Implement the pure decision table, prerequisite checks, approval, CI polling, guarded merge and recovery. Exercise races and ambiguous writes with fakes before opt-in live testing.
5. **Package for self-hosting.** Ship a non-root container, Compose example, migration and restore guide, and CI checks. Validate an empty volume, upgrade, backup and restore. Record supported provider models and tested API versions.

## Acceptance matrix

These are planned tests. No implementation or test results are implied.

| ID | Exercise | Expected outcome |
| --- | --- | --- |
| R1-A | Race two valid setup requests, then try setup again | Exactly one administrator, setup closed |
| R1-B | Visit protected routes anonymously, submit a forged form, inspect client data | Access denied, no state change, no secrets |
| R1-C | Install a repository, then enable it with a tested provider | No work before activation, default Comment afterward |
| R1-D | Edit a profile shared by two automated repositories | Affected names shown, old decisions invalidated, renewed confirmation required |
| R2-A | Invalid signature, replayed delivery, simultaneous equivalent events | Invalid request rejected, one durable job for valid work |
| R2-B | Draft becomes ready, two rapid pushes arrive out of order | Only newest eligible head publishes |
| R2-C | Pause, close, or uninstall during inference | No subsequent publication |
| R3-A | Paginated PR with rename, deletion and hostile instructions | Correct paths and sides, only scoped reads, no elevation |
| R3-B | Missing patch, oversized file, partial page or exhausted budget | Incomplete coverage visible, never approve |
| R3-C | Model asks to read a missing or unreadable supplemental path | Error returned to the model, run continues, no crash |
| R4-A | Model returns bad JSON, invented file or invalid line | No automation, invalid line preserved as summary finding |
| R4-B | Blocking finding falls beyond inline cap | Summary records overflow, policy still blocks |
| R5-A | Clean result in each mode, then repeat with a fork or protected path | Only eligible modes approve, exceptions comment only |
| R5-B | Threshold equals finding severity or requirements are unmet | Explanation and comment, no approval |
| R5-C | Crash after GitHub accepts a review before SQLite records it | Reconcile remote ID or flag uncertainty, no duplicate |
| R6-A | Required CI pending, failed, skipped, then passing in separate runs | Only eligible passing run merges |
| R6-B | Push between approval and merge, dismiss approval, or remove protection | No merge of unreviewed changes |
| R6-C | Return a merge conflict or unknown response | Verify remote state, no blind retry |
| Ops-A | Restart mid-job, expire lease, simulate rate limiting | Fenced recovery, bounded retry, no duplicate actions |
| Ops-B | Restore backup with matching key and worker paused | Integrity check passes, credentials usable, pending intents reconciled |
| UI-A | Complete setup and inspect a failed run on mobile and keyboard only | Labelled controls, visible focus, actionable failure and rerun |

## Release evidence

Provide npm scripts for type checking, linting, Vitest, Playwright, production build and startup. Run them from a clean checkout with npm ci. Verify the packaged container separately. Document the actual commands in the README when available.

For live validation, use a disposable repository explicitly authorized for bot writes. Record the reviewed SHA, GitHub review ID, actual branch rules and merge outcome. Distinguish simulated tests from live provider and GitHub checks. Keep unverified automation disabled.
