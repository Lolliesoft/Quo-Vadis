# PlanMyWeek 0.12.5 · Build 21

The personal Android and Windows builds include every feature without a purchase or expiry. Use the same signing identity, package name, installation directory and profile as builds 19 and 20. Each device checks the first load against its own database and saves a separate pre-upgrade snapshot. A normal upgrade needs no pairing code, key change, account switch or restore.

## Find the changes

| Start here | What to try |
| --- | --- |
| Week | Open the full seven-day landscape spread. Sunday has its own column. The current month and open-book week number sit above the lists. In portrait, use Mon–Thu or Fri–Sun. Both pages keep the same header type, writing shortcuts and weekly lists. Only today has a filled, italic Focus label. The other labels sit directly in the upper border of the ripple. |
| Year | Year in View opens the annual grid. Tap a month’s Focus box to edit it. Tap a day to return to its week. Existing priority, month and note storage keys remain compatible. |
| Plan → My Day | Review the day, birthdays, upcoming payments, habits and the weekly list. Open the journal from here. Today still goes directly to the week. |
| Plan → Morning briefing | Choose the optional first-open summary or a notification time before noon. Enable Focus and device notifications to receive alerts. |
| Plan → Evening wrap-up | Review completed items, choose unfinished items, confirm what to carry, preview tomorrow and write a journal reflection. To dos keep their week and get a deadline until Sunday’s rollover. |
| Plan → Add in plain English | Try “Dentist next Tuesday at 2:30 for one hour, remind me the day before.” Confirm the actual date and time shown. The parser runs offline, supports English weekdays, today, tomorrow and ISO dates, and never saves an unconfirmed guess. |
| Appointment editor | After a cancellation, choose whether to book a copy of a fitting weekly task. A task without a duration is estimated at 30 minutes. |
| Previous versions | For regular entries, reuse text from up to ten earlier edits observed on this device. Saving remains explicit. Local text history starts with this release and clears on deletion, privacy changes or replacement. Journal and notebook pages use their page history. |
| Plan → Insights | Compare the current diary week, month or year. Weekly completions are attributed to Monday, appointments use completion marks and project time uses scheduled duration. |
| Diary keepsake | Choose the cover, owner, year, weekly spreads and selected memories. Preview what will be printed before exporting a PDF with personal content. |

## 12.0–12.2 · Sync Centre

Open **Sync Centre** from the menu. Review pending local changes, connection details, the last verification and any required action. Test connection checks the current encrypted versions without writing a test appointment. Devices report their last verified receipt or upload. A receipt confirms a particular revision and does not imply the peer is online now. Locked sessions and open editors can delay synchronization.

**My Devices** identifies this device. Rename it here and sync to share its new name. Choose reminder delivery separately on each device. For a replacement, join the same provider with your saved recovery code, choose collections and sync. Review conflicts before accepting a change.

**Retiring a device** affects all other pairings. First secure the cloud account and bring the trusted device up to date. The explicit renewal command creates and verifies a new encrypted copy with a fresh recovery code. Keep the new recovery kit and reconnect only trusted devices. Old copies and existing downloads are still accessible with the old code. This does not remotely wipe a phone.

**Cloud versions** previews an earlier copy, then recovers matching values and missing items after confirmation. It checks the local diary again before committing, keeps a checkpoint, refuses entry removals and pauses sync until reviewed. Previously excluded collections stay local. Use the separate local backups for a full replacement.

**OneDrive** is optional. A public Microsoft application registration is required for live use. The personal build accepts the public application ID on first use. Microsoft sign-in uses the device code flow, delegated Files.ReadWrite.AppFolder and offline_access. Do not enter a client secret. Use **Switch cloud provider** to preview a migration. The original provider retains its files. Complete the switch on the remaining devices before resuming edits. Existing Google Drive users can stay connected.

## 12.3–12.5 · Desktop and release preparation

See [Windows](WINDOWS.md) for the optional desktop tools. The tray, reminders, global shortcut and companion windows are opt-in. Sensitive content remains subject to the diary locks.

Commercial preview work is isolated from the personal builds. PlanMyWeek costs $7.99 annually in the proposed Canadian and US catalogues. Plus adds cloud sync, devices and cloud versions at $10.99 annually. Windows is included in both plans. Trials run through day 4, limited access covers days 5–34, and reading and export remain available from day 35. Preview transactions and Windows verification are simulations. Real billing, verified accounts, publisher registration, policy review, store submission, prolonged battery testing and release certification remain release tasks.

## Verification

Run the core test project against disposable data. Use the day12, sync12, week12, desktop12 and keepsake12 UI tests with playwright-core and Chrome. Run tools/Build-Windows.ps1 for a staged publish and isolated native smoke test. Follow [Android](ANDROID.md) to build, sign with the existing identity and upgrade in place. Never uninstall to work around a failed update. Verify the recovery check, existing content and current provider before changing any sync choices.
