# PlanMyWeek accounts and paid access

This is an isolated development integration for the future customer build. Nothing in the Samsung or Windows personal projects references it. The personal builds remain unlocked and the checkout rehearsal remains a separate simulation. There is no deployed endpoint, production credential, real charge or store submission.

## Run the offline checks

```powershell
dotnet build commercial/Tests/Accounts.Tests.csproj -m:1
dotnet commercial/Tests/bin/Debug/net10.0/Accounts.Tests.dll
```

The suite exercises the real HTTP handlers in memory, a temporary SQLite database, signed identity assertions and device requests, an isolated publisher adapter and disposable keys. It needs no provider account after dependency restore.

## Integrate the account service

1. Host `PlanMyWeek.Accounts` in ASP.NET Core. Supply a dedicated absolute SQLite path, protected Data Protection key ring, deployment signing key, `IdentityVerifier` and `PlayMarketplace`. Register one `AccountService` for that database and call `app.MapPlanMyWeekAccounts(service)`. This reference server serializes mutations in a single process and stores five-minute challenges in memory. Restarting invalidates outstanding challenges.
2. Configure the Google audience and a personal Microsoft account audience in the trusted host. If the registered Google native clients differ from the web audience, allow only their specific client IDs in `googlePresenters` for the [authorized presenter claim](https://developers.google.com/identity/openid-connect/openid-connect). Clients obtain an ID token containing the server challenge with their native SDK. The verifier checks issuer, audience, lifetime, signing keys and nonce. Accounts use the issuer and subject. A different provider starts a separate account even if email addresses match. See [Google ID tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) and [Microsoft ID token claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference).
3. Configure each product and annual base plan explicitly. Supply short-lived publisher access through a backend-only credential provider. Protect storage and its backups independently of the service signing key. Disable request body and outbound URL logging, including tracing that captures purchase tokens. Enforce HTTPS, request limits and rate limits before hosting. The server binds each purchase to the account's random billing alias. It keeps tokens encrypted and acknowledges after committing access. See [Play purchase verification](https://developer.android.com/google/play/billing/security) and [the subscription lookup endpoint](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2/get).
4. Schedule `RefreshRefundsAsync` from the trusted host. It fetches [voided purchases](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.voidedpurchases/list) with subscription support, retaining only order fingerprints for known purchases. A refund of an earlier renewal does not cancel a later paid order. Recheck current purchases with the provider on refresh. Add authenticated server notifications, persistent acknowledgement retries, monitoring and recovery drills before taking payments.

## Integrate the native client

Use `AccountHttp` with the HTTPS base ending in `/account/v1/`. Supply the issuer's pinned public key, an installation-specific P-256 key and an OS-protected `IProtectedCache`. Do not use WebView preferences for these values. The two POST endpoints are `challenge` and `command`. Each command covers a single-use nonce and the client's device signature. Requests contain account and subscription fields only. There are no diary, Drive, journal, attachment or recovery-code fields.

Use `NativeIdentitySource` with the registered Google or Microsoft sign-in SDK. On a replacement phone or Windows installation, sign in with the original provider and account. The service links the new installation to the same subscription. Device registration and diary transfer are independent. Removing a device blocks its next refresh. Deletion requires fresh sign-in with the same identity and removes the account's server records. Keep local diary files available. Cancelling the Play subscription is a separate action.

Bind `AndroidCheckout` to the store build's native `IPlaySdk` implementation. The order includes the selected annual base plan, obfuscated account ID and, for an upgrade, the previous purchased token. The SDK must show Google's localized price and return only confirmed purchases for verification. Windows restores verified access through the shared account. Keep purchasing Android-only. See [Google Play Billing integration](https://developer.android.com/google/play/billing/integrate).

Use `License.Allows` at every native operation, including widgets and background workers. Trial days 1–4 include all features, days 5–34 allow limited editing, and day 35 onward is read-only with export. The clock starts on first verified account creation using UTC dates. A signed offline grant lasts at most seven days and ends no later than the verified paid term. A disconnected installation may retain access until its grant expires. Online denial clears cached access. A renamed, replaced or retired device cannot reuse a different installation's receipt.

The remaining registration work includes native SDK bindings and protected storage on each target, real identity and billing configuration, service hosting, store cancellation links, provider review, closed-track tests and confirmation of the proposed production identity. The included development API and tests do not start these services.
