# PlanMyWeek · A week at the pottery studio

## Why this diary exists

After more than thirty years of using a paper planner, I knew exactly where to look for everything. Monday’s most important task went at the top. Saturday’s plans were on the right. Sunday ran along the bottom of the spread.

When the week ended, I’d open a fresh page and write the unfinished tasks out again. I wanted to keep that familiar weekly view and choose what to carry forward with a tap. That’s how PlanMyWeek began.

*Draft founder copy for review. The studio story below uses entirely fictional people and entries.*

## Demonstration

Open the [sample diary](demo.html) locally in Chrome or Edge. Start in **Phone**. The diary opens on Wednesday, November 10, 2027. The scene follows a ceramicist getting ready for the Oak Street art fair.

| Moment | What to show | Suggested narration |
| --- | --- | --- |
| 0–8 seconds | [Monday to Thursday](art/01-week.png). Point to Wednesday’s “Open kiln” Focus item. | “The kiln is ready. Before I pack anything, I want to see how the blue glaze turned out.” |
| 8–15 seconds | Tap Journal to open [The blue bowls](art/02-journal.png). | “I saved the bowl with the crooked rim for Mum.” |
| 15–25 seconds | Return to the diary and choose **Use full width** on a wide display. Open **Notebook**. | “I can check the packing list and the stall setup while I look at my week.” |
| 25–32 seconds | Show [the tablet](art/06-tablet.png). Point to Saturday’s pottery demo beside the Sunday column, then the note about Jo. | “Jo’s covering the stall while I run the demo at half past one.” |
| 32–40 seconds | Finish on [Sunday’s review](art/04-review.png). | “I’ll take the unfinished tasks into next week and leave the rest here.” |

Use the pre-rendered Sunday review still for the closing shot. The interactive sample stays on Wednesday. At widths below 940 CSS pixels the notebook opens separately. On a wider tablet or desktop, full width leaves room for it beside the diary.

## Rehearsal files

- The [interactive demo](demo.html) uses the same diary rendering and interaction code as the personal edition. The [fictional entries](fixture.js) are created in memory and discarded by Reset or a reload. Basic edits work. Device-only operations are unavailable. Never enter real personal information during a demo.
- The [annual offer](iteration10/store-offer.png) and [Plus confirmation](iteration10/store-plus.png) are simulated checkout screens. The [plan preview](../store-preview/index.html) uses a separate sample diary and simulated day counter. Keep its reset, purchase and export controls away from the production app.
- After changes to the root HTML, run `node release/demo.cjs` to regenerate the isolated frame. Use `node release/demo.cjs --check` to catch a stale frame. Run `node release/capture.cjs --tablet` for just the tablet image or omit the flag for the full set.
- Before publication, re-record from an approved store build, replace the internal preview controls and review all claims against the release checklist in [LISTING.md](LISTING.md).
