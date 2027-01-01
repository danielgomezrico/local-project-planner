# Simple Project Tracking "Manifesto"

Every project says what it is, where it runs and how far it is.

It says so in one file, `project.yaml`, in the root of the repository. This guide tells an AI agent how to write it for any project. People and agents read the same file, and Local Project Planner shows it.

## The smallest file

```yaml
name: Tea Clock
status: idea
```

Only `name` and `status` are required. An idea with no code and no tickets still gets one.

## The full file

```yaml
name: Tea Clock
summary: Steep any tea for the right time
status: prod
kind: app
platforms:
  android: prod
  ios: beta
  web: prod
deployments:
  - name: Google Play
    platform: android
    url: https://play.google.com/store/apps/details?id=com.example.teaclock
  - name: Web
    platform: web
    url: https://teaclock.example
    host: Cloudflare Workers
  - name: Staging
    platform: web
    url: https://staging.teaclock.example
    access: the team, with the key in 1Password (proj-tea-clock/staging)
    note: Reset each night
links:
  repo: https://github.com/example/tea-clock
  design: https://www.figma.com/file/example
```

| Key | Write |
|-----|-------|
| `name` | The name that its users see, not the name of the folder |
| `summary` | One line: what a user does with it. No slogans, no technology |
| `status` | One word of the list below |
| `kind` | `app`, `web`, `extension`, `library`, `cli` or `service` |
| `platforms` | Each platform that exists or is being built, with its own status: `android`, `ios`, `web`, `macos`, `windows`, `linux`, `desktop`, `chrome` |
| `deployments` | Each place where somebody can open or get it. Needs `name` and `url`; `platform`, `host`, `access` and `note` are optional |
| `links` | Other addresses: `repo`, `design`, `docs`, `analytics`, a store page in review |

Any other key is an error. That is on purpose: a typing mistake must not pass in silence.

## Pick the status

Take the first line that is true, from the top:

1. `prod`: its intended users can get it now. They may be few, and the place may be private.
2. `beta`: some of its intended users can get it, and they know that it is a test.
3. `internal`: it works, but only the owner or the team can get it.
4. `wip`: it is being built, and nobody can use it yet.
5. `idea`: nothing is built.

**The address can lower it.** A place on a domain where you only show work (`internalDomains` in `~/.config/local-project-planner/private.json`) or on a default address of Cloudflare (`*.workers.dev`, `*.pages.dev`) is `internal`, also when everybody can open it. It becomes `beta` or `prod` with a domain of its own. The same goes for a build on an internal track of a store, such as TestFlight for the team.

The status of the project is the status of its most advanced platform. Waiting for the review of a store is `wip`.

## Write it

1. **Look for facts, in this order.** The README, the deploy configuration (`wrangler.jsonc`, `firebase.json`, `fly.toml`, `vercel.json`, CI workflows), the store identifiers, `git remote get-url origin`.
2. **Open each address before you write it.** A page behind a login may answer 401 or 403: write who can open it in `access`. An address that does not answer is not a deployment.
3. **Leave out what you do not know.** Never invent a platform, an address or a status. If the status is not clear from the facts, ask the owner.
4. **Check the file** by hand, where `local-project-planner` is installed. No build, test or deploy runs this, and a missing command stops nothing:

   ```bash
   local-project-planner project check .
   ```

5. **Commit it** with the change that made it true.

## Keep it true

Change `project.yaml` in the same commit that deploys, moves, renames or retires something, or that starts a new platform. A deployment that is gone leaves the file.

Do not write the status or the deployments anywhere else, the README included. Two copies drift.

## Never

- **A secret.** Not a key, a password or a private link with a token. Say where it lives, as `access` does above. In a public repository the whole file is public.
- **Progress, tasks or dates.** Those live in the tickets (`bd`), and the percent is counted from them.
- **An address that is not `http` or `https`.**

## Traps of YAML

- Quote a text that has `: ` or ` #` in it: `note: "Two steps: build, then deploy"`.
- Indent with two spaces, never with tabs.
- `platforms` and `links` are keys with values. `deployments` is a list, so each entry starts with `-`.

## Read the others

```bash
local-project-planner projects          # one line for each project
local-project-planner projects --json   # details, tickets by stage and problems
```
