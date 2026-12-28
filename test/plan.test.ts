// When routines run: their next times across zones, week ends and clock changes, and the plan in words.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Plan } from "../contract.ts";
import { nextTime, planWords } from "../plan.ts";

const days = (list: number[], minute: number, timeZone = "America/Chicago"): Plan => ({
	kind: "days",
	days: list,
	minute,
	timeZone,
});
const next = (plan: Plan, after: string) => new Date(nextTime(plan, Date.parse(after))).toISOString();

it("finds the next time by the plan's own clock", () => {
	// Monday 28 December 2026, 07:00 in Chicago.
	assert.equal(next(days([1], 510), "2026-12-28T13:00:00Z"), "2026-12-28T14:30:00.000Z");
	assert.equal(next(days([1], 510), "2026-12-28T14:30:00Z"), "2027-01-04T14:30:00.000Z");
	assert.equal(next(days([1, 2, 3, 4, 5], 540), "2027-01-01T20:00:00Z"), "2027-01-04T15:00:00.000Z");
	// Already Tuesday in Tokyo.
	assert.equal(next(days([2], 60, "Asia/Tokyo"), "2026-12-28T15:30:00Z"), "2026-12-28T16:00:00.000Z");
	assert.equal(nextTime(days([], 0), 0), 0);
});

it("keeps the hour on the clock when the clocks change", () => {
	const daily = days([0, 1, 2, 3, 4, 5, 6], 510);
	assert.equal(next(daily, "2027-03-13T20:00:00Z"), "2027-03-14T13:30:00.000Z");
	assert.equal(next(daily, "2027-11-06T20:00:00Z"), "2027-11-07T14:30:00.000Z");
	// 02:30 doesn't exist on 14 March: 03:30 then, and 02:30 again the day after.
	const night = days([0, 1, 2, 3, 4, 5, 6], 150);
	assert.equal(next(night, "2027-03-14T06:00:00Z"), "2027-03-14T08:30:00.000Z");
	assert.equal(next(night, "2027-03-14T08:30:00Z"), "2027-03-15T07:30:00.000Z");
});

it("runs every hour at its minute, also in a zone half an hour off", () => {
	const hourly = (minute: number, timeZone: string): Plan => ({ kind: "hourly", minute, timeZone });
	assert.equal(next(hourly(15, "UTC"), "2026-12-28T10:14:59Z"), "2026-12-28T10:15:00.000Z");
	assert.equal(next(hourly(15, "UTC"), "2026-12-28T10:15:00Z"), "2026-12-28T11:15:00.000Z");
	assert.equal(next(hourly(0, "Asia/Kolkata"), "2026-12-28T10:00:00Z"), "2026-12-28T10:30:00.000Z");
});

it("says a plan in words", () => {
	assert.equal(planWords(days([1], 510)), "Every Monday at 8:30 AM");
	assert.equal(planWords(days([1, 2, 3, 4, 5], 540)), "Every weekday at 9:00 AM");
	assert.equal(planWords(days([0, 1, 2, 3, 4, 5, 6], 0)), "Every day at 12:00 AM");
	assert.equal(planWords(days([1, 3], 780)), "Mon, Wed at 1:00 PM");
	assert.equal(planWords({ kind: "hourly", minute: 5, timeZone: "UTC" }), "Every hour at :05");
});
