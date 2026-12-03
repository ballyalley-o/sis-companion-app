# Microsoft sign-in and administrator email

Implementation status: application code and automated checks are available. An Entra app registration, configured IDs and real Microsoft/physical-device testing are still required. Nothing here creates a Microsoft tenant or registration automatically.

## Change your administrator email

1. Sign in using your existing SIS administrator account.
2. Open **My account > Change my email**.
3. Enter the new email and your current SIS password.
4. Select **Save new email**.

Your current session stays signed in with a replacement token; older sessions are revoked. Use the new email for the next password login. This does not rename a Microsoft work account, change the role, or change the member-since date. The email is not verified by sending a message; it is a password-confirmed login identifier. Other roles cannot change their own email through this endpoint. Passwordless-only accounts cannot use this password-confirmation flow without a separate recovery process.

## 1. Register SIS Companion in Microsoft Entra

Ask your Microsoft 365/Entra administrator for permission to register an application if you do not have it.

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com).
2. Go to **Entra ID > App registrations > New registration**.
3. Name it **SIS Companion**.
4. Select **Accounts in this organizational directory only** (single tenant).
5. Register the application and copy the **Directory (tenant) ID** and **Application (client) ID** from its Overview page.

The code intentionally requires tenant and client IDs to be GUIDs. `common`, `organizations`, personal Microsoft-account tenants and arbitrary identity-provider URLs are not accepted. Guest users represented in this tenant still need an approved SIS account and an explicit link.

## 2. Add browser redirect URLs

Under the registration's **Authentication** settings, add the **Single-page application** platform. Register the exact frontend callback URL:

```text
http://localhost:8081/auth/microsoft
```

For a deployed frontend, add its own HTTPS URL, for example:

```text
https://<your-frontend-domain>/auth/microsoft
```

Replace the placeholder with the domain you actually use. The callback is a frontend route, not the Render API's `/api` address. The browser's origin and path must match registration exactly. Use `localhost` consistently for local browser testing. A phone opening `http://192.168...` cannot use the localhost redirect registered for your Mac; use the hosted HTTPS web app or a native development build instead.

Keep the implicit-grant access-token and ID-token switches off. This implementation uses authorization code + PKCE, not implicit grants. Do not create a client secret or put a secret in an `EXPO_PUBLIC_*` variable. The registration is a public client; only public IDs are supplied to the app. No Microsoft Graph data is requested: the flow requests `openid profile email` only. Have IT review tenant consent/MFA/assignment policies as appropriate.

## 3. Configure the SIS backend

In the repository root `.env` (local Docker) or the backend hosting service's Environment settings, add:

```dotenv
MICROSOFT_TENANT_ID=<Directory-tenant-ID>
MICROSOFT_CLIENT_ID=<Application-client-ID>
```

These IDs are not passwords. They are read by the backend, which publishes only the enabled flag and public IDs to the app. Frontend Microsoft environment variables are not needed.

Restart the backend after changing these values. For local Docker:

```sh
docker compose up -d --no-deps api
```

This assumes the current feature code has already been built into the API image; use `docker compose build api web` first after source/dependency changes. For Render, save the variables and restart/redeploy the updated backend. An older deployed backend will not have the Microsoft endpoints. Ensure the frontend can reach the backend and its origin is in `CORS_ORIGINS`.

Check `/api/auth/microsoft/config`: it returns `enabled: true` only when both configured IDs are valid GUIDs. An unconfigured application keeps password sign-in and shows Microsoft setup guidance rather than initiating an invalid OAuth flow. Configuration still needs to match an actual registration: syntactically valid IDs alone do not verify tenant consent or redirect settings.

## 4. Connect the existing administrator account

1. Sign in with the SIS administrator's email and password.
2. Open **My account > Microsoft sign-in**.
3. Enter the current SIS password and select **Prepare Microsoft connection**.
4. Select **Connect Microsoft** and finish signing in to the intended work account in Microsoft's window.
5. Confirm the **Microsoft connected** status in SIS.
6. Sign out and test **Sign in with Microsoft** on the login screen.

