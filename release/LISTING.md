# PlanMyWeek · Google Play listing draft

**Internal draft for a future store edition. Publication is on hold.** The personal APK stays permanently unlocked. The separate subscription preview uses sample data and cannot take payments.

[Sample diary](demo.html) · [Annual plans](../store-preview/index.html) · [Support and policy drafts](CUSTOMER-CARE.md) · [Demo story](STORY.md)

## App name

PlanMyWeek

## Short description

A paper-style weekly planner with appointments, to-do lists and a daily journal.

## Full description

Turn your phone sideways to see seven day columns, Monday through Sunday, beside your weekly lists. Hold it upright to give each day more room. To do and Notes stay with you on both halves of the week.

On a tablet, keep a notebook page open beside your week. Adjust the fold to make more room for your busiest days. Choose pen-only writing if your stylus supports it.

Plan your day

• Write your top priorities in the Focus box above each day’s schedule. The folded date marks today.
• Book appointments in 15-minute steps. Drag a plan to a new time or tap Today to find your way back.
• Set reminders and choose the hours you see first. Scroll from 5 am to midnight when you need the rest of the day.

Keep a place for ideas

• Tap Notebook to pick up where you left off.
• Jot down ideas in Scratchpad and find them again on that week’s page.
• Open Journal, choose a day and write a few lines about it.

Start next week without rewriting your lists

Weekly review shows what you finished, what’s still open and what you carried forward. Choose which tasks to move, mark others done and leave the rest where they are. Save a routine as a template and preview the tasks before you add them.

Make the diary yours

Choose a cover, a colour scheme and a typed or handwriting font. Use Year in View to mark vacations and important dates. Import calendar events, export a PDF or set up automatic backups. Undo a mistake or recover deleted entries for up to 30 days.

On Windows, keep a mini planner beside your work. Pin notes, open several notebook tabs and drag appointments across weeks. Choose whether to show upcoming appointments in the system tray.

Access and annual subscription

The first day you open PlanMyWeek counts as day 1. You can try every feature on days 1–4 without subscribing.

On days 5–34, you can still edit appointments, Notebook, Scratchpad and Journal. Editing Focus, the weekly To do and Notes lists, or Year in View requires a subscription. Sync and device management require Plus after day 4.

From day 35, your diary is read-only unless you subscribe. You can always read and export your existing entries.

Both annual plans include the diary on Android and Windows. PlanMyWeek costs $7.99 a year. PlanMyWeek Plus costs $10.99 a year and adds encrypted sync through your own OneDrive or Google Drive, device management and cloud version history. Prices are in Canadian dollars in Canada and US dollars in the United States.

Your subscription starts when you confirm a purchase and renews automatically each year until you cancel. Manage or cancel in Google Play. You can still use your plan until the end of the paid period after cancelling.

---

## Regional purchase copy · internal

Use one regional version in the purchase screen. Keep the offer visible beside the confirmation control. Read the actual price and currency from Google Play and verify both against the planned amounts before launch.

| Market | PlanMyWeek | PlanMyWeek Plus | Purchase screen |
| --- | --- | --- | --- |
| Canada · en-CA | $7.99 per year | $10.99 per year | Billed in Canadian dollars. |
| United States · en-US | $7.99 per year | $10.99 per year | Billed in US dollars. |

Show the selected plan’s amount and renewal terms alongside the confirmation control. Make **Continue without subscribing**, **Restore purchase** and **Export my entries** available. After day 34, replace the first action with **Read my diary**. The first launch begins a four-day preview. It cannot create a paid subscription.

In the simulation, trial users can explore both plans' capabilities. Day 5 also pauses cloud sync and device management. Either paid tier enables Windows. Plus enables both cloud choices and device management. A purchase restore reconnects the plan and leaves diary content alone. These are proposed access rules for the store edition.

Use the opt-in preview build for synthetic purchase tests. Keep its Android identity `com.chunkycorduroystudios.planmyweek.preview` and Windows `PlanMyWeekPreview.exe` separate from personal installs and production signing. Exercise the simulated seven-day offline grace period, upgrade, restore, renewal and expiry on each platform. Only publish eligibility or grace-period claims after verifying the production purchase service.

For US English, change “colour scheme” to “color scheme” in the full description. Retain the app’s exact control names in both markets.

## Preview artwork

[Feature graphic](art/feature.png) · [Weekfold icon](art/icon.png)

