# PlanMyWeek 0.7.5 · Build 15

The personal Android edition remains permanently unlocked. There is no account, trial or subscription. The portrait writing shortcuts and the landscape Sunday strip stay in place. All pictures below use fictional entries in the Android interface test harness.

## 7.0 · Plan the week

**☰ → Plan → My Week at a Glance** shows appointments, Dominants, To do, carry history, journal days and upcoming birthdays. Tap a number to see the corresponding entries. Choose up to three weekly goals.

In **Quick add**, try “Dentist next Thursday at 10:30 am for one hour. Remind me the day before.” Check the proposed date, duration and reminder before saving. Common phrases are interpreted on the device. Dictation uses the phone’s speech service.

**Find free time** suggests openings and can reserve separate preparation and travel blocks. Use the entry actions to copy to several dates or schedule selected note text. In Weekly review choose the destination week, check the preview and confirm. Carry-forward stays manual.

[Weekly totals](release/iteration7/plan7-glance.png) · [Quick add preview](release/iteration7/plan7-quick.png)

## 7.1 · Write and recover

- A notebook edit autosaves after a short pause. Check the save indicator. If a save fails, keep the draft until you can retry.
- Keep favourite pages at hand. Add photos, sketch with highlighter or eraser, and use focus mode for a full writing page. Print an individual page in portrait and choose Save as PDF.
- Restore from up to ten previous page versions. Look for **Recently deleted pages** inside Notebook to recover a deleted page and its sketch within 30 days. Reopen an archived year before changing it.
- **Journal → On this day** looks back up to ten years on the same date. Leap-day memories stay on February 29. Selected scratchpad text can become a Dominant or To do.
- Pictures are compressed for diary use. Keep your original photos separately. Finish unsaved drafts before switching devices.

## 7.2 · Calendar and Year

Choose **☰ → Organise → Year Planner layers** to show or hide public holidays, vacations, birthdays, appointments and personal dates. Tapping a date still opens its week.

Open **Diary tools → Calendar import → Check phone calendar** to compare selected calendars for a date range. Review new events, title and start-time changes, missing copies and local conflicts. A missing event might have moved outside the range. Only apply the changes you want. Checks run on request and leave the source calendars untouched. Duration and location changes are outside the comparison.

Add an original year for birthdays or anniversaries when known. Use **Home screen & alerts** to select which reminders to pause on vacation. Choose your snooze interval and use Reschedule from a notification.

[Year Planner options](release/iteration7/plan7-layers.png)

## 7.3 · Make the diary yours

**Pencil case** remembers combinations of handwriting, size, ink and highlighting. Choose **Write** to edit and **Read** for the formatted page. Under **Write → Sticky notes & stickers** attach a note to the displayed week. Fold it, move it, copy it to Notebook or dismiss it. A move cannot overwrite another note.

**Personalise → My colours & ribbons** saves custom ink colours for light and dark paper and bookmarks individual weeks. The launcher keeps its selected Weekfold palette. Paper and cover options include aged paper, different leather finishes, stitching and matching embossing. **Reading glasses** temporarily enlarges the page. Pan to read and tap **1×** to return.

[Pencil case](release/iteration7/notebook7-pens.png) · [Sticky notes](release/iteration7/7-sticky.png)

## 7.4 · Android

Choose **Personalise → Home screen & alerts** for widget selections, morning briefing, evening review, journal reminders, sounds and vacation settings. This week has arrows. Notebook, Shopping and Countdown use a selected page, list or event. Journal pages never appear in widgets.

Use the Android home-screen widget picker to place a widget. Add the PlanMyWeek tile from Android’s Quick Settings editor. Check notification permissions and quiet hours before relying on scheduled alerts.

[Home screen choices](release/iteration7/android-tools-widget.png)

## 7.5 · My Diaries and recovery

- **Organise → My Diaries** shows years with entries, archived years and the current diary. Tap a cover for its year planner, first week, refill or full-year PDF. A refill saves the cover and monogram. Earlier archives with only a stored cover colour use the current embossing as a fallback.
- **Protect & recover → Journal & screen privacy** can require Android authentication for the journal independently of the main diary. A protected session requires authentication after leaving the app. Android may offer your phone credential. The screen protection option also prevents screenshots. These are device settings.
- **Transfer to a new phone** shows backup size and free space. Prepare an encrypted copy on the original phone. On the new phone choose Receive a diary, review the comparison and choose Merge or Replace all. Merge preserves local conflicts and settings. Replace all restores the saved diary and settings after confirmation. Re-enable device permissions and scheduled backups separately. Keep the source diary until you verify the destination.

[My Diaries](release/iteration7/7-shelf.png) · [Phone transfer](release/iteration7/7-transfer.png)

## Upgrade and testing

Follow the [in-place Android update procedure](ANDROID.md). A build 14 upgrade saves a verified private snapshot before writing schema 7 and checks every row, preference and reminder record inside the transaction. The first interface load verifies a separate copy. The notebook has dedicated SQLite rows. Backups continue to contain the full writing data. The current limits are 24 Mi characters for the combined settings and notebook representation, and 64 MiB for the unencrypted backup. Private snapshots live on the same phone. Keep an independent backup.

The Android 13 emulator retained the original installation date when updated from build 14 to build 15. The starting diary was empty. A weekly goal saved in build 15 survived a subsequent in-place update to the final APK. The separate [migration tests](tests/Diary.Core.Tests/Build15Tests.cs) used a populated build 14 database, checked that a failed upgrade left it unchanged and restored a backup larger than 16 MiB.

The [roadmap](ITERATIONS.md#iteration-7) tracks outstanding physical-device checks. Run the core, calendar and notice projects plus `tests/library7-ui.cjs`, `tests/plan7-ui.cjs`, `tests/notebook7-ui.cjs` and `tests/mobile7-ui.cjs` with Chrome and `playwright-core`. Test replacement restores on a disposable installation.
