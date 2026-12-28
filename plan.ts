// When a routine runs: the next time of its plan by its own time zone's clock, and the plan in words.
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Plan } from "./contract.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Whether this computer knows time zone `timeZone`. */
export function knownZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone });
		return true;
	} catch {
		return false;
	}
}

/** What the clock of `timeZone` shows at `at`, as if it were UTC. */
function clockAt(at: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		hourCycle: "h23",
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	}).formatToParts(at);
	const of = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	return Date.UTC(of("year"), of("month") - 1, of("day"), of("hour"), of("minute"));
}

/** When the clock of `timeZone` shows `clock`; in the hour a spring change skips, as much later. */
function whenShows(clock: number, timeZone: string): number {
	const offset = (at: number) => clockAt(at, timeZone) - at;
	const first = clock - offset(clock);
	const second = clock - offset(first);
	return clockAt(second, timeZone) === clock ? second : Math.max(first, second);
}

/** The first time of `plan` after `after`; 0 for a plan without days. */
export function nextTime(plan: Plan, after: number): EpochMs {
	const minute = Math.floor(after / MINUTE) * MINUTE;
	const clock = clockAt(minute, plan.timeZone);
	if (plan.kind === "hourly") {
		const past = new Date(clock).getUTCMinutes();
		return (minute + ((plan.minute - past + 60) % 60 || 60) * MINUTE) as EpochMs;
	}
	const today = Math.floor(clock / DAY) * DAY;
	for (let day = 0; day <= 8; day++) {
		const date = today + day * DAY;
		if (!plan.days.includes(new Date(date).getUTCDay())) continue;
		const at = whenShows(date + plan.minute * MINUTE, plan.timeZone);
		if (at > after) return at as EpochMs;
	}
	return 0 as EpochMs;
}

const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAYS = NAMES.map((name, day) => ({ day, name, short: name.slice(0, 3), letter: name.slice(0, 1) }));

/** `plan` in words: "Every Monday at 8:30 AM". */
export function planWords(plan: Plan): string {
	if (plan.kind === "hourly") return `Every hour at :${String(plan.minute).padStart(2, "0")}`;
	const time = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(
		plan.minute * MINUTE,
	);
	const days = DAYS.filter(({ day }) => plan.days.includes(day));
	const weekdays = days.length === 5 && days.every(({ day }) => day > 0 && day < 6);
	const which =
		days.length === 7
			? "Every day"
			: weekdays
				? "Every weekday"
				: days.length === 1
					? `Every ${days[0]?.name}`
					: days.map(({ short }) => short).join(", ");
	return `${which} at ${time}`;
}
