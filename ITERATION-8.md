# PlanMyWeek 0.8.5 · Build 16

The personal Android edition remains permanently unlocked. All pictures in this guide show fictional entries. The week still opens with the same writing space, Sunday placement, teal holidays and orange Today highlight.

## 8.0 · Plan across weeks

- **☰ → Plan → Compare two weeks** shows seven days per column. Booked hours use the union of overlapping appointments. Available time is measured across the 5 am to midnight diary day. Tap a day to reserve a time block or move an appointment. Change the first appointment of a repeating series in its regular editor.
- **Plan → Tomorrow’s page** previews appointments, birthdays, preparations and outstanding items. Select what to carry and confirm. A To do stays in its week with a new deadline unless tomorrow is Monday. An evening alert is optional under **Android → Notification centre**.
- **Plan → Tasks & deadlines** lets you set due dates and check off individual steps. **Organise → Someday** holds undated ideas. Entries only move at your request.

[Two-week comparison](release/iteration8/plan8-compare.png) · [Tomorrow’s page](release/iteration8/plan8-tomorrow.png)

## 8.1 · Projects and references

- **Organise → Projects** groups existing appointments, tasks and notebook pages. Link a page to include its photographs. Choose a colour, set a target date, add budget notes, tick off packing items and mark a project complete or archived. The original entries stay on their diary pages.
- **Organise → Appointment history** groups visits by matching title. Use a consistent name for a series of related visits.
- **Write → A–Z index** keeps references such as gift ideas or restaurants in alphabetical order. Use private notebook pages for sensitive information. The A–Z index itself is public within the unlocked diary.

[Project](release/iteration8/plan8-project.png) · [A–Z index](release/iteration8/journal8-index.png)

## 8.2 · Personalise your paper

- **Write → Write on this week** adds margin notes to individual days. Use **Write directly on this week** to draw over the visible Dominant and appointment areas with a pen, highlighter or eraser. Save before changing the time range. Ink follows the date and time when you scroll or turn the phone. Freehand marks are a screen overlay and are saved in the diary backup. Printed weekly grids omit them.
- Use **Privacy, stamps & paper clips** inside the entry editor to stamp an item Paid, Confirmed, Cancelled, Important or Completed, or write your own stamp. Stamps are visual labels. Mark completion separately to update totals. Each appointment has room for one photo, scan or PDF up to 4 MB. Save before copying. Keep original files separately.
- **Personalise → Writing shortcuts** lets you change the three portrait buttons. Defaults are Notebook, Scratchpad and Journal. Drag the bottom corner inward to skip a full week, or turn off that gesture here.
- **Personalise → Cover photograph** chooses a cover image for the diary year. **Paper, embossing & sound** includes vintage leather, linen, marbled and two-tone finishes alongside suede.
- **Personalise → Holidays & observances** offers Canadian provinces and territories and US states and territories. Choose either country's general calendar, choose its region or hide it. Separate switches control religious and cultural observances, equinoxes, solstices, user-added astronomical events, changes in the phone’s local clock and available moon marks. Add fixed or yearly observances, including personal holidays. For holidays that move each year, enter the date for each year. Public holidays are separate from observances.

Regional dates are generated offline for 2026–2100 by [tools/calendar8.py](tools/calendar8.py) with [Python holidays](https://holidays.readthedocs.io/en/latest/) 0.85 under the [MIT licence](tools/holidays-MIT.txt). Future holiday rules may change. The original moon table covers the 2027 diary.

[Writing shortcuts](release/iteration8/8-shortcuts.png) · [Regional dates](release/iteration8/8-regional.png)

## 8.3 · Habits and memories

Under **Goals & habits**, choose **Habits** to set weekdays, weekly targets, reminders and vacation pauses. Optionally display the tracker in Weekly review. Pick **Personal goals** to record milestones or use **Write → Daily reflection** to record a mood and a few lines about your day.

Open **Annual progress** or use the shortcut in **Year Planner layers** for habits, milestones and completed projects. **Year in Review** is also available from **My Diaries**. Choose sections, memories and photographs, review what will be printed and select **Save as PDF**. Only marked appointments count as attended. Journal content and photos are opt-in. Printed copies are readable outside the app.

[Habits](release/iteration8/journal8-week.png) · [Annual progress](release/iteration8/journal8-annual.png) · [Keepsake preview](release/iteration8/journal8-preview.png)

## 8.4 · Android

- **Android → Notification centre** brings together upcoming, snoozed and missed reminders. A missed reminder is an undelivered alert for an open item. Optional reminders depend on notification permission, quiet hours and phone settings.
- **Android → Widget appearance** adjusts background, transparency and text size. **Lock screen shortcut** uses a silent notification on phones that allow one. Android and diary locks still apply.
- Hold an appointment to link a phone number or prepare a calendar invitation in Android’s share sheet. Contacts are selected individually. The diary stores the chosen name and number locally. Private appointments are excluded.
- In Notebook and Journal, choose **Take photo** or **Scan paper**. Scans support crop, rotation and contrast. The result is an image. No text recognition is performed. The diary works offline. A chosen Android service or sharing destination may require a connection.

## 8.5 · Privacy, storage and recovery

**Protect & recover → Private entries** opens or hides protected items as a group. Enable **Make private** on an entry, or **Make this page private** in the notebook. Unlocking requires Android 11 or later and a fingerprint or device credential. After leaving the diary with these items open, authentication is required on return. Protected items are omitted from Android widgets and scheduled personal alerts. The journal has its own lock.

A private mark controls access in the app. Plain backup files include private writing. Use an encrypted copy for transfer. **Storage & attachments** reports usage and lets you remove selected detached files. Make a separate backup before cleanup.

To recover individual missing entries and pages, open your backup and choose **Choose items…**. Select the missing items and choose **Selected**. **All missing** merges available additions. Conflicts and archived entries stay unchanged. A selected appointment brings its attached file. Project definitions, settings, personal calendars and weekly ink are included in a complete restore. **Replace all** replaces the diary and preferences after separate confirmation. Test it on a separate device.

Use the signed personal APK to upgrade an existing installation in place. The first load verifies entries and settings against a recovery copy without removing earlier safety copies. See [Android setup](ANDROID.md) and [the test checklist](ITERATIONS.md#iteration-8).
