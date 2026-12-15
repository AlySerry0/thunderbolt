# Run the ACME demo on Render

**Never sign in to Thunderbolt as an ACME user before the live SCIM push, even for a smoke test.** An existing account triggers a 409 and [link review](../../../docs/self-hosting/provisioning.md#collisions-and-the-review-queue). You can test logins in Keycloak's account console.

## Hosts

The demo runs in the MZLA Render workspace. The four custom domains live in the `thunderbolt.io` Cloudflare zone. When Render creates the Blueprint, it appends a suffix such as `-ls3q` to every resource name, so the dashboard shows `haystack-full-api-ls3q` where this page says `haystack-full-api`.

| Placeholder    | Host                                    | Service               |
| -------------- | --------------------------------------- | --------------------- |
| `<app host>`   | `haystack-full.thunderbolt.io`          | `haystack-full-web`   |
| `<api host>`   | `api.haystack-full.thunderbolt.io`      | `haystack-full-api`   |
| `<admin host>` | `admin.haystack-full.thunderbolt.io`    | `haystack-full-admin` |
| `<idp host>`   | `auth.haystack-full.thunderbolt.io`     | `haystack-full-idp`   |
| `<fakes host>` | `haystack-full-fakes-ls3q.onrender.com` | `haystack-full-fakes` |
| `<agent host>` | `haystack-full-agent-ls3q.onrender.com` | `haystack-full-agent` |

Only the backend calls the fakes and the agent, so those two keep their `onrender.com` hosts.

## Prepare the accounts and secrets

1. Use a Render workspace with a payment method and a Cloudflare zone you can edit.
2. In the Anthropic Console, create a dedicated workspace for the CLI agent. Set a monthly spend limit of about $20 and create a key there. The default workspace cannot take a spend limit.
3. Save separate long passphrases for `TBDEMO_OPS_PASSWORD` and `TBDEMO_USER_PASSWORD` in a password manager for autofill. The five ACME users share the latter.
4. Generate `KC_BOOTSTRAP_ADMIN_PASSWORD` and `AGENT_PATH_SECRET`, in that order. Save both in the password manager. The bridge refuses path secrets shorter than 32 characters or containing anything outside `A-Z`, `a-z`, `0-9`, `_` and `-`.

   ```sh
   openssl rand -base64 24
   openssl rand -hex 24
   ```

## Create the Blueprint

The free Render database expires 30 days after creation, so start 10–14 days before the demo.

Open [Deploy to Render](https://render.com/deploy?repo=https://github.com/thunderbird/thunderbolt/tree/ital0/feat-haystack-acp-usage). Check that the branch is `ital0/feat-haystack-acp-usage` before submitting. If it differs, use Dashboard → New → Blueprint and select that branch manually.

Take the hosts from the [table above](#hosts). Enter these `sync: false` values now. **Use final origins for `TBDEMO_API_URL` and `TBDEMO_APP_URL`.** Keycloak expands realm placeholders only on the first successful import. The redirect templates append `/v1` themselves.

If either origin is wrong after import, correct **Valid redirect URIs** and **Web origins** for `thunderbolt-operator` in `tbdemo-ops` and `thunderbolt-acme` in `acme` in the Keycloak console. Changing the variables alone has no effect.

| Service                                    | Setting                                                                      | Value                               |
| ------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------- |
| `haystack-full-web`                        | `VITE_THUNDERBOLT_CLOUD_URL`, `VITE_THUNDERBOLT_CLOUD_SERVICE_URL`           | `https://<api host>/v1` for both    |
| `haystack-full-api`, `haystack-full-admin` | `APP_URL`, `CORS_ORIGINS`                                                    | `https://<app host>` for both       |
| `haystack-full-api`, `haystack-full-admin` | `BETTER_AUTH_URL`                                                            | `https://<api host>`                |
| `haystack-full-api`                        | `BOOTSTRAP_ADMIN_EMAILS`                                                     | `ops@tbdemo.example`                |
| `haystack-full-idp`                        | `TBDEMO_API_URL`                                                             | `https://<api host>`                |
| `haystack-full-idp`                        | `TBDEMO_APP_URL`                                                             | `https://<app host>`                |
| `haystack-full-idp`                        | `KC_BOOTSTRAP_ADMIN_PASSWORD`, `TBDEMO_OPS_PASSWORD`, `TBDEMO_USER_PASSWORD` | Corresponding saved passwords       |
| `haystack-full-agent` only                 | `ANTHROPIC_API_KEY`, `AGENT_PATH_SECRET`                                     | Dedicated key and saved path secret |

Leave the remaining fields blank until Render assigns public hosts. If Render will not accept a blank value, use the URL format in the next table with a placeholder host such as `admin.invalid`. Replace it with the real host before adding `OIDC_ISSUER`.

Wait for `haystack-full-web` to finish building. Leave the API and admin failures for now. The API runs migrations, then stops before importing connections because `OIDC_ISSUER` is missing.

## Connect the domains

1. In **Settings → Custom Domains** of the web, API, admin and Keycloak services, add each service's host from the [table](#hosts).
2. In Cloudflare, create one CNAME per host that points to the service's `onrender.com` host. Set the proxy status to **DNS only**. Render can verify a domain and issue its certificate only when requests reach it directly.
3. Click **Verify** on each domain. Wait until Render shows all four certificates as issued.
4. Switch the four records to **Proxied**. The backend sets `TRUSTED_PROXY=cloudflare` and trusts the client IP that Cloudflare forwards, so a record left on **DNS only** lets anyone forge that IP. Cloudflare then takes a few minutes to issue edge certificates for the three two-level names.

## Prepare Postgres and Keycloak

Open a shell in a private directory outside the checkout. Copy the **External** database URL for `haystack-full-db`. Run the command below, paste the URL and press Enter. This reads the URL without echoing it or saving it in shell history. Use the same shell and directory for backups and restores.

```sh
read -rs EXTERNAL_URL
```

Docker runs a disposable `postgres:18` client, so you need no local Postgres install. An older client cannot dump this server. The commands stream files through stdin and stdout, so they also work when Docker runs on another machine.

Create the schema Keycloak uses.

```sh
docker run --rm postgres:18 psql "$EXTERNAL_URL" -c 'CREATE SCHEMA IF NOT EXISTS keycloak;'
```

1. Set `KC_HOSTNAME=https://<idp host>` on `haystack-full-idp`. Without it, the image falls back to its `onrender.com` URL and the issuer stops matching `OIDC_ISSUER`. Redeploy `haystack-full-idp`. Wait for `https://<idp host>/realms/master` to return 200.
2. Open `https://<idp host>/realms/tbdemo-ops/.well-known/openid-configuration` and `https://<idp host>/realms/acme/.well-known/openid-configuration`. Check that both issuers start with `https://<idp host>/realms/`.
3. Sign in to the Keycloak console with `KC_BOOTSTRAP_ADMIN_USERNAME` and `KC_BOOTSTRAP_ADMIN_PASSWORD`. Check that `acme` has five users in Engineering, Legal and Sales.
4. Sign in as `maya.chen` at `https://<idp host>/realms/acme/account` and as `ops` at `https://<idp host>/realms/tbdemo-ops/account`. Neither should prompt for profile updates or a password change.
5. In `master`, create a permanent admin and switch to that account because the bootstrap admin is temporary.
6. Raise **SSO Session Idle** to a few hours in both `master` and `acme` (Realm settings → Sessions). Otherwise the console and the members' Keycloak sessions expire mid-presentation.

## Start the backend

Check the `onrender.com` hosts of `haystack-full-fakes` and `haystack-full-agent` in the dashboard against the [table](#hosts). Render's private hostnames cannot be reached from outside.

Check that `https://<agent host>/health` returns 200. Save `wss://<agent host>/<AGENT_PATH_SECRET>/ops-copilot` in the password manager with no trailing slash. For the second row, replace `/ops-copilot` with `/legal-assistant`. The final `<name>` uses lowercase letters, digits and dashes and only tells agent rows apart.

Fill the remaining `sync: false` fields. The API refuses to start if the public admin URL lacks HTTPS or the final `/v1`.

| Service                                    | Setting             | Value                                   |
| ------------------------------------------ | ------------------- | --------------------------------------- |
| `haystack-full-api`, `haystack-full-admin` | `TRUSTED_ORIGINS`   | `https://<app host>,https://<idp host>` |
| `haystack-full-api`, `haystack-full-admin` | `ADMIN_API_URL`     | `https://<admin host>/v1`               |
| `haystack-full-api`                        | `HAYSTACK_BASE_URL` | `https://<fakes host>/haystack`         |

1. Set `OIDC_ISSUER=https://<idp host>/realms/tbdemo-ops` on both `haystack-full-api` and `haystack-full-admin`. A value set on the service overrides the environment group, so change it there later too. Leave `haystack-full-oidc-client` unchanged.
2. Deploy `haystack-full-api`. Look for "PowerSync is not configured, skipping PowerSync routes" and no `deployment_*` warnings. A successful import logs nothing.
3. Deploy `haystack-full-admin` once the dashboard shows `haystack-full-api` as live. It waits for the database schema.

## Between sessions

Suspend `haystack-full-idp` and `haystack-full-api` after each session. Only Render staff on the community forum say that suspended services incur no compute charges, so check **Billing** after the first suspension.

Resume both **before opening the app**. Wait for `https://<idp host>/realms/master` and `https://<api host>/v1/health` to return 200. The app fetches `/v1/config` once per launch and gives up after 5 seconds. Reload if Admin says "not configured".

## Set up the operator and save the baseline

Use four windows for the [presentation](DEMO-SCRIPT.md). Window A is the operator's admin window, B is the Keycloak console, C is Maya's window and D is Tom's.

1. In a fresh profile (Window A), open `https://<app host>`. While SSO is the only connection, the app goes straight to the `tbdemo-ops` login page without asking for an email. Sign in as `ops`. Check that **Admin** appears.
2. In DevTools → Network, inspect `GET /v1/org/resources`. The pipeline URL must start with `wss://<api host>/v1/`. Stop if it uses `ws://`: Render is not passing `https` as the first `X-Forwarded-Proto` value, and member chats with the pipeline will fail. Fix the forwarding and check again before continuing.
3. In **Admin → Thunderbolt agent → Connections**, check for Haystack and **ACME Policy Search**. Set its prices to $20 input and $60 output per million tokens.
4. In **Admin → Security → Sign In**, add an OIDC connection with the **Keycloak** preset. Use name `ACME`, provider ID `acme`, match claim `sub`, issuer `https://<idp host>/realms/acme`, client ID `thunderbolt-acme` and `TBDEMO_ACME_CLIENT_SECRET` from `haystack-full-idp`. **Keep SCIM off. Stay signed in as the operator.**
5. Ask ACME Policy Search one question. In **Admin → Security → Usage**, check that the question shows up. Usage lists one row per turn, not one per member. Save the baseline once and protect it like a password.

```sh
umask 077
docker run --rm postgres:18 pg_dump -Fc "$EXTERNAL_URL" > baseline.dump
```

## Rehearse and reset

Days before the event, time the [presentation](DEMO-SCRIPT.md) on Render at least once, ideally twice. For each rehearsal and on demo morning, switch `haystack-full-admin`, `haystack-full-fakes` and `haystack-full-agent` to `0.5c-512mb` in the dashboard. Wait for all three deploys to succeed. A failed deploy keeps the old size.

Change sizes only in the dashboard and leave `plan:` in `render.yaml` as it is. A Blueprint sync resets each plan to the file's value. Avoid pushes to the demo branch until you downgrade, or turn off **Auto Sync** in the Blueprint's settings before upgrading.

- Check the first member screen with `DISABLE_BUILT_IN_AGENT=true`. Confirm the new user Jordan Lee appears in **Members** without a manual sync. Check that agent verification finishes well under 30 seconds.
- Check costs in **Usage** for a tool call and an interrupted turn. Watch Keycloak and agent memory.
- As a member, ask the agent in chat to print its environment and to read `/proc/self/environ`. Expect no shell and a refused read. Check agent logs for leaked keys or secret paths.
- Open three concurrent agent sessions. The bridge runs at most two processes on 512 MB. The third should fail cleanly while the other two continue. Check Render events for restarts.

After each rehearsal, suspend `haystack-full-idp`, `haystack-full-api` and `haystack-full-admin`. Confirm `EXTERNAL_URL` points to `haystack-full-db`, then restore the baseline.

```sh
docker run --rm -i postgres:18 pg_restore --clean --if-exists --no-owner -d "$EXTERNAL_URL" < baseline.dump
```

Resume the three services in that order. Wait for health checks, then sign in again in Window A. Clear site data for `<app host>` in separate profiles for Maya (Window C) and Tom (Window D). Confirm **Members** lists only the operator and ACME has no SCIM configuration. Return the three temporary upgrades to `free` after rehearsal day.

## Demo day

Upgrade the three services as for rehearsal. Resume the API and Keycloak and check both health URLs before opening the app. Follow the [warm-up and presentation](DEMO-SCRIPT.md) starting 30 minutes before the event.

Paid instances stay awake. The keep-warm loop covers services still on `free` after a failed upgrade. Run it only during the event. Stop it with Ctrl+C when the event ends. Free services in the workspace share 750 instance-hours per month.

```sh
while true; do
  curl -fsS 'https://haystack-full-fakes-ls3q.onrender.com/health' \
    'https://admin.haystack-full.thunderbolt.io/v1/health' \
    'https://haystack-full-agent-ls3q.onrender.com/health' >/dev/null
  sleep 300
done
```

## Tear down

Immediately suspend `haystack-full-idp`, `haystack-full-api` and `haystack-full-agent`. Return `haystack-full-admin` and `haystack-full-fakes` to `free`. Delete the Anthropic key because the path secret that guards the agent was on screen. Rotate `AGENT_PATH_SECRET` before any restart.

The next day, remove the four custom domains and their CNAMEs. Delete the `Haystack - Full Integration` Blueprint, every `haystack-full-*` service, the database and both environment groups. Delete the Anthropic demo workspace and the local `baseline.dump`.

If this branch ever goes into a pull request, first remove `render.yaml`, `deploy/render/demo/`, `backend/src/test-utils/render-demo-agent.test.ts` and `backend/src/test-utils/render-demo-fakes.test.ts`. The agent test imports `cli/` through the bridge. Backend CI does not install the CLI dependencies.
