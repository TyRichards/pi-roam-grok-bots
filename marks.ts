// Reading a bot's look off its row, and writing it: a plain call on the person's own marks.
import { type Context, MyMarks, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { type PagedHold, useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { BotAbout, BotLook, Bots, COLORS, IsBot, type Look, PLAIN, SHAPES, type Wish } from "./contract.ts";

const NO_READ = [] as const;

export type BotRow = SelectionRow<WorkspaceId>;
export type Bot = { readonly row: BotRow; readonly look: Look };

/** The look a stored mark says; what this version doesn't know in it draws as the plain look. */
export function lookFrom(stored: unknown): Look {
	const look = parsed(stored);
	if (look === undefined) return PLAIN;
	return {
		shape: SHAPES.find((shape) => shape === look.shape) ?? PLAIN.shape,
		color: COLORS.find((color) => color === look.color) ?? PLAIN.color,
		pinned: look.pinned === true,
		section: typeof look.section === "string" && look.section !== "" ? look.section : PLAIN.section,
		order: typeof look.order === "number" ? look.order : PLAIN.order,
		chief: look.chief === true,
	};
}

/** `look` with what `wishes` ask, one after another; the rest of it stays. */
export function wished(look: Look, wishes: readonly Wish[]): Look {
	let now = look;
	for (const { shape, color, section, pinned } of wishes)
		now = {
			...now,
			shape: shape ?? now.shape,
			color: color ?? now.color,
			section: section?.trim() ?? now.section,
			pinned: pinned ?? now.pinned,
		};
	return now;
}

function parsed(stored: unknown): Partial<Look> | undefined {
	if (typeof stored !== "string" || stored === "") return undefined;
	try {
		const value: unknown = JSON.parse(stored);
		return typeof value === "object" && value !== null ? value : undefined;
	} catch {
		return undefined;
	}
}

/** The person's bots below `root`, in their own order, and the list's state. */
export function useBots(root: WorkspaceId): { readonly list: PagedHold<BotRow>; readonly bots: readonly Bot[] } {
	const list = useSelection(Bots, { workspace: root, screen: CodingApp });
	const rows = list.kind === "ready" ? list.rows : undefined;
	const bots = useMemo(
		() =>
			(rows ?? [])
				.map((row) => ({ row, look: lookFrom(row.marks[BotLook.name]) }))
				.sort((a, b) => a.look.order - b.look.order || a.row.name.localeCompare(b.row.name)),
		[rows],
	);
	return { list, bots };
}

/** Writes a bot's look (`null`: no bot any more); `undefined` until the person's marks are held. */
export function useSetLook(): ((session: WorkspaceId, look: Look | null, ctx: Context) => Promise<void>) | undefined {
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held.plain : undefined;
	return useMemo(
		() =>
			marks === undefined
				? undefined
				: async (session, look, ctx) => {
						const at = { workspace: session, row: session };
						if (look !== null) await marks.set({ ...at, mark: BotLook.name, value: JSON.stringify(look) }, ctx);
						await marks.set({ ...at, mark: IsBot.name, value: look !== null }, ctx);
					},
		[marks],
	);
}

/** The bots not pinned by section, the sections in the order of their first bot. */
export function sectionsOf(bots: readonly Bot[]): ReadonlyMap<string, readonly Bot[]> {
	const sections = new Map<string, Bot[]>();
	for (const bot of bots) {
		if (bot.look.pinned) continue;
		const there = sections.get(bot.look.section);
		if (there === undefined) sections.set(bot.look.section, [bot]);
		else there.push(bot);
	}
	return sections;
}

/** Every section name in use, a pinned bot's own too. */
export function sectionNames(bots: readonly Bot[]): readonly string[] {
	return [...new Set(bots.map(({ look }) => look.section))];
}

/** Where a drag drops a bot: in the grid or a section, before a bot there or at its end. */
export type Spot = {
	readonly pinned: boolean;
	readonly section?: string | undefined;
	readonly before?: WorkspaceId | undefined;
};

/** The looks to write so `moved` stands at `spot`: its own, and each bot's whose number changes. */
export function placed(bots: readonly Bot[], moved: WorkspaceId, spot: Spot): readonly Bot[] {
	const bot = bots.find(({ row }) => row.row === moved);
	if (bot === undefined || spot.before === moved) return [];
	const look = { ...bot.look, pinned: spot.pinned, section: spot.section ?? bot.look.section };
	const rest = bots.filter((each) => each !== bot);
	const before = rest.findIndex(({ row }) => row.row === spot.before);
	const at = before >= 0 ? before : rest.length;
	return numbered(bots, [...rest.slice(0, at), { ...bot, look }, ...rest.slice(at)], [...sectionsOf(bots).keys()]);
}

/** The looks to write so section `moved` stands before section `before`, or last. */
export function placedSection(bots: readonly Bot[], moved: string, before: string | undefined): readonly Bot[] {
	if (before === moved) return [];
	const rest = [...sectionsOf(bots).keys()].filter((section) => section !== moved);
	const found = before === undefined ? -1 : rest.indexOf(before);
	const at = found >= 0 ? found : rest.length;
	return numbered(bots, bots, [...rest.slice(0, at), moved, ...rest.slice(at)]);
}

/** Those of `next` whose number changes when all are numbered through: the pinned ones, then section by section. */
function numbered(bots: readonly Bot[], next: readonly Bot[], sections: readonly string[]): readonly Bot[] {
	const inside = sectionsOf(next);
	const names = [...sections, ...[...inside.keys()].filter((name) => !sections.includes(name))];
	const all = [...next.filter(({ look }) => look.pinned), ...names.flatMap((name) => inside.get(name) ?? [])];
	return all
		.map((each, order) => (each.look.order === order ? each : { ...each, look: { ...each.look, order } }))
		.filter((each) => bots.find(({ row }) => row === each.row)?.look !== each.look);
}

/** The bot after `target` in its group, `moved` itself passed over; `undefined`: `target` is the last. */
export function following(bots: readonly Bot[], target: Bot, moved: WorkspaceId): WorkspaceId | undefined {
	const { pinned, section } = target.look;
	const group = bots.filter(
		({ look, row }) => row.row !== moved && look.pinned === pinned && (pinned || look.section === section),
	);
	return group[group.indexOf(target) + 1]?.row.row;
}

/** Writes what a bot is for; `undefined` until the person's marks are held. */
export function useSetAbout(): ((session: WorkspaceId, about: string, ctx: Context) => Promise<void>) | undefined {
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held.plain : undefined;
	return useMemo(
		() =>
			marks === undefined
				? undefined
				: async (session, about, ctx) => {
						await marks.set({ workspace: session, row: session, mark: BotAbout.name, value: about }, ctx);
					},
		[marks],
	);
}
