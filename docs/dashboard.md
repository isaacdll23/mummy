# Dashboard design

The home screen answers three questions. Which PRs need me? What did Mummy do? Is my provider working? Keep configuration one click away and use GitHub for the code discussion.

## Application shell

Desktop uses a 224 px navigation rail, a flexible content column, and a maximum content width of 1200 px. Show the instance name and signed-in operator in the rail. On narrow screens use a menu button and stacked rows. Preserve filters in the URL.

Example data below illustrates the layout.

```text
 MUMMY             │ Overview                              [Connect repository]
                   │
 Overview          │ Needs attention                                      2
 Reviews           │ api #42     Provider limit reached       12m ago  [Inspect]
 Repositories      │ web #18     Missing patch for one file    1h ago  [Inspect]
 Profiles          │
 Providers         │ Recent reviews                  [All repositories ▾] [All ▾]
 Settings          │ Pull request       Commit    Review        GitHub     When
                   │ api #43            f09ac21   Passed        Approved    2m
                   │ web #19            214ead3   Findings      Commented   8m
                   │ cli #12            e78b31a   Running       Pending    10m
                   │
 Operator          │                                      [View all reviews →]
```

## First run

1. At /setup require the bootstrap token and create the sole administrator. Close setup permanently after success. Provide /login for returning users.
2. **Connect GitHub.** Show the exact webhook URL derived from the public URL, required permissions, and event subscriptions. Test App credentials and list accessible installations. Show webhook delivery separately from API access.
3. **Add provider.** Choose preset, endpoint if custom, model and key. Explain which data leaves the host. Run a synthetic capability probe. Show failure details without echoing credentials.
4. **Create profile.** Prefill an editable review style focused on correctness and regressions. Show the blocking threshold and comment limit beside it.
5. **Enable a repository.** Select an installed repository and confirm the provider, model, profile and comment mode. Explain that existing PRs require a manual run or a new eligible event.

Persist completed steps. An empty overview links to the first unfinished step. A configured instance with no reviews shows the last webhook time and a link to run a review by PR number.

## Routes and actions

| Route | Primary content | Actions |
| --- | --- | --- |
| / | Attention list, recent runs, provider health | Inspect, connect |
| /reviews | Filter by repository, outcome, action and PR number | Open run, paginate |
| /reviews/:id | Commit, execution timeline, policy explanation, findings and usage | Open GitHub, rerun current head, resolve uncertain delivery |
| /repositories | Installed repositories, enabled state, profile, mode | Configure |
| /repositories/:id | Provider, profile, protected paths, branch checks, recent runs | Save, pause, review PR number |
| /profiles | Named profiles and repository counts | Create, duplicate |
| /profiles/:id | Style text, severity threshold, comment cap, affected repositories | Save revision, delete if unused |
| /providers | Model, destination host, last test and usage | Add, test |
| /providers/:id | Preset, endpoint, model, masked key status | Rotate key, retest, delete if unused |
| /settings | GitHub App, webhook health, retention, instance status | Test, pause all automation, sign out |

Use a creation dialog on list pages. Confirm shared edits with the names of affected repositories. Never return a saved key to the browser.

## Review detail

```text
 api / #42 · Rename public export            f09ac21   [GitHub ↗] [Run again]
 Completed · Findings                                    GitHub · Commented
 ───────────────────────────────────────────────────────────────────────────
 Why no approval?   High finding exceeds the medium threshold.
 Coverage           4 of 4 files reviewed · 2 additional files read
 Policy             Library v3 · Approve · main
 Inference          OpenCode Go · selected model · 18s · 9,240 input tokens

 Findings (1)                                      Activity
 High · src/index.ts +12                           Received → Reviewing
 Removed export breaks existing callers.           → Published → Completed
 [Open line on GitHub ↗]                           [Show delivery details]
```

Separate execution, review verdict and actual GitHub action everywhere. A passed review can still be waiting for checks. Explain the first blocking reason and list all remaining reasons on expansion. Show unknown usage as unavailable. A rerun creates a linked run and never rewrites history.

## Interaction rules

- Use a neutral background, high-contrast text, monospace SHAs, and a single accent for primary actions. Pair every status color with text. Reserve red for failures and destructive actions.
- Mode selection offers Comment, Approve, and Approve and merge. Show missing prerequisites inline. Require explicit confirmation naming the repository and branch when increasing authority. Pausing and lowering authority stay available.
- Use labelled controls, visible keyboard focus, dialog focus return, and live announcements for state changes. Collapse the activity column below findings on mobile.
- Refresh active runs every five seconds while visible. Stop on terminal states. Keep prior data on refresh failure and mark it stale. Preserve unsaved form edits.
