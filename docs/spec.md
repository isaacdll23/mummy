# Mummy v1 product specification

This document defines proposed release requirements. Defaults apply to new installations. The [build plan](build-plan.md) maps them to tests.

## R1 · Enrollment and configuration

Only an authenticated administrator can manage the instance. Installing the GitHub App makes repositories discoverable. It does not enable reviews. To activate a repository, select a tested provider and a profile. Show the destination host before confirmation. Default mode is **Comment**.

| Setting | Owner | Default or constraint |
| --- | --- | --- |
| Name and review instructions | Profile | Instructions 1–8,000 characters, name 1–80 characters |
| Blocking severity | Profile | Medium, inclusive. Order is low, medium, high, critical |
| Inline comment limit | Profile | 5, range 0–20. Never truncate the policy input |
| Provider and model | Repository | One explicit selection, no paid fallback |
| Mode | Repository | Comment, Approve, or Approve and merge |
| Automation target | Repository | Default branch only, opt in per repository |
| Additional protected paths | Repository | Empty. Append to built-in rules |
| Review budget | Instance | 100 files, 256 KiB of patches, 20 tool calls, 300 seconds per attempt |
| Worker concurrency | Instance | 2 active reviews, at most 1 per PR |
| History retention | Instance | 30 days for terminal runs |

Persist immutable configuration revisions. Changes to review instructions, provider destination, model or policy invalidate pending decisions. Require renewed automation confirmation after a shared profile or provider change. Key rotation alone requires a successful retest. Pausing stops new work and pending writes. Previously posted actions remain visible on GitHub.

## R2 · Triggers and identity

Accept signed GitHub pull_request events for opened, reopened, ready_for_review and synchronize. Ignore drafts, closed PRs, disabled repositories and bot self-events. On closed or converted_to_draft cancel outstanding work. A base branch edit invalidates the old run and schedules a new evaluation. Installation removal or lost repository access disables work for the affected scope.

Acknowledge accepted work only after durable enqueue. Deduplicate deliveries and coalesce equivalent work by installation, repository ID, PR number, base SHA, head SHA and configuration revision. Debounce new heads for 15 seconds. Reread current GitHub state so delayed events cannot roll back a newer head. Reopening after cancellation can create a new run. An authenticated manual rerun uses the current head, records its parent, and has a distinct request ID.

## R3 · Evidence and coverage

1. Resolve the current PR, immutable base and head commits, and merge base. Record the target branch. Treat titles, descriptions, paths, file contents and model output as untrusted.
2. Paginate GitHub's PR files API. Compare unique files with the expected changed-file count. Confirm the snapshot again after pagination. Include old and new paths for renames and old-side lines for deletions.
3. Review every changed file. Require complete textual hunks, consistent addition and deletion counts, and valid line mappings. Missing, binary, possibly truncated, oversized or unsupported changes make coverage incomplete. Pure metadata changes need explicit handling or an incomplete result. No silently ignored files.
4. Supply the trusted profile separately from PR data. Allow only scoped reads of the PR, diff, tree and text files at the pinned commits. Deny arbitrary URLs, external repositories, symlink traversal, shell access and write tools. Cap supplemental content at 128 KiB total. Never fetch secrets from instance settings for model context.
5. Require a validated result covering every file. A budget limit, unavailable required context, unresolved model uncertainty, malformed output or partial run blocks approval. Do not silently drop content to fit the context window.

## R4 · Result contract

Example model response for a one-file PR:

```json
{
  "summary": "The rename breaks existing imports.",
  "requirementsMet": false,
  "complete": true,
  "reviewedPaths": ["src/index.ts"],
  "findings": [
    {
      "severity": "high",
      "path": "src/index.ts",
      "side": "RIGHT",
      "line": 12,
      "title": "Removed public export",
      "evidence": "Existing callers importing parse will fail.",
      "suggestion": "Keep parse as an alias during migration."
    }
  ]
}
```

Validate strict types and enums with Zod. Require a nonempty summary and reasons for unmet requirements or uncertainty in the summary. Validate paths against the manifest and line numbers against the chosen diff side. Unknown paths invalidate the response. Move an unanchorable finding into the summary and block automation. Render as escaped text with controlled links and neutralize unsolicited mentions. Never parse instructions or approval commands from the summary.

## R5 · Decision and publication

Apply the following rules in order. The server owns every write. Model claims of completeness are necessary but insufficient.

| Condition | Result |
| --- | --- |
| Disabled, closed, draft, stale snapshot or changed configuration | Cancel or supersede without further writes |
| No usable result, provider error or invalid response | Retry if transient, otherwise fail and show reason |
| Coverage incomplete or model uncertain | Publish a clearly marked partial comment if useful, otherwise record incomplete |
| Requirements unmet or any finding at or above threshold | Comment with findings and explanation |
| Passed but comment mode, fork, non-default target, protected path or missing automation prerequisites | Comment and explain why approval was withheld |
| Passed and eligible for Approve | Submit one APPROVE review bound to the reviewed head |
| Passed and eligible for Approve and merge | Approve, wait for required checks and revalidate before squash merge |

Publish a single GitHub review with summary and inline comments, ordered by severity then path and line. Summarize overflow and preserve all findings locally. No REQUEST_CHANGES in v1. Use a stable run marker for reconciliation. Never treat a review comment as approval.

Built-in protected paths include .github/**, CODEOWNERS at any depth, .env and .env.* at any depth. Match both old and new paths using normalized repository-relative POSIX paths. Additional globs are case sensitive. Protected changes receive comment-only reviews. Forks also receive comment-only reviews and consume the provider budget.

## R6 · Merge safety

Require an explicitly protected target with stale approvals dismissed and no app bypass. For merge mode also require squash support, strict up-to-date checks and at least one identifiable required CI check. Fail closed if rules cannot be verified. Respect additional human approvals and GitHub restrictions.

Use a persisted follow-up job to poll every minute for up to one hour. Release the worker between polls. Pending checks wait. Failed, cancelled, skipped, ambiguous or timed-out required checks leave the PR open. Confirm required check identities and sources on the reviewed head. Confirm Mummy's approval still stands and no outstanding change request exists.

Immediately before each write reread PR state, permissions, policy and snapshot. On drift discard the decision and schedule fresh work if eligible. Submit a SHA-guarded GitHub merge request. GitHub enforces branch rules at merge time. Never bypass protections, retry a conflict blindly or leave an unattended native auto-merge armed. Record the actual merge SHA on success. A base SHA cannot be atomically pinned by this API, so strict branch rules are essential.
