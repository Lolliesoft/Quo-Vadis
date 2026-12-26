// Diary dates are UTC midnights. Months are zero-based, like Date.UTC.
(() => {
  const dayMs = 86400000;
  const date = (y, m, d) => new Date(Date.UTC(y, m, d));
  // Convert the phone's calendar day to a diary date before doing week arithmetic.
  const localDate = (now = new Date()) => date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (d, days) => date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days);
  const key = d => d.toISOString().slice(0, 10);
  const weekday = d => (d.getUTCDay() + 6) % 7;
  const monday = d => add(d, -weekday(d));
  const ordinal = d => Math.floor((d - date(d.getUTCFullYear(), 0, 0)) / dayMs);
  const remaining = d => ordinal(date(d.getUTCFullYear(), 11, 31)) - ordinal(d);
  const monthDays = (y, m) => date(y, m + 1, 0).getUTCDate();

  function week(d) {
    // Each ISO week belongs to the year of its Thursday.
    return Math.ceil(ordinal(add(monday(d), 3)) / 7);
  }

  function monthGrid(y, m) {
    const offset = weekday(date(y, m, 1));
    const count = monthDays(y, m);
    return Array.from({ length: 6 }, (_, row) =>
      Array.from({ length: 7 }, (_, col) => {
        const day = row * 7 + col + 1 - offset;
        return day < 1 || day > count ? null : date(y, m, day);
      })
    );
  }

  const api = { date, localDate, add, key, monday, week, ordinal, remaining, monthGrid, monthDays };
  globalThis.DiaryDates = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
