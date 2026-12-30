# PlanMyWeek 0.16.3 · Build 28

Install the personal update over the existing app on both devices before using the new fields. Each device checks its own diary and keeps a first-open recovery snapshot. Existing appointments marked Focus appear in the corresponding day automatically. Nothing needs to be retyped.

## 16.0 · Weather for a place you choose

Open **Personalise → Weather strip**. Select a city or search by name, Canadian postal code or US ZIP. Choose the matching area, give it a label such as Home or Cottage and save it as a favourite. You can keep up to 12 favourites on each device. You can also set coordinates by hand or request approximate location once. If the device cannot obtain a location, use search or a saved place.

Select Celsius or Fahrenheit, choose whether the noon forecast belongs under each weekday and press **Save on this device**. Weather is optional. Switching it off preserves favourites. **Clear locations and turn off** clears the stored choices.

- Canadian postal searches use the first three characters locally. US ZIP+4 searches use the first five digits. Area results are approximate. Try the nearest town if a code is missing.
- The alert option checks the next 24 hours when the forecast refreshes while the diary is open. It covers thunderstorms, heavy rain or snow, strong wind and temperature extremes. Device reminders and notification permission are needed for system notifications. Follow official local warnings for safety decisions.
- Location choices stay on the device. Forecasts use the selected approximate coordinates with [MET Norway](https://api.met.no/weatherapi/locationforecast/2.0/documentation). City and US ZIP searches use [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api). These services receive the requesting IP address.
- Canadian area names and coordinates come from [GeoNames postal codes](https://download.geonames.org/export/zip/). The local table uses shorter labels and rounded coordinates. GeoNames, Open-Meteo and MET Norway data are credited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Arrange a commercial geocoder or self-host before subscription distribution under [Open-Meteo’s terms](https://open-meteo.com/en/terms).

## 16.1 · Bring your own font

Open **Themes & writing → Writing → My fonts & handwriting**. Choose **Import font**, select a TTF or OTF file, review the sample and confirm its name. Tap a star to bring a favourite to the top. Choosing a built-in font again keeps your custom fonts available. Ink, size and highlighter controls are on the Writing page. Printed headings and hour labels keep their existing typeface.

Each font can be up to 4 MB. The library holds about 6 MB of font files before encoding. A backup includes the saved personal fonts. **Sync Centre → Sync preferences → Personal fonts** is off by default. Enable it on both paired devices to include the files, selection and favourites in encrypted sync. Only copy fonts you have permission to share. Removing a font leaves all entry text intact.

## 16.2 · Make a handwriting font

1. Choose **Create handwriting**. Draw with your finger, pen or mouse. Start with the short trial or go straight to the alphabet. The ruled pad includes undo and clear.
2. Use **Variation** to supply a second version of a character. Alternate shapes can appear in context. Unwritten letters use a fallback font.
3. To work on paper, save the PDF under **Worksheet**. Print it, fill the boxes in dark ink and photograph the whole page including all four alignment marks. Choose a JPG, PNG or WebP up to 12 MB. Align the corners, check the extracted letters and select which ones to keep. A second sheet can supply variations.
4. Open **Review**, test a phrase, edit any letter that needs another pass, name the font and save. The app creates a TrueType font for diary use.

The in-progress draft stays in local web storage. The worksheet photo is processed on the device. Save the finished font before changing devices. The optional font sync covers the generated font, excluding the draft and original photo.

## 16.3 · Keep one original in two places

**Appointments** use their Focus checkbox and follow their scheduled day. For **To do**, **Notes**, **Phone** and **Email**, select the star or **Show in Focus** and choose a day in that week. You can also drag an eligible weekly item by its handle to the Focus box.

The link leaves the original entry in place. Editing or completing it updates both views. Removing the link keeps its text, details and existing list position. A link adds no second reminder. Existing daily Focus items keep their order.

Category colours distinguish entries. Open the overflow count or double-tap the box to see the full list. **Unfinished Focus** is available in the planning menu and Evening wrap-up, with a shortcut in **My Day** from 5 pm. Open an item to reschedule it, or tick it to complete the original. The review leaves unfinished work in place until you decide.

## Verification

The core tests use isolated SQLite diaries to check upgrade copies, restore, contacts, Focus, font sharing and weather handling. Browser tests exercise the editors, font rendering, generated glyphs, worksheet extraction and both orientations. No test requires a personal diary or a live location.
