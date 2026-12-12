# Self-hosted deployment

Mummy is designed to run as one Node.js 24 container with one persistent data volume. Put it behind an HTTPS reverse proxy, such as Caddy, Traefik or nginx. The proxy must forward GitHub's webhook requests to `/webhooks/github`. Keep the dashboard private or protect it with your network access controls.

## Requirements

- Docker Engine with the Compose plugin
- A hostname and HTTPS termination for GitHub webhook delivery
- A persistent local Docker volume
- GitHub App credentials and a provider key when enabling those integrations

The app listens on port 3000 inside the container. `MUMMY_PORT` controls the host port published by Compose. Do not expose the setup token, encryption secret, provider credentials or private key in logs or source control.

## Configure

Create a `.env` beside `compose.yml` and keep it out of version control. Generate independent secrets, for example with `openssl rand -hex 32` for `MUMMY_SECRET` and `openssl rand -base64 32` for the bootstrap token.

```dotenv
MUMMY_URL=https://mummy.example.com
MUMMY_SECRET=replace-with-64-hex-characters
MUMMY_BOOTSTRAP_TOKEN=replace-with-at-least-24-random-characters
MUMMY_PORT=3000

# Optional until GitHub integration is configured
GITHUB_APP_ID=
GITHUB_PRIVATE_KEY=
GITHUB_WEBHOOK_SECRET=
```

`MUMMY_SECRET` must contain exactly 64 hexadecimal characters and should be backed up separately from the database. `MUMMY_BOOTSTRAP_TOKEN` must contain at least 24 characters. It is only for initial administrator enrollment. Follow the setup screen to create the administrator, then remove the bootstrap token from the environment and restart.

For `GITHUB_PRIVATE_KEY`, provide the PEM key with escaped `\\n` sequences if your deployment interface cannot preserve line breaks. Mummy configuration should normalize those sequences before parsing the PEM. Prefer a Docker secret or your orchestrator's secret store for sensitive settings. Compose `.env` values are convenient for a single host, but are plain text on disk.

## Start

From the repository checkout:

```sh
docker compose up --build -d
docker compose logs -f mummy
```

The container runs as the unprivileged `node` user. Compose creates the `mummy-data` named volume and mounts it at `/data`. Back up this volume together with a protected copy of `MUMMY_SECRET`. The encryption secret is needed to read encrypted credentials after a restore.

Check `https://mummy.example.com/health/ready` through the reverse proxy. A running container alone does not confirm database or worker readiness.

## GitHub App

Create an App for the GitHub account or organization that will install Mummy. Set its webhook URL to `https://mummy.example.com/webhooks/github` and create a webhook secret. Subscribe to `pull_request`, `installation` and `installation_repositories`. Grant only the permissions required by the mode you intend to use. Comment-only reviews need repository metadata and contents read plus pull requests write. Use administration read for branch protection inspection. Merge additionally requires contents write, checks read and commit statuses read. Configure classic branch protection with stale review dismissal and admin enforcement. Merge also needs strict required checks tied to specific GitHub Apps and squash merging enabled. Do not grant a bypass permission.

Enter the App ID, private key and webhook secret through the supported secret configuration. Install the App on selected repositories, test provider credentials, and enable each repository explicitly. New repositories should start in comment mode.

## Connect OpenCode Go

1. In Mummy, open **Providers → Add provider**. OpenCode Go is preselected. The display name is only a label in Mummy.
2. In the [OpenCode Console](https://opencode.ai/console), open **Account → Personal API keys → Add API key**. Choose the workspace that has Go, name the key and copy it. Keep this key separate from your GitHub App private key.
3. Paste the key into Mummy and select **Load models**. This requests the [Go catalog](https://opencode.ai/inference/go/v1/models) with the supplied key. If the key lacks Models Read permission, type the exact model ID manually. A catalog entry alone does not verify tool support.
4. Choose a chat model and click **Test and save**. This consumes inference quota using a synthetic file. The model must call a read tool and return a valid JSON review. Failed checks leave the saved configuration unchanged.
5. Follow **Configure repositories**, select the repository, choose this provider and start in Comment mode. No repository is enabled automatically.

Use **Manage → Retest connection** with the key field blank to recheck the same saved configuration. This leaves pending jobs and automation intact. Changing the key, model, provider or destination cancels affected pending work and resets linked repositories to Comment mode.

## Upgrade and backup

Before upgrading, stop the service and copy the complete data volume including SQLite sidecar files. Preserve the encryption key separately. Start the new image and allow its migration process to complete before workers claim jobs. Test restore procedures with a copy of the volume before relying on them.

```sh
docker compose up -d --build
docker compose logs --tail=100 mummy
```

For a locally built deployment, rebuilding from the checked out version is appropriate. Keep the current image available until the upgraded instance has passed its readiness check. Stop Mummy before restoring a database, run SQLite integrity checks, confirm the encryption key, then reconcile any pending GitHub actions before workers resume.

## Configuration reference

| Variable | Required | Description |
| --- | --- | --- |
| `MUMMY_URL` | Yes | Public base URL used for callbacks and secure-origin checks |
| `MUMMY_SECRET` | Yes | 32-byte hex secret used to encrypt saved credentials and protect application data |
| `MUMMY_BOOTSTRAP_TOKEN` | Yes for first setup | One-time enrollment token, at least 24 characters |
| `MUMMY_DATA` | Set by Compose | Persistent application data directory, `/data` |
| `MUMMY_PORT` | Optional | Host port, defaults to `3000` |
| `GITHUB_APP_ID` | Optional | GitHub App numeric ID |
| `GITHUB_PRIVATE_KEY` | Optional | GitHub App PEM private key, newlines may be escaped as `\\n` |
| `GITHUB_WEBHOOK_SECRET` | Optional | GitHub webhook HMAC secret |

Review [implementation checkpoints](checkpoints.md) for release limitations.
