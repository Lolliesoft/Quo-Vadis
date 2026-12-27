# PlanMyWeek · Google Play listing draft

**Internal draft for a future store edition. Publication is on hold.** The personal APK stays permanently unlocked. The separate subscription preview uses sample data and cannot take payments.

## App name

PlanMyWeek

## Short description

A paper-style weekly planner with appointments, to-do lists and a daily journal.

## Full description

Turn your phone sideways to see Monday through Sunday on one two-page spread. Hold it upright to give each day more room. Your To do and Notes lists stay with you on both halves of the week.

Plan your day

• Write your top priorities in the Dominant box above each day’s schedule.
• Book appointments in 15-minute steps. Drag a plan to a new time or tap Today to find your way back.
• Set reminders and choose the hours you see first. Scroll from 5 am to midnight when you need the rest of the day.

Keep a place for ideas

• Tap Notebook to pick up where you left off.
• Jot down ideas in Scratchpad and find them again on that week’s page.
• Open Journal, choose a day and write a few lines about it.

Start next week without rewriting your lists

Weekly review shows what you finished, what’s still open and what you carried forward. Choose which tasks to move, mark others done and leave the rest where they are. Save a routine as a template and preview the tasks before you add them.

Make the diary yours

Choose a cover, a colour scheme and a typed or handwriting font. Use the year planner to mark vacations and important dates. Import calendar events, export a PDF or set up automatic backups. Undo a mistake or recover deleted entries for up to 30 days.

Access and annual subscription

The first day you open PlanMyWeek counts as day 1. You can try every feature on days 1–4 without subscribing.

On days 5–34, you can still edit appointments, Notebook, Scratchpad and Journal. Editing Dominant, the weekly To do and Notes lists, or the year planner requires a subscription.

From day 35, your diary is read-only unless you subscribe. You can always read and export your existing entries.

The annual subscription unlocks all features. It starts only when you confirm a purchase and renews automatically each year until you cancel. You can manage or cancel your subscription in Google Play.

---

## Regional purchase copy · internal

Use one regional version in the purchase screen. Keep the offer visible beside the confirmation control. Read the actual price and currency from Google Play and verify both against the planned amounts before launch.

| Market | Planned annual price | Purchase screen |
| --- | --- | --- |
| Canada · en-CA | CAD $4.99 | $4.99 per year. Billed in Canadian dollars. Renews automatically each year until you cancel. |
| United States · en-US | USD $4.99 | $4.99 per year. Billed in US dollars. Renews automatically each year until you cancel. |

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

Run `node release/capture.cjs` from the project root with Chrome and `playwright-core` available to recreate these images from the planner and fictional entries. Check the [Play preview asset guidance](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en-419) before replacing them with final store screenshots.

## Internal release checklist

### Preview and access checks

- [ ] Open the [standalone subscription preview](../store-preview/index.html) in each market. Run `node tests/store-preview-ui.cjs`. Check days 1, 4, 5, 34 and 35, including a skipped launch on day 5.
- [ ] Verify the day-5 offer can be dismissed. Try each restricted edit, then check that appointments and writing still work through day 34. Verify reading and export across every state.
- [ ] Test confirmation, pending and abandoned purchases, renewal, cancellation, expiry and restoring access. Confirm that changes in access leave every entry intact.
- [x] Verify that the personal APK contains no store offer, billing dependency or access clock.
- [x] Check the unsigned bundle structure using `tools/Test-PlayBundle.ps1`. This local rehearsal contains the personal code and must stay out of Play Console.

### Before publication

- [ ] Confirm incorporation, publisher identity, developer registration, support contact and the production application ID. Keep the existing personal package and signing identity separate.
- [ ] Implement Google Play Billing in the store build and configure both regional prices. Verify product details, ongoing subscriber benefits, management and cancellation against the [Google Play subscription policy](https://support.google.com/googleplay/android-developer/answer/9900533).
- [ ] Repeat all access checks using Play test purchases and a signed store build. Test reinstall, renewal, interrupted checkout and purchase restoration. Confirm that restoring a purchase does not replace a diary backup.
- [ ] Replace personal-edition help and terms with reviewed store information. Review the [user data policy](https://support.google.com/googleplay/android-developer/answer/10144311), publish the privacy policy, complete Data safety and permission declarations, and check licences, audience and content rating.
- [ ] Review the listing against [Google Play listing guidance](https://support.google.com/googleplay/android-developer/answer/13393723?hl=en-CA). Use current store-build screenshots with fictional entries. Check the feature graphic, Weekfold icon, light and dark themes, large text and screen reader navigation.
- [ ] Verify the signed Android App Bundle on a test track, compare both localized listings with the actual purchase screens and obtain final approval before publishing.
