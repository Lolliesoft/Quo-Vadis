# PlanMyWeek commercial rehearsal

Iteration 13 also includes [the isolated account service and license client](../commercial/README.md). That integration verifies signed access independently of the rehearsal. It has no live credentials or public endpoint.

The normal Samsung and Windows builds remain personal editions with permanent access to Plus features. They contain neither the rehearsal controls nor its checkout. No store project, account or payment is created by the rehearsal.

## Exercise the annual plans

Open [the subscription preview](../store-preview/index.html) for a disposable sample diary. Try days 1, 5, 34 and 35 in either Canadian or US dollars. Both countries use the same displayed annual prices.

| Plan | Price | Included |
| --- | --- | --- |
| PlanMyWeek | $7.99 | Android, Windows, planning, handwriting, notebook, journal, finances, local backups and PDF |
| PlanMyWeek Plus | $10.99 | Everything above plus encrypted sync, device management and cloud history |

The simulator keeps all features available through day 4. From day 5 through day 34, Focus, weekly lists and the year planner require a subscription for editing. From day 35 the diary is read-only and export remains available. Choosing a plan requires a second confirmation. Cancelling renewal retains access through the simulated paid term. Upgrading preserves its end date. Real billing, proration and store pricing require a billing provider.

Use **Disconnect purchase** followed by **Restore purchase** to rehearse account recovery. Use **Go offline** and **Advance 7 days** to test a cached verification expiring. The rehearsal uses a seven-day cache capped by the last verified end date. Reconnecting refreshes the simulated linked plan. Changes in the standalone sample disappear on reload.

## Build a separate rehearsal

Run these commands in PowerShell at the repository root. Each invocation creates a new disposable directory under `artifacts`. The default target stages source only.

```powershell
.\tools\Build-CommercialPreview.ps1 -Target Stage
.\tools\Build-CommercialPreview.ps1 -Target Windows
.\tools\Build-CommercialPreview.ps1 -Target Android
```

| Target | Isolation |
| --- | --- |
| Windows | `PlanMyWeekPreview.exe`, separate startup value and `%LOCALAPPDATA%\PlanMyWeekPreview` |
| Android | `com.chunkycorduroystudios.planmyweek.preview`, separate components, file provider and local storage |

Use **About → Manage subscription**. Choose Day 1, Day 5 or Day 35 to test access. Each choice resets the simulated plan while keeping test entries. The Android preview supports 32-bit ARM and ARM64 phones. The opt-in app rehearsal stores a simulated purchase state locally. Its web bridge demonstrates the restrictions and blocks real provider sign-in. Only use fictional data. Simulation scripts are for evaluation and cannot validate an actual store receipt. The commercial rehearsal has no production backend and is unsuitable for publication.

The proposed customer application ID is `com.chunkycorduroystudios.planmyweek`. Confirm ownership and availability before registering it. A production release still needs store-assigned products and pricing, verified account linking, independent server-side purchase verification and native checks for every writer including widgets and background work. Keep personal credentials, test billing code and diary data out of commercial release artifacts.

## Local checks

```powershell
node --test tests/store-preview.test.cjs tests/commercial12.test.cjs
node tests/store-preview-ui.cjs
dotnet run --project tests/Diary.Core.Tests -- --sync12
```

The last check uses synthetic Graph requests and disposable local diaries. It does not sign in or use a personal device.
