// Keeps shared bots in sync across people:
// 1. Auto-publishes a `ProfileKind` for existing bots when their Admin's sidebar is open (so bots created before
//    `ProfileKind` existed become shared bots automatically).
// 2. Auto-adopts any shared bot's `ProfileKind` into an invited user's sidebar (so shared bots show up as real Grok
//    bots with their creator's avatar, color, and bubbles — never as generic gray chats in "Other chats") and keeps
//    their avatar/color/description synced live when the creator updates them.
import type { SelectionRow, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MyMarks } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { useAction, useHeld, useMakeIn, useSelection, useThing, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useRef } from "react";
import { BotAbout, PLAIN, ProfileAdopted, ProfileKind, Profiles } from "./contract.ts";
import { type Bot, useSetAbout, useSetLook } from "./marks.ts";

const READ = ["profile"] as const;
const NO_READ = [] as const;

export function SharedProfiles({
	root,
	bots,
	order,
}: {
	readonly root: WorkspaceId;
	readonly bots: readonly Bot[];
	readonly order: number;
}) {
	const profiles = useSelection(Profiles, { workspace: root, screen: CodingApp });
	const rows = profiles.kind === "ready" ? profiles.rows : undefined;
	const published = useMemo(() => new Set<WorkspaceId>((rows ?? []).map((row) => row.parent as WorkspaceId)), [rows]);
	if (rows === undefined) return null;
	const unpublished = bots.filter((bot) => !published.has(bot.row.row));
	return (
		<>
			{rows.map((row, index) => (
				<AdoptProfile
					bot={bots.find((bot) => bot.row.row === row.parent)}
					key={row.row}
					order={order + index}
					row={row}
				/>
			))}
			{unpublished.map((bot) => (
				<PublishProfile bot={bot} key={bot.row.row} />
			))}
		</>
	);
}

/** Adopts a shared bot profile into this person's sidebar and keeps its avatar, color and description synced. */
function AdoptProfile({
	row,
	bot,
	order,
}: {
	readonly row: SelectionRow<ThingId>;
	readonly bot: Bot | undefined;
	readonly order: number;
}) {
	const session = row.parent as WorkspaceId;
	const hold = useThing(ProfileKind, session, row.row as never, READ);
	const marks = useHeld(MyMarks, {}, NO_READ);
	const setLook = useSetLook();
	const setAbout = useSetAbout();
	const { overlap } = useAction();
	const plain = marks.kind === "ready" ? marks.held.plain : undefined;
	const profile = hold.kind === "ready" ? (hold.held.data.profile ?? undefined) : undefined;
	const adopted = row.marks[ProfileAdopted.name] === true;
	const syncedKey = useRef("");

	useEffect(() => {
		if (profile === undefined || plain === undefined || setLook === undefined || setAbout === undefined) return;
		// Already adopted previously, then explicitly removed from bots by this person: respect their choice.
		if (adopted && bot === undefined) return;
		const storedAbout = bot?.row.marks[BotAbout.name];
		const currentAbout = typeof storedAbout === "string" ? storedAbout : "";
		const needsAdopt = !adopted && bot === undefined;
		const needsLook = bot !== undefined && (bot.look.shape !== profile.shape || bot.look.color !== profile.color);
		const needsAbout = bot !== undefined && currentAbout !== profile.about;
		const needsMark = !adopted;
		if (!needsAdopt && !needsLook && !needsAbout && !needsMark) return;
		const key = `${needsAdopt}:${profile.shape}:${profile.color}:${profile.about}:${adopted}`;
		if (syncedKey.current === key) return;
		syncedKey.current = key;
		void overlap(async (ctx) => {
			if (needsAdopt) {
				await setLook(session, { ...PLAIN, shape: profile.shape, color: profile.color, order }, ctx);
				if (profile.about !== "") await setAbout(session, profile.about, ctx);
			} else {
				if (needsLook) await setLook(session, { ...bot.look, shape: profile.shape, color: profile.color }, ctx);
				if (needsAbout) await setAbout(session, profile.about, ctx);
			}
			if (needsMark)
				await plain.set({ workspace: session, row: row.row, mark: ProfileAdopted.name, value: true }, ctx);
		});
	}, [profile, plain, setLook, setAbout, adopted, bot, session, order, row.row, overlap]);

	return null;
}

/** Publishes a `ProfileKind` for an existing bot that doesn't have one yet, when this person is its Admin. */
function PublishProfile({ bot }: { readonly bot: Bot }) {
	const session = bot.row.row;
	const place = useWorkspace(session, NO_READ);
	const makeIn = useMakeIn();
	const { overlap } = useAction();
	const isAdmin = place.kind === "ready" && place.held.can.share !== undefined;
	const started = useRef(false);

	useEffect(() => {
		if (!isAdmin || started.current) return;
		started.current = true;
		const storedAbout = bot.row.marks[BotAbout.name];
		const about = typeof storedAbout === "string" ? storedAbout : "";
		void overlap((ctx) =>
			makeIn(
				session,
				ProfileKind,
				{ name: "Bot profile", input: { shape: bot.look.shape, color: bot.look.color, about } },
				ctx,
			),
		);
	}, [isAdmin, session, bot.look.shape, bot.look.color, bot.row.marks, makeIn, overlap]);

	return null;
}
