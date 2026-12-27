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

## Optional iPhone build

Keep the pages, storage and reminder rules shared from the first iteration. When a [Mac with Xcode](https://learn.microsoft.com/en-us/dotnet/maui/ios/pair-to-mac) is available, build and sign the iOS target, connect iOS notification delivery and repeat the same phone checks. Verify the type size, keyboard and page turns on an iPhone. Test importing an Android backup separately from any future decision about synchronization.
