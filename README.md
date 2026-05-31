# @mihilista/gtm-cli

A small, focused CLI for Google Tag Manager, built on the **Tag Manager API v2**
and your own Google login (OAuth). It does three things:

- **`accounts`**: list the GTM accounts you can access (read-only).
- **`dump`**: read-only audit dump of an account. For every container it pulls
  the **live published version** (tags, triggers, variables, built-in
  variables), falling back to the Default Workspace when a container has never
  been published. JSON output, made for piping into `jq`.
- **`push`**: create a new container under an existing account from a GTM
  **export JSON**, populate it, and cut a **named, unpublished** version.

It deliberately never publishes anything live and never creates accounts (the
API can't, see [Constraints](#api-constraints-worth-knowing)).

## Install

```bash
# one-off
npx @mihilista/gtm-cli accounts

# or globally
pnpm add -g @mihilista/gtm-cli
gtm-cli --help
```

Requires Node.js >= 18.

## One-time OAuth setup

1. In the Google Cloud Console, **enable the "Tag Manager API"** for a project.
2. Create an **OAuth client ID** of type **Desktop app**. Download the JSON.
3. Save it to `~/.config/gtm-cli/oauth-client.json`.
4. If your OAuth consent screen is in "Testing" mode, add your Google account
   as a test user.

The first authenticated command **prints a consent URL** (it does not auto-open
a browser, so you can paste it into whichever browser you like) and waits on a
local loopback server for the redirect. The refresh token is then cached at
`~/.config/gtm-cli/token.json`, so later runs are non-interactive.

The authorizing browser must be on the **same machine** (the OAuth redirect
points at `http://localhost:<port>`). Your Google account needs **Edit** access
to the chosen GTM account for `push`; read access is enough for `accounts` and
`dump`.

> **Config location.** Files live under `$XDG_CONFIG_HOME/gtm-cli/` (i.e.
> `~/.config/gtm-cli/`). For backwards compatibility the CLI also reads the
> legacy `~/.config/gtm-skill/` directory if the new one is empty, so a token
> cached by the original skill keeps working. New tokens are always written to
> the new location. To force a fresh consent (e.g. to switch Google accounts),
> delete `~/.config/gtm-cli/token.json`.

## Usage

```bash
# 1. List accounts you can access; pick an account id.
gtm-cli accounts

# 2. Audit an account's live config (id, exact name, or name substring).
gtm-cli dump --account 1234567
gtm-cli dump --account "example.com" | jq '.containers[].tags | length'

# 3. Create + populate a container, then cut a version (does NOT publish).
gtm-cli push \
  --file gtm-container-www-example-com.json \
  --account 1234567 \
  --container-name "www.example.com" \
  --version-name "Initial setup: www.example.com"
```

`--container-name` defaults to `container.name` in the JSON. `--version-name`
defaults to `Initial setup: <name>`. All commands print JSON to stdout and exit
non-zero on error (diagnostics go to stderr), so they compose cleanly in scripts.

### What `push` does, in order

1. `accounts.containers.create` under the chosen account, getting the real
   `GTM-XXXXXX` public id.
2. Finds the auto-created **Default Workspace**.
3. `built_in_variables.create` for each built-in (ignores `409` for ones
   enabled by default).
4. `variables.create` for each custom variable.
5. `triggers.create` for each trigger, building a `placeholder id -> real id`
   map.
6. `tags.create` for each tag, with firing/blocking trigger ids remapped.
7. `create_version` with a name, producing a reviewable, **unpublished**
   container version.

It prints a JSON summary: account, container public id, `tagManagerUrl`, the new
version id, and counts of entities created.

### After a push

The container is populated and versioned but **not live**. Open the
`tagManagerUrl`, run **Preview** to confirm tags fire, then **Publish** the
version manually. If consent mode was enabled, your CMP must push the consent
update (e.g. `consent_marketing: true`) on grant.

## API constraints worth knowing

These shape why the tool works the way it does:

- **No account creation.** Tag Manager API v2 has no `accounts.create`
  (accounts are `get`/`list`/`update` only). New accounts are made in the GTM
  UI. This CLI creates _containers_, never accounts.
- **No JSON import endpoint.** Container export/import is a UI-only feature.
  To populate a container via the API you must create each entity individually,
  which is exactly what `push` does.
- **Trigger ids are server-assigned.** The `triggerId`s in an export JSON are
  placeholders. Triggers are created first, a `placeholder -> real` map is
  built, then each tag's `firingTriggerId`/`blockingTriggerId` is remapped.
  Built-in trigger ids (`2147479553` Initialization, `2147479573` All Pages)
  are not in `trigger[]` and pass through unchanged. **Variables are referenced
  by name**, so they need no remap.

### Error notes

- `403` on create usually means the OAuth identity lacks Edit access on that
  account, or the wrong account id was passed.
- A `compilerError` on version creation means an entity references something
  missing; review the workspace in the GTM UI.

## Development

```bash
pnpm install
pnpm typecheck   # tsc --noEmit (strict)
pnpm test        # vitest, covers the pure translate/remap logic
pnpm build       # tsup -> dist/index.js (ESM, with shebang)
```

The CLI is plain ESM TypeScript with no runtime config file. Dependencies
(`googleapis`, `google-auth-library`, `commander`) are kept external and
resolved from `node_modules` rather than bundled.

## License

MIT