The two clicks preserve browser popup permissions: password confirmation happens first, and the OAuth window opens directly from the second click. Keep the browser popup enabled for the app.

SIS links the immutable Microsoft tenant/object identifiers, not an email string. It never silently links an administrator based on a matching `email` or `preferred_username` claim. Microsoft sign-in cannot create a SIS account or grant a role. New users must be approved/invited, sign in with their SIS password, and explicitly connect Microsoft in the same way. Deactivating or removing the SIS account blocks subsequent Microsoft sign-in. Changing the SIS email retains the existing immutable Microsoft link.

A Microsoft account may be linked to only one SIS user. Replacing an existing Microsoft link with a different identity is blocked; there is no self-service unlink/rebind or passwordless recovery workflow in this change. Local password login remains available as a fallback. Logout clears the SIS session, not your device's Microsoft-wide browser session; Microsoft account selection is shown when signing in again.

## 5. Native iOS and Android

Expo Go does not provide the app-specific OAuth callback scheme needed for this flow. Password login and administrator email editing still work in Expo Go. Microsoft OAuth must be tried in a development build or signed release build.

In Entra Authentication, add **Mobile and desktop applications** and the custom redirect URI:

```text
frontend://auth/microsoft
```

This matches the current `scheme: frontend` in `frontend/app.json`. If the app scheme changes later, update both the registration and native build. Use the **Mobile and desktop applications** platform for this protocol-based React Native flow, not the generated MSAL/broker iOS or Android redirect formats.

From `frontend/`, build/run a development client on the simulator/device using the project's usual native build workflow, for example `npx expo run:ios` or `npx expo run:android` where the native toolchain is installed. A physical iPhone requires Apple development signing. This change does not create signing credentials, run an EAS build or publish an App Store release. The phone's configured backend must be reachable from the phone; `localhost` refers to the phone itself.

## Security and operating limits

- Microsoft verifies the work-account password/MFA in its browser, never inside a SIS form. The password in My account is your existing SIS password for account-link confirmation.
- The backend validates Microsoft's RSA signature, issuer, audience, tenant, expiry, required identity claims and nonce against a one-use five-minute server challenge.
- OAuth state and PKCE are handled by Expo AuthSession. ID tokens are posted in request bodies, not added to callback URLs or stored as SIS access tokens.
- Microsoft Graph/access/refresh tokens are not persisted. SIS issues its own existing application session after successful verification.
- Nonce challenges expire via a MongoDB TTL index and are checked for expiry before use. Challenge creation is capped at 40 attempts per network peer over five minutes; a shared proxy can make this limit shared across users. Apply hosting/WAF throttling for broader abuse controls.
- Tenant policies and hosting protection are separate. Microsoft app sign-in does not bypass a Vercel deployment access gate or grant access to separately protected documentation.
- Development `.env` changes do not update a hosted backend. Deploy the code and configure each environment separately.

## Troubleshooting

| Symptom | Check |
|---|---|
| Microsoft button shows setup required | Backend IDs and restart; `/api/auth/microsoft/config` |
| Redirect mismatch | Exact frontend scheme, hostname, port and `/auth/microsoft` path; SPA versus mobile platform |
| Microsoft verification fails | Correct single tenant/client registration, clock and backend access to Microsoft's signing keys |
| Approved account cannot sign in with Microsoft | First connect it while signed in with the SIS password; matching email alone does not link |
| Another account is already connected | Use the already-linked identity; self-service identity replacement is blocked |
| Sign-in expired | Start again; a challenge is single-use and valid for five minutes |
| Expo Go | Use password login, or build a native development client for Microsoft OAuth |

References: [Microsoft authorization code + PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow), [Microsoft ID token claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference), [Microsoft redirect configuration](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri), [Expo OAuth guide](https://docs.expo.dev/guides/authentication/).
