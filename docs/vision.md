# Vision

A solo maintainer should be able to leave a repository unattended for a weekend and return to a short, useful review on each new PR. If Mummy took an action, the maintainer should be able to explain why. If the provider went offline, the maintainer should be able to see which reviews still need attention.

## Who v1 serves

One operator manages a Mummy instance on a home server or VPS. They may manage several repositories and GitHub App installations. Contributors interact entirely through GitHub. They need no Mummy account.

## Design commitments

- **Useful feedback first.** Tie each finding to changed behavior, evidence, and a suggested next step. Silence is preferable to speculative comments.
- **The maintainer controls authority.** A profile describes judgement. A separate repository policy determines what the bot may do. Editing a shared prompt must never silently enable writes on other repositories.
- **Keep operation small.** One container, one local data volume, one backup procedure. A restart should preserve work. No managed queue, hosted database, or mandatory telemetry.
- **Keep the reviewer isolated.** Read immutable GitHub objects on demand. Never check out or execute contributor code. CI remains responsible for builds and tests.
- **Make data movement visible.** Show the destination model and provider before activating a repository. Self-hosting the app still sends selected code to the configured inference service. A local endpoint keeps that inference on the operator's network.

## Release boundary

Ship GitHub.com, a single administrator, reusable profiles, per-repository policies, provider configuration, review history, manual reruns, and opt-in automation. Support OpenAI, OpenRouter, OpenCode Go and a configurable OpenAI-compatible endpoint subject to capability checks.

Defer multi-user roles, billing, GitLab, GitHub Enterprise Server, code generation, shell tools, vector indexes, incremental reuse of findings, repository YAML overrides, and chat commands. Review every new eligible head from scratch. Keep policy in the dashboard for v1.

## How to judge the first release

Run a small pilot in comment mode. Inspect finding usefulness, missed regressions, time to first review, provider usage and incomplete runs. Replay known bad changes before enabling approval. A useful pilot includes a provider outage, a force push during inference, and a restart during publication. Each must leave an understandable history and no unauthorized merge.
