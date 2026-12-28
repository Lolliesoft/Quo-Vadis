# PlanMyWeek 0.13.5 · Build 22

The Android and Windows personal editions stay permanently unlocked. Both use the existing diary and paired cloud space. The [account service](commercial/README.md) and [subscription rehearsal](release/COMMERCIAL-PREVIEW.md) run separately.

## Two ways into the diary

**My Diaries** shows your current and previous covers together. Choose a year to open the diary, give the cover a name and colour, look through memories and photos or create a keepsake. Archived years remain read-only until reopened. The shelf excludes deleted and protected material from its previews.

**Plan next week** starts with the week you have open. Review what you finished. Choose Leave, Carry or Done for each outstanding Focus, To do or Note. Carry keeps the source history and takes the item to the same weekday on the next page. Review appointments, birthdays and payments, then write a new Focus for any day. Free time shows gaps of at least half an hour from 09:00 to 17:00 on the diary clock. Private bookings reserve their time without displaying their titles. A vacation hides free-time suggestions.

Only **Save plan & open Monday** applies the changes. The whole batch has one Undo. If an item changes before you save or a new Focus is a duplicate, the operation stops without leaving partial changes. Sunday reminders are optional. Enable them at the foot of the first step and allow reminders on that device in Sync Centre.

[Bookshelf](release/iteration13/bookshelf.png) · [Year details](release/iteration13/volume.png) · [Review](release/iteration13/review.png) · [Look ahead](release/iteration13/next.png) · [Confirm](release/iteration13/confirm.png)

## Six more improvements

| Tool | How it works |
| --- | --- |
| Weekly bookmarks | Name a week, choose a ribbon colour and jump back to it. Existing bookmarks remain available. |
| Countdowns | Choose which upcoming appointments, Focus items, events or vacations get a compact countdown on the week. |
| Flexible routines | Preview dates before adding a Focus or weekly To do. Choose alternate Fridays, a second weekday, last business day, first weekday of a quarter, weekdays or three-month intervals. Optional skips use holidays and vacations at the time of creation. A qualifying week has one To do. The default range is a year. Changing holidays later leaves existing entries where you put them. |
| Weather strip | Choose a city or approximate coordinates and Celsius or Fahrenheit on each device. Switch off to remove the local location and forecast. |
| Sticky notes | Pin several typed or handwritten notes to days or weeks. Drag, recolour, extend through a later week or convert to Focus or To do while retaining the original. Writing stays as ink. Supply the text when converting a sketch. |
| Search | Try “Dentist appointments last year”, “Unfinished tasks from December”, “Payments over $100” or “Journal entries mentioning vacation”. Supported phrases are matched locally. |

## Reading, performance and sync

**Reading & motion** offers larger menu and editor text, stronger contrast, less motion and access to the week magnifier. Settings for this device stay local. Keyboard focus and visible labels support navigation. Updated schedule indexes avoid repeatedly looking through expired recurring appointments. The performance fixture uses 3,000 expired templates.

Automatic sync backs off after failures, respects server delays and slows down when idle. A network return can prompt an earlier retry after an offline failure. Sign-in errors wait for an explicit reconnect. Sync carries sticky notes, ribbons, routine definitions and countdown pins. Weather, device-specific reminders and display preferences stay local. No provider change or new registration is needed to continue an existing pairing.

Weather is off by default. Enabling it sends your IP address and coordinates rounded to two decimals to [MET Norway Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation). No diary text, Google token or GPS permission is involved. The app summarises available values near noon in the device's time zone. Cached forecasts expire, and an unavailable service leaves dates blank once cached data is stale. Adapted from MET Norway data licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [service terms](https://api.met.no/doc/TermsOfService).

## Upgrade and checks

Keep both applications installed and update in place. The first open verifies a build-specific recovery snapshot. Existing snapshots and the diary schema remain intact. For development checks use disposable profiles and test credentials only.

```powershell
dotnet run --project tests/Diary.Core.Tests -c Release
dotnet run --project commercial/Tests -c Release
node --test tests/commercial12.test.cjs tests/store-preview.test.cjs tests/sync13.test.cjs
node tests/assistant13-ui.cjs
node tests/collection13-ui.cjs
node tests/tools13-ui.cjs
node tests/performance13-ui.cjs
```

The browser tests need Playwright Core and Chrome. Screenshots in this document use fictional entries. The forecast test uses an in-memory response. The account tests use a temporary database, disposable keys and simulated provider responses.

## Awaiting registration

The annual targets are $7.99 for PlanMyWeek with Android and Windows, and $10.99 for Plus with cloud sync. The development client and service support identity checks, device linking and removal, verified subscription status, restore, replacement, cancellation, refunds and limited offline access. No charges or account creation take place in either personal app.

Before any paid release, complete business and store registration, confirm product IDs, bind the native sign-in and billing SDKs, secure platform key storage, host the service, implement production notification processing and retries, and test actual purchases and restores on a closed track. Keep the existing personal diary, account credentials and signing keys separate throughout.
