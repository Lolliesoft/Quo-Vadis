# 2027 diary · Iterations

**First milestone — an Android APK you can write in offline.** Open the diary, enter a Wednesday appointment at 10:30, rotate the phone, close the app and restart the phone. The appointment should still be on Wednesday at 10:30. This is the first test to run before adding reminders.

The [weekly spread](mockups/week.png), [portrait pages](mockups/portrait.png) and [Anno-Planning](mockups/anno-planning.png) are the visual references. See the [Android build notes](ANDROID.md) for the working app. The [browser preview](Planner-2027.html) remains a temporary demo.

## 1 · Write in the diary on Android

- [x] Build a .NET MAUI project for Android with a separate iOS target. Package the existing page drawings, styles, editor and fonts locally in [HybridWebView](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/controls/hybridwebview).
- [x] Install the first signed APK on a physical Android phone.
- [x] Open to the current local week within the 2027 diary. Use the closest available spread outside that range. Preserve the Sunday strip, both portrait pages and the date links from Anno-Planning.
- [x] Save entries through shared C# code backed by [SQLite](https://learn.microsoft.com/en-us/dotnet/maui/data-cloud/database-sqlite). Confirm a save only after the write succeeds. Keep the draft available if it fails. Support edits and deletions.
- [x] Keep daily and monthly Priority lines. Allow a timed appointment to be marked Priority without changing its slot.
- [x] Carry one unfinished item or all open items into the same categories on the following Monday. Preserve the originals, skip completed or already carried items and retain anything already on next week's page.
- [ ] Review text size, half-hour taps, keyboard, Android Back, rotation and the phone check below during everyday use.

**Phone check** · In airplane mode, save the Wednesday appointment, a Sunday entry, a daily priority, a monthly priority and text in each of the four weekly blocks. Rotate, restart and reopen via the year planner. Check each entry, change one, delete another and reopen. Repeat across January 1 and December 31. Keep the app ID and signing key consistent so the next build can update in place.

## 2 · Add priority reminders and one Monday review

