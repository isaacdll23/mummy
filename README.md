# Mummy

Mummy is a self-hosted GitHub pull request reviewer. Bring an inference key, describe how you review code, and choose how much authority to give the bot on each repository.

**Status — initial implementation.** The dashboard, review worker and container run locally. GitHub writes and provider inference have been exercised with synthetic responses. See [implementation checkpoints](docs/checkpoints.md) before activating automation.

## Run locally

Use Node 24.10 or newer in the Node 24 line. Install with `npm ci`. Set these environment variables in your shell or secret manager.

| Variable | Local value |
| --- | --- |
| MUMMY_URL | `http://127.0.0.1:5173` for development or `http://127.0.0.1:3000` for the production build |
| MUMMY_SECRET | Generate once with `openssl rand -hex 32`. Retain the same value for this database |
| MUMMY_BOOTSTRAP_TOKEN | Generate separately with `openssl rand -hex 32` and enter it on the first setup screen |
| MUMMY_DATA | Local data directory outside the checkout, defaulting to ./data |

Run `npm run dev -- --host 127.0.0.1` and open the configured URL. For the production server run `npm run build` followed by `npm start`. Use the [self-hosting guide](docs/deployment.md) for Docker Compose, TLS and GitHub App configuration. Development mode is for local use only.

## Verify changes

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. After building, run `npm run e2e` with Playwright Chromium installed or set CHROMIUM_PATH to a local Chromium executable. The browser test starts a separate server on port 3199 with a disposable database and synthetic credentials.

### Backend coverage

`npm run lint` runs Oxlint with warnings treated as failures, then Prettier. The Oxc parser also checks the policy module's runtime import boundaries in the test suite.

`npm test` runs Vitest with V8 coverage and fails if lines, branches, functions or statements fall below 70% across the backend as a whole. The measurement includes app/.server, the health and webhook routes, the entire mixed page module and the production server entry, including files never loaded by tests. Playwright coverage is separate and does not contribute to the threshold.

Open `coverage/index.html` for file-level details or read `coverage/coverage-summary.json` for machine-readable results. Update the include list in vitest.config.ts when adding backend routes outside the server directories.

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
