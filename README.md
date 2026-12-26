# Quo Vadis · 2027

An English-language Android design study for a longtime user of the Business weekly refill. The browser mockup opens to **8–14 November 2027**, week 45. The spread keeps four days on the left page, two days and four note areas on the right, and Sunday across the bottom.

[Download the offline preview](https://github.com/Lolliesoft/Quo-Vadis/raw/refs/heads/main/Planner-2027.html) · [Blank refill](mockups/week.png) · [Portrait pages](mockups/portrait.png) · [Writing](mockups/writing.png)

[Proposed Android and iPhone iterations](ITERATIONS.md) cover the first installable diary, priority reminders, the Monday review and backups.

![Weekly spread with fictional entries](mockups/week-with-entries.png)

## Try the pages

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
node tests/screens.cjs
```

The UI checks use Chrome touch emulation at 390 × 844 and 844 × 390, plus a desktop viewport. The mockups are screenshots of the same interactive pages. Font credits and licenses are in [fonts](fonts/NOTICE.txt).

Independent personal design study. Quo Vadis and Anno-Planning are used to identify the paper planner that inspired this project.
