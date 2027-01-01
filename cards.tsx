// Carries out what agents asked for a bot's look, as the person: their marks, each wish once. Draws nothing but an error.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MyMarks, type SelectionRow, type ThingId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { ErrorLine, useAction, useHeld, useSelection, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { CardKind, Cards, Carried, PLAIN } from "./contract.ts";
import { type Bot, useSetAbout, useSetLook, wished } from "./marks.ts";

const READ = ["asked"] as const;
const NO_READ = [] as const;

export function CardWishes({
	root,
	bots,
	order,
}: {
	readonly root: WorkspaceId;
	readonly bots: readonly Bot[];
	/** Where a new bot stands: after every other. */
	readonly order: number;
}) {
	const cards = useSelection(Cards, { workspace: root, screen: CodingApp });
	if (cards.kind !== "ready") return null;
	return cards.rows.map((row) => (
		<Card bot={bots.find((bot) => bot.row.row === row.parent)} key={row.row} order={order} row={row} />
	));
}

type CardProps = {
	readonly row: SelectionRow<ThingId>;
	readonly bot: Bot | undefined;
	readonly order: number;
};

function Card({ row, bot, order }: CardProps) {
	const session = row.parent as WorkspaceId;
	const hold = useThing(CardKind, session, row.row as never, READ);
	const marks = useHeld(MyMarks, {}, NO_READ);
	const setLook = useSetLook();
	const setAbout = useSetAbout();
	const { run, error } = useAction();
	const plain = marks.kind === "ready" ? marks.held.plain : undefined;
	const stored = row.marks[Carried.name];
	const carried = typeof stored === "number" ? stored : 0;
	const asked = hold.kind === "ready" ? hold.held.data.asked : undefined;
	const last = asked?.at(-1)?.n ?? 0;
	// The last wish tried here: one that failed waits for the next page, never in a loop.
	const tried = useRef(0);
	useEffect(() => {
		if (asked === undefined || plain === undefined || setLook === undefined || setAbout === undefined) return;
		if (last <= Math.max(carried, tried.current)) return;
		const wishes = asked.filter(({ n }) => n > Math.max(carried, tried.current));
		tried.current = last;
		void run(async (ctx) => {
			await setLook(session, wished(bot?.look ?? { ...PLAIN, order }, wishes), ctx);
			const about = wishes.findLast((wish) => wish.about !== undefined)?.about;
			if (about !== undefined) await setAbout(session, about, ctx);
			await plain.set({ workspace: session, row: row.row, mark: Carried.name, value: last }, ctx);
		});
	}, [asked, plain, setLook, setAbout, last, carried, run, session, bot, order, row.row]);
	return <ErrorLine text={error} />;
}