Version 0.2.3 uses [local notifications](https://learn.microsoft.com/en-us/dotnet/maui/platform-integration/local-notifications) and the phone’s clock. Adjust the morning time or appointment lead time in **⋮ → Reminders**.

- [x] Keep separate switches for priority alerts and Monday reviews. Include a test notification and a link to Android settings when blocked.
- [x] Recalculate deadlines after diary changes, device restart and clock changes. Remember delivered slots across restarts.
- [x] Open the relevant entry or review page from a notification without discarding a draft.
- [x] Show torn outer corners on finished weeks and intact perforations on current and future pages.
- [x] Allow several items in a daily or monthly priority box. Group open items into one morning alert per box.

| What you write | Default reminder | Where a tap takes you |
| --- | --- | --- |
| Daily Priority line | Once at 8 am that day | That day's priority |
| Timed appointment marked Priority | 15 minutes before it starts | The appointment |
| Anno-Planning monthly priority | Once at 8 am on the first of the month | That month's priority |
| Phone, @, notepad and pencil blocks | One combined review on Monday at 8 am if any block contains text | The four blocks for that week |

Keep ordinary appointments quiet. For the Monday review, name the filled categories in a single notification and show the complete text inside the diary. For example, **“This week · Calls, email and notes”**. Editing a block after Monday's review should never send a second review. Keep the review and priority alerts independently switchable.

Request [notification permission](https://developer.android.com/develop/ui/compose/notifications/notification-permission) when reminders are enabled. Keep the diary usable if permission is declined. Use shared C# rules to calculate when and what to remind, with separate Android and iOS scheduling code. Follow [Android alarm guidance](https://developer.android.com/develop/background-work/services/alarms) for time-sensitive appointments. If precise timing is unavailable, explain that alerts may arrive late.

**Phone check** · Set a reminder a few minutes ahead, close the diary and lock the phone. Verify it opens the right entry. Move it and verify the old alert is gone. Delete or unmark it and verify no alert fires. Check a restart, a clock or time-zone change, denied permissions and one filled and one empty Monday. Test all four blocks together and confirm a single weekly review.

## 3 · Make it dependable for daily use

- [x] Before upgrading, keep a private recovery copy and verify that entries, IDs, flags, reminder settings and delivery history survive the migration. Cover corruption, rollback and clean restore in automated storage tests.
- [x] Add Today, date highlighting, search and Anno-Planning navigation from December 21, 2026 through 2099. Rename Priority to Dominant without changing old entry keys.
- [x] Extend appointments from 5 am to midnight in half-hour slots every day, including Sunday. Support moving appointments, repeating series and single-date exceptions.
- [x] Add System, Light and Dark themes, writing fonts, covers and an About page. Let each week hide unused sections and redistribute space. Default to Mobile, Send, Checklist and Notepad icons.
- [x] Offer manual carry-forward for unfinished daily Dominant, Phone, Email, To do and Notes items. Keep it off by default, require review and protect existing entries on both pages.
- [x] Show Canadian and US holidays, equinoxes and solstices. Allow separate holiday and vacation colours.
- [x] Add calendar import with review, PDF output through Android printing and a home-screen widget with Today, This week, Dominant and privacy options.
- [x] In portrait, give Sunday a full column on Fri–Sun only. Place the collapsible weekly lists below the three days.
- [x] Share weekly lists across both portrait tabs. Show To do and Notes side by side with independent scrolling. Keep Phone and Email available in Weekly sections. Distinguish teal holidays from Today.
- [x] Stop the schedule at midnight in both orientations and fill the page with the preceding hours. Check all 38 half-hour starts and reverse a swipe at the boundary.

### Device checks

- [ ] Save a backup and restore it into a clean test installation. Verify appointments, lists, repeat exceptions, vacation dates, section visibility and preferences. Check future reminders for duplicates.
- [x] Update version 0.2.3 to 0.3.0 on a physical Android phone. Confirm that the original install time stays unchanged and all existing records match the pre-upgrade snapshot. Keep backups, live data and signing keys outside this repository.
- [x] Update 0.3.0 to 0.3.1 in place on Android and verify all entries against the private recovery copy. Compare landscape and print previews from both packages pixel for pixel in light and dark modes with sample entries.
- [x] Update 0.3.1 to 0.3.2 in place on Android. Verify entries and preferences on first launch and check the installed APK against the signed release. Test independent list swipes with sample entries and repeat the light and dark landscape and print comparisons.
- [x] Update 0.3.2 to 0.3.3 in place on Android. Verify the recovery copy and confirm the final half-hour and midnight labels on the phone. Test both orientations with sample entries and compare daytime and PDF views with 0.3.2.
- [ ] On a test diary, try a Sunday at 5 am and 11:30 pm, edit one repeating occurrence, carry selected items and repeat the same calendar import. Inspect the saved PDF and confirm the widget can hide details.
- [ ] Use the diary alongside the paper version for one week. Review missed taps, small text, Sunday navigation and any unwanted alerts before adding features.

## 4 · Recovery and privacy

- [x] Save a private snapshot before upgrading and verify every existing record. Exercise rollback and alarm-first upgrades with a populated 0.3.3 database.
- [x] Add scheduled encrypted copies, manual backup, history and confirmed recovery. Keep previous JSON files readable.
- [x] Recover single and multiple deleted items for 30 days with conflict detection and support for repeat exceptions.
- [x] Offer Undo and Redo for the last committed entry change, including moves, imports and carry-forward.
- [x] Add optional Android fingerprint and device authentication with a lock delay, immediate locking and reminder and widget privacy.
- [x] Confirm the physical Android update in place, the installed file hash and matching recovery and loaded entry counts.
- [ ] Test biometric unlock with the owner and check a scheduled backup in their chosen folder.

## 5 · [Weekly planning and Android tools](ITERATION-5.md)

- [x] 5.0 · Weekly review with a separate optional reminder, appointment drag and copy, Day view, recurring lists and Dominant items, and actionable reminders.
- [x] 5.1 · Per-entry ink and highlights, writing size, completion style, leather textures and page turn.
- [x] 5.2 · Birthdays, anniversaries, multi-day events, durations, live time marker and bookmark ribbon.
- [x] 5.3 · Search filters, unfinished entries, pins and conflict-aware weekly copies.
- [x] 5.4 · Widget quick add, speech input, Android text sharing, phone, email and directions.
- [x] 5.5 · Backup health alerts, verification without restoration, guided tour and version history.
- [x] Test the build 11 database upgrade with prior snapshots, reminder deliveries, deleted entries and a blocked snapshot path. Compare the archive before and after migration.
- [x] Verify the in-place Android upgrade to build 12, the original installation date, signed APK match and the first-load record comparison.
- [ ] Check real notification timing, speech service availability and a scheduled backup in the owner's chosen folder.

## 6 · Planning, notebooks and the next diary

**[Implemented in PlanMyWeek 0.6.5, personal build 13](ITERATION-6.md).** Keep the familiar weekly spread, the landscape Sunday strip, side-by-side scrolling lists, orange Today and teal holiday labels. Keep the monthly view out. Put optional tools in the menu, Day view or the entry editor so they leave the weekly writing space intact.

### 6.0 · Move and follow up

- [x] **Protect drafts first.** After an interruption, app restart or phone restart, offer to resume or discard an unfinished edit. Keep the saved entry intact until the user saves. Respect fingerprint lock.
- [x] Choose the **PlanMyWeek** identity. Use [Weekfold](mockups/iteration6/weekfold.svg) with the turned-up lower-right corner from **Day Tabs**. Keep the seven day columns and highlighted Wednesday.
- [x] Prepare the [twelve Weekfold colour schemes](mockups/iteration6/). The default artwork is Ocean Blue. Use [Deep Teal](mockups/iteration6/weekfold-deep-teal.svg) with Steel Blue leather for the About preview.
- [x] Rename the app **PlanMyWeek**. Match the Android launcher, Recents, widgets and in-app icon to the selected colour scheme, as in CalorieContext. Keep the leather cover and System, Light or Dark appearance independent of the colour scheme.
- [x] Keep the personalised diary in About. Preview a [gold Weekfold imprint](mockups/iteration6/weekfold-foil.svg), **PlanMyWeek** and the active diary year on the user's chosen cover. Keep the studio artwork and **© [build year] Chunky Corduroy Studios Inc.** The build year can differ from the diary year.
- [x] Keep the personal APK permanently unlocked. Update it in place with the existing application ID, signing key and database. Save a recovery copy before migration and verify the entries after the update.
- [x] Drag appointments between days and weeks. Drag To do items onto a time. Support the same changes through the editor, with an optional overlap warning.
- [x] Convert Dominant items to To do items, appointments or notes. Duplicate individual entries, reorder each list and undo changes.
- [x] Show the original date and the weeks an item was carried through. Keep carry-forward a deliberate choice.
- [x] Add **Waiting for** with elapsed days and optional follow-up reminders.
- [x] Attach a **weekly scratchpad** to one week. Allow moving or dismissing it without changing the weekly lists.

- [x] Retain To do and Notes as the only weekly lists. Preserve items from both retired sections in Notes.

### 6.1 · Notebook and daily journal

- [x] Add notebook pages without a fixed page limit. Support titles, folders, favourites, and links to a week or appointment.
- [x] Offer ruled, blank, dotted and graph paper, typed text, finger or stylus handwriting and sketches.
- [x] Provide shopping lists and reusable checklists. Starting a fresh copy keeps the template intact.
- [x] Add an optional **daily journal** in Day view for memories, accomplishments and reflections.

### 6.2 · Appointments and countdowns

- [x] Set start and end times in 15-minute steps. Keep existing half-hour entries at their exact times. Include notes, location, directions, colour categories and multiple reminders.
- [x] Support repeat rules such as first Monday or last Friday, with an optional end date. Preserve single-date exceptions.
- [x] Offer **important date countdowns** for vacations, birthdays, anniversaries and other chosen events.

### 6.3 · Personalize the diary

- [x] Offer white, ivory, cream, parchment and dark paper in smooth, lightly grained and recycled finishes.
- [x] Emboss initials or a name in gold or silver. Offer multiple coloured bookmark ribbons. Changing the cover must leave the selected icon colour scheme intact.
- [x] Add handwriting fonts, pen thicknesses and optional page-turn and writing sounds.

### 6.4 · Android at a glance

- [x] Check off To do items in the home-screen widget. Offer dedicated Dominant and upcoming appointment widgets.
- [x] Add app-icon shortcuts, an optional ongoing next-appointment notification, custom sounds, vibration and quiet hours. Honour existing lock and privacy choices.

### 6.5 · Backups and the year-end refill

- [x] Preview differences before restoring. Merge without overwriting newer entries, flag conflicts and keep a recovery copy.
- [x] Offer opt-in encrypted export to OneDrive or Google Drive through the Android provider picker or share sheet. Keep local backups available. Export a full year as a printable PDF and appointments as a calendar file.
- [x] Add a **year-end refill** that previews the next diary, carries only selected unfinished items, retains birthdays and recurring events, archives the previous year for reading and lets the owner choose a new cover. Repeating the process must avoid duplicates.
- [x] Keep the diary model and portable backup format shared for a future iPhone build.

### Checks before release

- [ ] Test fingerprint unlock, reminder timing, voice input and scheduled backup delivery on the Android phone. Verify recovery on a separate test installation.
- [x] Upgrade a populated 0.5.5 test diary in place and verify entries, settings, reminder history, deleted items, repeat exceptions and prior backups. Test the daylight-saving and year boundaries.
- [x] Verify local draft recovery after reload. Check that notebook pages, journal entries, sketches, bookmarks, follow-ups, countdowns and links survive restart and backup recovery. Check the print layout and both screen orientations.

## 6.6 · Everyday use, final polish and Google Play readiness

[Version 0.6.6 · Build 14](ITERATION-6.6.md) is permanently unlocked. It keeps the Android application ID, signing identity, records, reminder history and backup compatibility. To do and Notes remain the only weekly lists.

### 6.6.0 · Appearance and navigation

- [x] Give Android Recent apps the same Weekfold artwork as the selected colour scheme. Apply the final choice on leaving Themes & writing. Keep only one launcher icon and preserve the diary position.
- [ ] Verify Recent apps on Samsung One UI with Soft Blush, Neon Synth and Ocean Blue. Check the icon above the card separately from the home screen and app drawer.
- [x] Group the menu, remember collapsed sections and refine the diary controls, opening cover and page feedback.
- [ ] Review the Android system splash, page turns and Weekfold icon on hardware with all 12 schemes in light and dark modes.
- [x] Offer an optional personalised opening cover using the owner's chosen leather, embossing and active diary year. Respect lock and reduced motion settings.
- [x] Offer optional weekend shading that keeps the orange Today highlight and teal holiday labels distinct.

### 6.6.1 · Everyday shortcuts

- [x] **Writing shortcuts.** Put three labelled shortcuts in the existing strip above To do and Notes on both portrait tabs. Keep list settings and collapse controls accessible, even when no lists are visible. Leave the landscape spread, printed pages and Today / Year navigation intact.
  - **Notebook** resumes the last page and reading position, with a way back to all pages. Open the index on the first visit or if the page was removed.
  - **Scratchpad** opens the pad attached to the displayed week. Both tabs share it.
  - **Journal** opens the selected date, otherwise today in the current week or the first visible day when browsing another week. Show the date and a seven-day selector. Keep Journal available in Day view.
  - Resume an unfinished draft or an existing page without duplicating it. Returning from writing restores the same week, tab, visible hours and list positions. Honour archived years and lock settings.
- [x] Add long-press entry actions and optional haptic feedback for page turns, week swipes and completing tasks. Keep drag gestures and screen-reader actions usable.
- [x] Add a date jump from the week heading without a monthly view. Add a return-to-current-time action.
- [x] Let the user choose the appointment hours initially shown. Keep entries outside that range reachable and stop scrolling at midnight.
- [x] Add reusable recurring task templates for daily and weekly routines. Preview the new tasks before applying a template and guard against duplicates.
- [x] Expand appointment category colours on the weekly spread and Day view with readable text labels and better spacing for nearby appointments.
- [x] Add a weekly completion summary showing completed, open and carried-forward items without double counting.
- [x] Offer an optional outstanding Dominant count on the app icon where the Android launcher supports it. Respect notification privacy settings.

### 6.6.2 · Reliability and recovery

- [x] Extend Backup health with an optional reminder when the last successful backup is too old, including when there has never been a successful backup. Avoid duplicate warnings.
- [x] Verify startup, scrolling, backup checks, the 2027–2028 transition and a populated build 13 upgrade. Compare the signed file and the installed APK. Verify the recovery copy and loaded diary on Android.
- [ ] Complete device tests of scheduled notification delivery, authentication, launcher badges, live widgets and backup recovery on a spare installation.

### 6.6.3 · Welcome, guided tour and About

- [x] Show the 12-step PlanMyWeek tour once on a fresh Android installation. Leave upgrades alone, including existing empty diaries. Allow skipping, jumping to a topic and replaying from the menu or About. Keep an open draft or reminder in front of the tour.
- [x] Include all three shortcuts in the tour. Check the first-launch decision in tests and verify an in-place upgrade on Android.
- [ ] Check the welcome on a separate fresh Android installation.
- [x] Prepare privacy information, terms, disclaimers, frequently asked questions, support details and build-year studio credit.

### 6.6.4 · Store subscription preview

- [x] Show the annual preview, updated in Iteration 10 to **$7.99** or **$10.99 for Plus** in each market, billed in CAD in Canada and USD in the US. Start the subscription only after purchase confirmation and renew automatically each year until cancelled.
- [x] Preview the proposed access schedule from first launch. Days 1–4 give full access. On days 5–34, show the offer on day 5 and when editing Dominant, weekly lists or Year Planner. Keep appointments editable. From day 35, make the diary read-only without a subscription. Preserve every entry and allow reading and personal data export throughout.
- [x] Simulate the offer, renewals, expiry and restoration separately from the personal APK. Verify that the personal APK has no subscription screens or billing dependency.
- [ ] After Google Play registration, configure both market prices and test purchases, renewals, cancellation, expiry and purchase restoration in a separate store build.

### 6.6.5 · Release preparation

- [x] Keep the personal APK, sample store preview and bundle rehearsal in separate locations.
- [ ] Confirm incorporation and the studio name before publication. Review branding, privacy, terms, licences and support details.
- [x] Prepare [listing copy](release/LISTING.md), promotional artwork and five screens with fictional data. Check portrait shortcuts using Android accessibility labels.
- [ ] Repeat accessibility and compatibility checks on the final store build. Sign and test the production Android App Bundle after setting up billing and release credentials.

## Iteration 7

[Version 0.7.5 · Build 15](ITERATION-7.md) includes all seven additions. Checked items describe the implementation and automated tests. Open items require hardware verification.

| Addition | Milestone | Where to find it |
| --- | --- | --- |
| My Week at a Glance | 7.0 | Plan menu, alongside Weekly review |
| Natural-language Quick Add | 7.0 | Existing Quick add and dictation |
| Ten-year diary memory | 7.1 | Journal → On this day |
| Enhanced Year Planner | 7.2 | Year → Anno-Planning |
| Digital pencil case | 7.3 | A collapsible toolbar while writing |
| Digital sticky note | 7.3 | A folded corner on the selected week |
| Personal diary bookshelf | 7.5 | My Diaries, alongside year-end refill |

Keep the weekly spread, Sunday strip, three portrait writing shortcuts and shared To do and Notes lists. Keep new panels and reminders optional. Preserve the orange Today highlight, teal holidays and direct navigation from Year to the selected week. Leave out a monthly view. The personal APK stays permanently unlocked. Google Play billing and publication remain separate.

[Build 15 tests](tests/Diary.Core.Tests/Build15Tests.cs) use a populated build 14 fixture, a forced migration failure and a large backup. Keep replacement restores on a separate test installation.

### 7.0 · Plan the week

- [x] **My Week at a Glance** builds on Weekly review. Show appointments, completed and total Dominants and To dos, items carried forward, days journalled and upcoming birthdays. Tap a count to see the matching entries. Avoid counting a carried task twice.
- [x] **Natural-language Quick Add** accepts typed or dictated phrases such as “Dentist next Thursday at 10:30 am for one hour. Remind me the day before.” Interpret common phrases locally, show the exact date, time, duration and reminder, and ask about anything unclear before saving. Keep manual entry available.
- [x] Extend carry history with a discreet count such as ↗ 3. Let the owner choose any future week, preview the destination and undo a confirmed move. Preserve the original history and skip duplicates. Nothing moves automatically.
- [x] Extend appointment conversion to selected note text. Offer several destination dates for a task or appointment, with conflict checks before copying.
- [x] Find free time for a chosen duration, including optional preparation and travel time. Offer up to three weekly goals.

### 7.1 · Protect and expand writing

- [x] Move notebook pages, journals, scratchpads and sketches into dedicated storage. Preserve IDs, dates, links, checklists, favourites, reading positions and drafts. Verify backup, merge, restore and rollback with older diaries. Test larger backups beyond the current 16 MiB limit before adding photographs or page history.
- [x] Add autosave with visible save status, previous versions and 30-day recovery for deleted pages and sketches. Keep the draft on a failed save. Restoring an older page must preserve any newer work.
- [x] **Ten-year diary memory** adds an optional **On this day** in Journal. Browse memories, handwriting and photographs from the same date in up to ten previous years. Respect the journal lock and archive settings. Handle leap days without changing the date of a memory.
- [x] Add photos, bold, italics, underline, bullets, inline checkboxes, highlighter and eraser controls. Pin favourite pages, focus on a full-screen page and export individual pages or journal entries to PDF.
- [x] Turn selected scratchpad text into a To do or Dominant without losing the original. Offer a daily journal reminder.

### 7.2 · Dates, calendars and reminders

- [x] **Enhanced Year Planner** adds optional overlays for vacations, birthdays, statutory holidays, important and medical appointments, personal milestones and custom colour-coded events. Keep the six-month pages readable when dates overlap. Tapping a date opens its week.
- [x] Extend calendar import with optional read-only checks for changes in selected Android calendars. Preview additions, edits, removals and conflicts before applying them locally. Preserve local edits, avoid duplicates and leave source calendars unchanged.
- [x] Extend existing appointment reminders with custom snoozes and rescheduling from a notification. Recheck multiple reminders, ordinal repeats such as the last Friday and single-date exceptions after rescheduling.
- [x] Calculate ages and anniversary years only when the starting year is known. Let the owner choose which reminders to silence during a vacation and resume them afterwards.

### 7.3 · Paper and personalisation

- [x] **Digital pencil case** keeps favourite pens, highlighters, eraser and saved combinations of handwriting, size, ink and highlighting within reach. Changing a preset leaves previous writing intact.
- [x] **Digital sticky note** attaches a coloured note to a week. Minimise it to a folded corner, move it to another week, keep it until dismissed or save it as a notebook page. Keep it distinct from the torn corners marking past weeks.
- [x] Expand leather textures, stitching, aged paper and monogram finishes, including matching leather embossing. Save named colour schemes and use multiple coloured ribbons to bookmark different weeks.
- [x] Offer optional stickers and a temporary reading-glasses mode that enlarges the page without changing saved type sizes. Check both orientations and large text.

### 7.4 · Android shortcuts and widgets

- [x] Add previous and next week controls to the weekly widget. Offer a pinned notebook page, an interactive shopping list and an event countdown as widget choices. Honour privacy and authentication for previews and actions.
- [x] Add a Quick Settings tile for an appointment or note and one-tap directions from an appointment address.
- [x] Offer an optional morning briefing and evening review. Coordinate these with the existing Monday summary, journal reminder, quiet hours and vacation settings. Let each reminder type have its own sound.
- [ ] Verify Samsung home-screen and Recent apps icons across themes, including the corner tab. Check that shortcuts still open the intended entry.

### 7.5 · My Diaries, privacy and recovery

- [x] **Personal diary bookshelf** shows each year's leather cover, year, monogram and embossing. Open a past diary for reading, search across years, start the next refill or export a year as a keepsake PDF. Preserve the archive when changing the current cover.
- [x] Offer a separate journal fingerprint lock and a privacy screen in Recent apps. Keep locked writing out of search snippets, memories, widgets, alerts and exports until authorised.
- [x] Verify a recovery copy before an upgrade changes data. Show backup size and available space. Automatically verify new backups, including pages, sketches and photographs.
- [x] Build **Transfer to a new phone** with a preview and a verified restore. Compare entries, attachments, repeat exceptions, reminders and settings on the destination before considering the transfer complete. Leave the original diary intact.
- [ ] Test fresh install, accessibility, widgets, calendar-provider access, biometric authentication and scheduled notification and backup delivery on Android hardware. Verify the in-place update on the personal phone.

## Iteration 8

[0.8.5 · Personal build 16](ITERATION-8.md) includes the eight extra features. Checkmarks below indicate implementation and software checks.

- [x] **8.0** · Two-week comparison, availability, time blocks, deadlines, subtasks, Someday and Tomorrow’s page. Carry-forward requires confirmation.
- [x] **8.1** · Colour-coded projects with linked entries and pages, progress and archive. Previous and upcoming appointments grouped by title.
- [x] **8.2** · Weekly handwriting, margin notes, attachments, corner turns, stamps, additional cover materials and photographs, three configurable shortcuts and regional calendars.
- [x] **8.3** · Habits, vacation pauses, optional reminders, annual progress, goals, reflection, reference index and Year in Review keepsake.
- [x] **8.4** · Optional lock screen shortcut, reminder centre, calendar invitations, contact links, camera and scan, widget themes, text size and transparency.
- [x] **8.5** · Private items, selective recovery, attachment review, fewer media reads for alerts, guided tour, backup validation and signed build checks.
- [x] Check selective recovery including a linked file and a single notebook page, reject a stale restore preview and restore an encrypted synthetic 24-entry diary into separate storage with byte-for-byte comparison.
- [x] Verify the previous personal build 15 upgrade on Samsung. The original install date and 24 entries matched the first-load snapshot.
- [ ] On the Samsung, confirm the new build 16 upgrade count and installed file. Check fingerprint unlock, background privacy, selected providers, camera and contacts, launcher widgets and notification timing. Confirm screen reader and large-text behaviour.
- [ ] Rehearse encrypted file selection and restore on separate hardware, with mixed notebook pages, drawings, clips, a journal, archived dates and local conflicts. Keep replacement tests off the personal installation.
- [ ] Profile cold start, long diary navigation and memory on a photo-heavy personal-sized fixture. Verify the iPhone target on a Mac before planning iOS distribution.

## Iteration 9

[Personal build 17](ITERATION-9.md) adds all six areas and the eight extra tools. Checkmarks cover implementation and software checks.

- [x] **9.0** Drag and resize appointments, including cross-week moves, schedule To do items, show overlapping blocks, suggest times, mark busy days, compare last year and review weekly balance.
- [x] **9.1** Named follow-ups, tags and projects, reusable shopping and packing checklists, Quick capture inbox, menu search and favourite tools.
- [x] **9.2** Cover and page choices, owner details, handwriting collection, weekly PDF ink and printable inserts with cut marks.
- [x] **9.3** Optional payment diary with recurring schedules, individual settlement, spending totals, paydays, subscription renewals and reminders.
- [x] **9.4** Custom and travel alerts, appointment zones, combined digest, overdue reminders and provider comparison for location and duration.
- [x] **9.5** Index repeated entries, reduce repeated work on page turns and startup, add Diary health check, refresh guided tour and test in-place recovery against fictional diaries.
- [x] Exercise 104 week changes and five year changes using 2,080 entries and 96 pictures in the Chrome test harness. Run `node tests/profile9.cjs` to measure this fixture locally. Timings vary by host.
- [ ] Verify the actual build 17 update count on Samsung, permissions, locked and unlocked behaviour, notification timing across reboot and zone changes, camera, calendar provider, widgets, screen reader, large type and battery behaviour. Test backup replacement only on a separate device.
- [ ] Check a printed sheet for actual dimensions and margins on the intended printer.

## Iteration 10

[Personal build 18](ITERATION-10.md) adds Android and Windows device pairing. Personal editions stay permanently unlocked.

- [x] **10.0** Choose OneDrive or Google Drive folders. Keep offline access and offer individual encrypted file exchange.
- [x] **10.1** Verify encrypted files, detect concurrent edits, offer conflict choices and guard local changes with a safety snapshot.
- [x] **10.2** Adapt tablet and foldable views with a notebook panel, adjustable page widths and pen-only input.
- [x] **10.3** Build the Windows x64 client with a sticky scratchpad, keyboard shortcuts, drop support and desktop settings.
- [x] **10.4** Show linked devices, QR pairing, selective sharing, resume position, attachment review, offline state, sync history and printable recovery kit.
- [x] **10.5** Prepare the fictional demo, revised annual price preview, support materials and local bundle rehearsal.

## Iteration 11 · Automatic Google Drive sync

[Personal build 19](ITERATION-11.md) adds these capabilities. Live transfers require account consent and a paired diary.

- [x] **11.0** Native Google sign-in and app-scoped Drive access.
- [x] **11.1** Migrate an existing pair in place with a verified checkpoint.
- [x] **11.2** Samsung save, foreground, reconnection and background checks.
- [x] **11.3** Windows checks while open or in the tray.
- [x] **11.4** Merge independent changes, hold competing edits for review and track receipts.
- [x] **11.5** Test interrupted transfers, retries, account changes, separate media and recovery.

Includes live status, history, reading position, device-specific reminders, changed attachments, snapshots, storage cleanup and pause controls.
- [ ] Test both cloud providers with disposable data on real devices. Check physical pen and foldable input and try recovery from a printed kit.
- [ ] Complete the [commercial release checklist](release/LISTING.md), including verified entitlements for Android and Windows. No billing or public release is enabled.

## Optional iPhone build

Keep the pages, storage and reminder rules shared from the first iteration. When a [Mac with Xcode](https://learn.microsoft.com/en-us/dotnet/maui/ios/pair-to-mac) is available, build and sign the iOS target, connect iOS notification delivery and repeat the same phone checks. Verify the type size, keyboard and page turns on an iPhone. Test importing an Android backup separately from any future decision about synchronization.

## Iteration 12.0–12.5 · Build 21

[Connected devices and daily planning](ITERATION-12.md) covers Weekfold, Focus, Year in View, Sync Centre, optional OneDrive, Windows tools, the commercial preview and all eight daily planning and keepsake improvements.

## Iteration 13.0–13.5 · Build 22

- **13.0** made schedule lookups more selective and added larger interface text, contrast and motion controls.
- **13.1** added the personal bookshelf, year details and named weekly bookmarks.
- **13.2** added the weekly planning assistant, selectable carry, optional Sunday prompts and a single undoable plan.
- **13.3** added flexible routines, pinned countdowns, natural-language search, optional weather and multiple sticky notes.
- **13.4** improved sync during network interruptions, idling, sign-in expiry and rate limits.
- **13.5** added the isolated account service, client, provider integrations and subscription tests.

See [Iteration 13](ITERATION-13.md) for the upgrade path, samples and features awaiting store registration.

## Iteration 14 · Planning on both devices

Build 26 adds device comparison, adaptive list sizes, tasks and follow-ups, appointment preparation and travel, project links and Inbox filing. The eight additions cover voice, contact picking, custom lists, dragging between lists and onto the timetable, optional progress, draft recovery, the Android weekly widget and the Windows companion.

See [Iteration 14](ITERATION-14.md) for setup and recovery details.

## Iteration 15 · Smarter personal planning

Build 27 covers 15.0 through 15.4 and eight related improvements. See [Iteration 15](ITERATION-15.md) for details. The 15.5 commercial milestone is deferred.

## Iteration 16 · Personal writing, weather and Focus

Build 28 covers 16.0–16.3, including weather outlook alerts, favourite fonts, worksheet import, handwriting variations, category colours, drag to Focus, overflow and unfinished Focus review. See [Iteration 16](ITERATION-16.md).