| Preview screen | Description |
| --- | --- |
| [Week](art/01-week.png) | A four-day appointment grid with writing shortcuts above two weekly lists. |
| [Journal](art/02-journal.png) | A dated journal page with a selector for each day of the week. |
| [Weekend](art/03-weekend.png) | Friday through Sunday above the shared To do and Notes lists. |
| [Weekly review](art/04-review.png) | Completed, open and carried items for the week. |
| [Year](art/05-year.png) | A half-year of dates in six month columns. |
| [Tablet](art/06-tablet.png) | A two-page week with a ruled notebook page beside the spread. |

Run `node release/capture.cjs` from the project root with Chrome and `playwright-core` available to recreate these images from the planner and fictional entries. Check the [Play preview asset guidance](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en-419) before replacing them with final store screenshots.

## Internal release checklist

### Preview and access checks

- [x] Run `node --test tests/store-preview.test.cjs` and `node tests/store-preview-ui.cjs` for the simulated markets. Cover days 1, 4, 5, 34 and 35, including a skipped launch on day 5.
- [x] Verify that the day-5 offer can be dismissed. Try each restricted edit, then check that appointments and writing still work through day 34. Verify reading and export across every state.
- [x] Test simulated confirmation, pending and abandoned purchases, renewal, cancellation, expiry, tier-specific access and restoration. Preserve the sample entry across billing changes.
- [x] Run `node tests/store-demo-ui.cjs` and `node tests/tablet10-ui.cjs`. Check the fictional diary reset, the fold, private-page exclusion and pen input in Chrome.
- [ ] Verify the personal upgrade preserves all entries and contains no store offer, billing dependency or access clock. Repeat on a spare Android tablet with a real stylus.
- [ ] Run `tools/Test-PlayBundle.ps1` followed by `release/Verify-LocalBundle.ps1` for the current build. The latter checks assets and verifies a JAR signature if the build emitted a signed variant. These files contain personal code. Keep them out of Play Console.

### Before publication

- [ ] Confirm incorporation, publisher identity, developer registration, support contact and the production application ID. Keep the existing personal package and signing identity separate.
- [ ] Clear the name, icon, artwork, fonts and paper design for commercial distribution. Verify the studio can be identified as Chunky Corduroy Studios Inc. when the release is signed.
- [ ] Implement Google Play Billing in the store build and configure both regional prices. Verify product details, ongoing subscriber benefits, management and cancellation against the [Google Play subscription policy](https://support.google.com/googleplay/android-developer/answer/9900533).
- [ ] Add a verified link between a Play purchase and the Windows installation. Check the purchase on a trusted service, handle pending purchases, acknowledge verified purchases, and reject duplicated or revoked grants. See [Google Play’s verification guidance](https://developer.android.com/google/play/billing/security). Confirm offline expiry, refunds, grace periods, payment holds and device changes with test accounts before making Windows entitlement claims.
- [ ] Test both cloud providers with fictional diaries on Android and Windows. Check concurrent changes, an offline edit, a missing password, wrong-account selection, a lost device, interrupted writes, quota errors and expiry. Document which files remain in each provider and how to remove them.
- [ ] Register the publisher’s own production sign-in clients. Test a fresh installation without a developer account or hand-entered application ID. Confirm recovery after a provider switch, consent withdrawal and retirement of a lost device.
- [ ] Test the optional Windows tray, pinned windows and shortcut on a separate PC. Check that private items stay hidden, Ctrl+Alt+N conflicts are explained and edits survive a restart. Verify battery use and synchronization on the phone overnight.
- [ ] Repeat all access checks using Play test purchases and a signed store build. Test reinstall, renewal, interrupted checkout and purchase restoration. Confirm that restoring a purchase does not replace a diary backup.
- [ ] Replace personal-edition help and terms with reviewed store information. Review the [user data policy](https://support.google.com/googleplay/android-developer/answer/10144311), publish the privacy policy, complete Data safety and permission declarations, and check licences, audience and content rating.
- [ ] Review the listing against [Google Play listing guidance](https://support.google.com/googleplay/android-developer/answer/13393723?hl=en-CA). Use current store-build screenshots with fictional entries. Check the feature graphic, Weekfold icon, light and dark themes, large text and screen reader navigation.
- [ ] Verify the signed Android App Bundle on a test track, compare both localized listings with the actual purchase screens and obtain final approval before publishing.
