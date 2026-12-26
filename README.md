# Quo Vadis · 2027

An English-language .NET MAUI diary for Android, based on the Business weekly refill. The spread keeps four days on the left page, two days and four note areas on the right, and Sunday across the bottom.

## Android diary · Iteration 2

The installed app opens to the current local week, or the closest spread in the 2027 diary. Turn the phone sideways to see both pages. Tap the date or the three dots for the weekly menu. In landscape, tap the week number. Tap **This week** to go back to the current page.

- Tap a line to write. Choose a half hour, mark **Priority** if needed and tap **Save**.
- Each daily and monthly **Priority** box holds a list. Tap an empty box to write the first item. Tap it again and choose **Add priority** to write another. Check off individual items or tap their text to edit or delete them. Unfinished priorities appear first. A blue **+N** shows how many more items are in the box. Tap it to read them all.
- Past weeks have torn lower corners. The current week and future weeks keep their perforated tabs. The change happens on Monday at midnight by the phone’s local clock. The first spread, December 28 through January 3, gets its torn corners on January 4, 2027.
- Add separate items in the Phone, Email, To do and Notes blocks. Open a filled block to check items off, edit them, or tap **Next week** beside an unfinished item.
- To copy everything still open, select **Carry forward** in the weekly menu. The original items stay marked on the old page. Completed and previously copied items are skipped. New items are added to the same sections alongside anything already written. The final spread has no following week.
- Entries are stored in a private SQLite database on the device. **Keep this installation in place.** Uninstalling or clearing app data can remove the diary. Export and restore are still planned. Use the same application ID and signing identity for updates.

See [Android build instructions](ANDROID.md) and the [iteration plan](ITERATIONS.md). The app project includes a separate iOS target for future testing.

### Reminders

[Priority list](mockups/priority-list.png) · [Reminder settings](mockups/reminders.png) · [Past week with torn tabs](mockups/past-week.png)

Allow Android notifications when the diary opens. Go to **⋮ → Reminders** to change the morning time, choose an appointment lead time, switch either kind of reminder off or send a test. If Android has blocked notifications, this screen links to the relevant settings.

| Entry | Default alert in local time |
| --- | --- |
| Appointment marked Priority | 15 minutes before it starts |
| Daily priorities | One alert for unfinished items at 8 am that day |
| Anno-Planning priorities | One alert for unfinished items at 8 am on the first day of the month |
| Phone, Email, To do and Notes | One Monday review at 8 am listing the filled sections |

Tap a priority alert to open the entry. A Monday review takes you to the four weekly sections. A week with no notes stays quiet. Add items or carry them forward before the review time. Changes after a review won’t send it again. Unmarked appointments stay quiet.

The diary schedules reminders locally. New morning entries added after the chosen time do not trigger a late alert. If you mark an upcoming appointment inside its lead time, the reminder appears right away. If a reminder opens while you’re writing, save or close the draft first.

## Browser preview

The browser mockup opens to **8–14 November 2027**, week 45. The browser is a temporary design preview. Permanent storage, reminders, checklists and carry-forward are features of the installed app.

[Download the offline preview](https://github.com/Lolliesoft/Quo-Vadis/raw/refs/heads/main/Planner-2027.html) · [Blank refill](mockups/week.png) · [Portrait pages](mockups/portrait.png) · [Writing](mockups/writing.png)

![Weekly spread with fictional entries](mockups/week-with-entries.png)

### Try the pages

Open **Planner-2027.html** in a browser. All fonts and dates are in this one file. There is no installation or sign-in. This is an interactive mockup. **Entries disappear when you reload or close it.** Use sample appointments for testing.

- Rotate your phone sideways for the full spread. Hold it upright for one page at a time. A desktop browser has orientation buttons above the phone.
- Swipe across the paper to turn pages. In portrait, use the top arrows to jump a week or the bottom tabs to change pages. A desktop keyboard also supports the left and right arrows.
- Tap a time, a priority area or a note to write. The time selector lets you pick a half-hour precisely. Erase the text and tap **Save** to clear an entry.
- Tap the week number in landscape or the three dots in portrait to switch on **Sample entries** for November 8–14.
- Tap one of the three miniature calendars or **Year** to open Anno-Planning. Select any date to go straight to that week.

## Anno-Planning

![Full-year spread for 2027](mockups/anno-planning.png)

[View the two six-month pages in portrait](mockups/year-portrait.png)

The blue bands mark Sundays. Bold numbers give the ISO week at each Monday and at the start of January. January 1–3 belong to week 53 of 2026. The first Monday of 2027 is January 4. Across the 53 spreads, the printed dates run from December 28, 2026 to January 2, 2028.

Moon symbols use [U.S. Naval Observatory phase times](https://aa.usno.navy.mil/calculated/moon/phases?date=2027-01-01&format=t&nump=52&submit=Get+Data) converted to the fixed UTC−5 offset on the paper insert. The November 11 labels demonstrate holiday placement. The preview does not include a full regional holiday calendar.

## Source and checks

The editable version starts at [index.html](index.html). Calendar math lives in `calendar.js`, the page drawings in `paper.js` and interactions in `planner.js`. The prototype makes no network requests.

Run these commands from the repository root with Node.js 20 or later. The build and date tests need no packages.

```sh
node build.cjs
node tests/calendar.test.cjs
```

The browser checks and screenshot scripts use Chrome and `playwright-core`.

```sh
npm install --no-save --package-lock=false playwright-core
node tests/ui.cjs
node tests/ui.cjs Planner-2027.html
node tests/reminders-ui.cjs
node tests/screens.cjs
```

The UI checks use Chrome touch emulation at 390 × 844 and 844 × 390, plus a desktop viewport. The mockups are screenshots of the same interactive pages. Font credits and licenses are in [fonts](fonts/NOTICE.txt).

Independent personal design study. Quo Vadis and Anno-Planning are used to identify the paper planner that inspired this project.
