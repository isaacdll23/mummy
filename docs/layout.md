# Repository layout

The tree below is the target for the implementation pass. See [implementation checkpoints](checkpoints.md) for the current module layout and deviations. Use a single TypeScript package and npm lockfile. Keep route modules thin and group server-only dependencies under .server.

```text
mummy/
├── README.md
├── docs/                         design, decisions and later operator guides
├── app/
│   ├── root.tsx                  document, error boundary and global styles
│   ├── routes.ts                 explicit URL to module mapping
│   ├── routes/
│   │   ├── setup.tsx
│   │   ├── login.tsx
│   │   ├── shell.tsx             authenticated layout
│   │   ├── overview.tsx
│   │   ├── reviews/              list.tsx and detail.tsx
│   │   ├── repositories/         list.tsx and detail.tsx
│   │   ├── profiles/             list.tsx and detail.tsx
│   │   ├── providers/            list.tsx and detail.tsx
│   │   ├── settings.tsx
│   │   └── resources/            github-webhook.ts, live.ts, ready.ts
│   ├── components/               shared UI and accessible form controls
│   ├── styles/                   Tailwind tokens and global styles
│   ├── contracts/                safe view models and shared form schemas
│   └── .server/
│       ├── auth/                 bootstrap, sessions, CSRF
│       ├── config/               environment validation and secrets
│       ├── db/                   connection, Drizzle schema and queries
│       ├── services/             use cases shared by routes and worker
│       ├── engine/               review orchestration, prompts and read tools
│       ├── policy/               pure eligibility and decision functions
│       ├── github/               Octokit reads, webhook validation and writes
│       ├── inference/            adapter interface, presets and probes
│       └── jobs/                 queue, leases, handlers and reconciliation
├── server/
│   └── index.ts                  process lifecycle and HTTP adapter
├── migrations/                   ordered SQL and Drizzle metadata
├── tests/
│   ├── fixtures/                 synthetic PRs, provider and GitHub responses
│   ├── unit/                     policy, mappings and validation
│   ├── integration/              real temporary SQLite and fake HTTP services
│   └── e2e/                      Playwright operator journeys
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── react-router.config.ts
├── drizzle.config.ts
├── .env.example                  names and safe placeholders only
├── .gitignore
├── .dockerignore
├── Dockerfile
└── compose.yml
```

## Dependency rules

- Components consume sanitized loader data and contracts. Routes authenticate, validate inputs, call services and map responses. Keep credentials and database rows out of browser bundles.
- The engine depends on injected read and inference interfaces. It cannot import GitHub publication methods, database drivers, HTTP handlers or React. The policy module takes plain values and returns a decision with reason codes.
- Job handlers own orchestration across durable steps. Only the publication service can invoke GitHub writes. Test the dependency direction with import restrictions.
- Keep startup outside route imports. Build the server entry and worker for Node and start exactly one worker per process, including during development reloads.
- Commit migrations and lockfile changes alongside schema and dependency updates. Exclude live databases, WAL files, secrets, local keys, build outputs and generated route types from Git and image build context.
