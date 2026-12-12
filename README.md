# Mummy

Mummy is a self-hosted GitHub pull request reviewer. Bring an inference key, describe how you review code, and choose how much authority to give the bot on each repository.

**Status — design only.** This checkout contains the proposed v1 contract. There is no application, container image, or installation command yet.

## A first review

Imagine a small library where the maintainer wants feedback on backward compatibility and has little interest in formatting suggestions. They connect a provider, install the GitHub App on that library, and write a profile.

> Check changes to public exports against the previous release surface visible in the base commit. Flag removed exports and incompatible arguments. Include a concrete example of a caller that would break. Leave formatting to CI.

A contributor opens a PR that renames an export. Mummy reads the diff and relevant files through GitHub, then points to the change and gives a failing import example. The maintainer can see which commit, profile, and model produced the review. A follow-up push triggers a fresh review.

The first repository starts in comment mode. The maintainer can later opt into approval and then merging, independently for each repository.

## Design guide

| Document | Use it to |
| --- | --- |
| [Vision](docs/vision.md) | Understand the audience, scope, and tradeoffs |
| [Product spec](docs/spec.md) | Implement review behavior and decision rules |
| [Dashboard](docs/dashboard.md) | Build the screens, navigation, and interaction states |
| [Architecture](docs/architecture.md) | Trace data, permissions, jobs, and failure recovery |
| [Repository layout](docs/layout.md) | Place code and enforce module boundaries |
| [Build plan](docs/build-plan.md) | Deliver and verify the first release in stages |

The product spec governs behavior. The other documents describe how to implement and test it. Changes to automation defaults should update the decision table and its acceptance tests together.
