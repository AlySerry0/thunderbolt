# ACME live demo

> **No Thunderbolt sign-in as an ACME user before the live SCIM push, even for a smoke test.** An early sign-in creates a conflicting account and sends the match to link review. Use only `ops@tbdemo.example` in Thunderbolt until all five ACME members appear.

## Warm up before the demo

That morning, switch `haystack-full-admin`, `haystack-full-fakes` and `haystack-full-agent` to `0.5c-512mb`. Wait for all three deployments to go green. A failed deployment leaves the previous size in place.

**30 minutes before the demo**

- [ ] Check those three sizes. Resume `haystack-full-idp` and `haystack-full-api` if suspended. Open `https://<idp host>/realms/acme` and wait for the realm details.
- [ ] Wait for HTTP 200 from `https://<fakes host>/health`, `https://<admin host>/v1/health`, `https://<agent host>/health` and `https://<api host>/v1/health`. If one fails, check its deployment and retry. Start the [keep-warm loop](README.md#demo-day) in case a service is still on `free` during the event.
- [ ] **A · Operator.**
  - Open `https://<app host>`. If prompted, enter `ops@tbdemo.example` in the email field, click **Continue**, then **SSO**.
  - Open **Admin** → **Members**. Only the operator should appear. If rehearsal data remains, [restore the baseline](README.md#rehearse-and-reset) and sign back in.
  - Under **Security**, open **Sign In** → **ACME** → **Provisioning**. Leave **Turn on SCIM** untouched.
- [ ] In A, open **Connections** and the Haystack connection. Under **ACME Policy Search**, expect `Input 20 · Output 60 USD per 1M tokens`.
  - If the prices differ, click **Edit prices**. In **Prices for ACME Policy Search**, set **Input price** to `20`, **Output price** to `60` and leave **Cache read price** blank. Click **Save**, send a fresh policy question as the operator and check **Usage** for that turn.
  - Either way, return to **Members**.
- [ ] **C · Maya** and **D · Tom.** Use two separate browser profiles. Clear site data for `<app host>` in each. Open the app and stop at **Sign in** in both. Signing out of Thunderbolt does not end the Keycloak session, so a reused profile can still be signed in as the wrong person. If either profile has the wrong Keycloak session, use a fresh profile.
- [ ] Unlock the password manager. Prepare a private terminal at the repository root with `KEYCLOAK_URL`, `KC_ADMIN_USER` and `KC_ADMIN_PASSWORD` exported. Keep the SCIM fallback command from the push step ready. Turn off notifications, hide bookmarks and set the zoom for the room.

**5 minutes before the demo**

- [ ] **B · Keycloak.** Sign in to the console as the permanent admin. Choose realm `acme` and open **Users**. Open this window last to keep the session fresh.

## Present in about 15 minutes

### Show ACME's directory · 1 min

**B.** Show **Users**. Maya Chen, Diego Alvarez, Aisha Okafor, Priya Raman and Tom Becker already work at ACME. Open **Groups** and point out Engineering, Legal and Sales. Contrast those five people with the single operator in A.

**If the list is empty**, check the realm is `acme` and reload **Users**.

**If Jordan Lee is already listed**, a rehearsal was not reset. Delete him in B or skip his creation later and expect seven members instead of six. Show his Engineering membership either way.

### Turn on provisioning · 2 min

**A.** Under **Security**, click **Sign In** → **ACME** → **Provisioning**. Show **Sign-in becomes SSO-only**. Each person needs a SCIM record before signing in. Hide the projection, then click **Turn on SCIM**. The card shows the **SCIM base URL** and the one-time **SCIM token** in plain text. Keep the card open and the projection hidden.

**If the card closes**, click **Issue a new credential** and use the new token. The previous credential stays valid until revoked.

### Push the directory from Keycloak · 2 min

**B.** In `acme`, open **User Federation** → **Add provider** → **keycloak-scim-outbound**. Name the target `thunderbolt`. In A, click the copy button beside **SCIM base URL** and paste the URL into B. Repeat with **SCIM token**. Click **Done** in A. Make sure the token is hidden in B before turning the projection back on.

Set the options below. They control how the target matches people and handles departures.

| Setting                       | Value        |
| ----------------------------- | ------------ |
| Lookup Mode                   | `externalId` |
| Adopt Legacy Accounts         | Off          |
| Discover Attribute Mutability | On           |
| Update Work Email             | On           |
| Sync Groups                   | On           |
| Deprovision Action            | `deactivate` |

Click **Save**, then **Synchronize all users**. Show the sync result.

**If the form or sync fails**, privately export the copied URL as `SCIM_BASE_URL` and the token as `SCIM_TOKEN`. Run `bun deploy/render/demo/scim-target.ts`. It creates or updates the target and runs a full sync. Check for zero failures. Keep C and D signed out until the records arrive.

### Count the people and groups · 1 min

**A.** Reload **Members**. Show six people, the operator plus five from ACME. Open **Groups** and select Engineering, Legal and Sales in turn. The memberships are read-only here. Aisha belongs to both Engineering and Sales.

**If anyone is missing**, run **Synchronize all users** again in B and reload A. Use the terminal fallback if needed. If the push still fails, skip member sign-ins and show the operator's policy turn in **Usage**.

### Add an engineer while everyone watches · 2 min

**B.** Click **Users** → **Add user**. Enter **Username** `jordan.lee`, **Email** `jordan.lee@acme.example`, **First name** `Jordan` and **Last name** `Lee`. Turn on **Email verified**. Under **Groups**, select **Engineering** and confirm. Click **Create**.

**A.** Reload **Members**. Jordan makes seven. Open **Groups** → **Engineering** and show Jordan alongside Maya. No manual sync was needed.

**If Jordan is missing after 30 seconds**, click **Synchronize all users** in B and reload A. If only his group is missing, open `jordan.lee` in B and add Engineering under **Groups**.

### Give Engineering an agent · 2 min

Close extra agent tabs first. The WebSocket bridge runs at most two agent processes at once.

**A.** Click **Agents**. The built-in Thunderbolt row is listed here even though members do not see it. Click the **+** button at the top right. Its label is **Register Agent**.

1. Type **Name** `Ops Copilot`. A blank name takes the CLI's name, `thunderbolt`. Hide the projection. From the password manager, paste `wss://<agent host>/<AGENT_PATH_SECRET>/ops-copilot` into **ACP URL**. The path contains a secret that stays visible in the field and in the saved agent's panel, so keep the projection hidden until step 3. Treat it as exposed during teardown.
2. Under **Prices**, enter **Input price** `30`, **Output price** `90` and **Cache read price** `3`. These fictional USD rates per 1M tokens make costs visible. Anthropic bills separately.
3. Under **Groups with access**, click **Add group**. Type `Engineering` in **Search groups** and select **Engineering**. Click **Register agent**. **Checking the agent…** appears, then the **Ops Copilot** heading. The check should finish well under 30 seconds. Scroll the URL off screen, then turn the projection back on.

**If the check fails**, close unused sessions, check the agent health URL and paste the full endpoint again. Retry once. If it still fails, use **ACME Policy Search** for both members and skip the access comparison.

**If time allows**, click the **+** button again. Use **Name** `Legal Assistant`, the same prices and only Legal. Replace the final path segment with `legal-assistant`. Both rows use the same Thunderbolt CLI on Anthropic. The names distinguish them in **Usage**.

### Chat as Maya in Engineering · 2 min

**C.** Enter `maya.chen@acme.example` in the email field. Click **Continue** → **ACME** and sign in to Keycloak as `maya.chen`. Click **New Chat** and open the agent selector at the top. Show **Ops Copilot** and **ACME Policy Search**.

Select **Ops Copilot** and send "Write a short checklist for rolling back a bad deploy." Let the audience watch the live answer stream. Click **New Chat**, select **ACME Policy Search** and send "What is the hotel limit for business travel?" Point out the citations. This Haystack pipeline serves scripted policy answers to all members.

**If Ops Copilot is missing**, check Maya's Engineering membership and **Groups with access** in A. Reload C. If the reply stalls, move to the policy question.

### Compare Tom in Sales · 1 min

**D.** Enter `tom.becker@acme.example` in the email field. Click **Continue** → **ACME** and sign in as `tom.becker`. Click **New Chat** and open the agent selector. Tom sees only **ACME Policy Search**. Select it and send "Can I sign an NDA without Legal?"

**If Tom sees Ops Copilot**, check the signed-in account first. If it is Maya, use a fresh profile. Otherwise show Tom's Sales membership and check the agent's grants in A before claiming access is restricted.

### Show usage and cost · 2 min

**A.** Under **Security**, click **Usage** and reload. Read **Turns**, **Input tokens**, **Output tokens** and **Cost**. Point out the member, **Agent** badge, name and cost on a turn. Members never see these prices. Only turns after a price was saved use that price.

Click **Member**. In **Search by name or email**, enter `maya.chen@acme.example` and select Maya. The totals now cover only her turns.

**If a row is missing**, wait a moment and reload. Rows arrive just after each reply. If **No matching usage.** persists, click **Clear filters** and show the operator's earlier turn.

### Optional · Suspend Tom · 1 min

**B.** Open **Users** → **tom.becker**. Switch **Enabled** off and confirm. **A.** Reload **Members**. Tom's row shows **No access**. Open Tom's panel. Under **Sign-in methods**, ACME shows **Suspended**. **D.** Show that Tom has been signed out.

**If the status lags**, run **Synchronize all users** in B and reload A and D. If the session is still open, show only the status you can verify.

## Tear down

**Right after the demo**

- [ ] Stop the keep-warm loop. Suspend `haystack-full-idp`, `haystack-full-api` and `haystack-full-agent`. Return `haystack-full-admin` and `haystack-full-fakes` to `free` and verify the deployments.
- [ ] Delete the Anthropic demo key. Rotate `AGENT_PATH_SECRET` before any restart. Treat the projected endpoint as exposed. Clear the clipboard and close the private terminal.

**The next day, within a week at the latest**

- [ ] Remove the two custom domains and their DNS CNAMEs. Delete every `tbdemo-*` resource and both environment groups in the Render Hobby workspace, or delete the dedicated workspace. Remove the payment method if the workspace is gone.
- [ ] Delete the Anthropic demo workspace and the local baseline dump.
