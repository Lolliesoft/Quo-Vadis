const { test } = require("node:test");
const assert = require("node:assert/strict");
const { date, localDate, add, key, monday, week, ordinal, remaining, monthGrid, monthDays } = require("../calendar.js");

test("the phone's local Monday starts a new spread, including across New Year", () => {
  const sunday = new Date(2027, 0, 3, 23, 59, 59, 999);
  const next = new Date(+sunday + 1);
  assert.equal(key(localDate(sunday)), "2027-01-03");
  assert.equal(key(monday(localDate(sunday))), "2026-12-28");
  assert.equal(key(monday(localDate(next))), "2027-01-04");
});

test("the November sample runs Monday 8 through Sunday 14 in ISO week 45", () => {
  const start = monday(date(2027, 10, 11));
  assert.equal(key(start), "2027-11-08");
  assert.equal(key(add(start, 6)), "2027-11-14");
  assert.equal(week(start), 45);
  assert.equal(week(add(start, 7)), 46);
  assert.equal(ordinal(start), 312);
  assert.equal(remaining(start), 53);
});

test("the first and last spreads include adjacent years", () => {
  assert.equal(key(monday(date(2027, 0, 1))), "2026-12-28");
  assert.equal(week(date(2027, 0, 3)), 53);
  assert.equal(week(date(2027, 0, 4)), 1);
  assert.equal(key(add(monday(date(2027, 11, 31)), 6)), "2028-01-02");
  assert.equal(week(date(2028, 0, 2)), 52);
  assert.equal(week(date(2028, 0, 3)), 1);
  assert.equal(monthDays(2028, 1), 29);
  assert.equal(remaining(date(2028, 0, 1)), 365);
});

test("every day of 2027 appears once in the correct Monday-first column", () => {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let index = 0;
  for (const [m, length] of lengths.entries()) {
    assert.equal(monthDays(2027, m), length);
    const grid = monthGrid(2027, m);
    assert.equal(grid.length, 6);
    assert.ok(grid.every(row => row.length === 7));
    let days = 0;
    for (const [slot, d] of grid.flat().entries()) {
      if (d === null) continue;
      assert.equal(d.getTime(), Date.UTC(2027, m, ++days));
      assert.equal(slot % 7, (index + 4) % 7); // January 1 was Friday.
      assert.equal(ordinal(d), index + 1);
      assert.equal(remaining(d), 364 - index);
      assert.equal(week(d), index < 3 ? 53 : Math.floor((index - 3) / 7) + 1);
      index++;
    }
    assert.equal(days, length);
  }
  assert.equal(index, 365);
});
