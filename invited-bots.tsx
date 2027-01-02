// Fallback bot discovery for invited users who only have roles on individual bot sessions (and no role on Global).
// `SelectionList` (`useSelection`) is only admitted when the caller is present in Global, so invited users fall back
// to `RolePlaces` + each session's shared `ProfileKind`.
import { idOf, NO_TIME, type RolePlaceRow, RolePlaces, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BotAbout, PLAIN, ProfileKind } from "./contract.ts";
import type { Bot, BotRow } from "./marks.ts";

const LIST = ["list"] as const;
const ONLY_PROFILE = { kind: ProfileKind };
const READ_PROFILE = ["profile"] as const;

/**
 * Watches `RolePlaces` under `root` when `active` is true and reports every session that has a `ProfileKind` as a
 * full `Bot` (using the creator's shared avatar shape, color and description).
 */
export function useInvitedBots(
	root: WorkspaceId,
	active: boolean,
): {
	readonly bots: readonly Bot[];
	readonly probes: React.ReactNode;
} {
	const params = useMemo(
		() =>
			active
				? { under: root, kind: SessionWorkspace.name, containers: false, makes: "", activity: true }
				: undefined,
		[active, root],
	);
	const places = useHeld(RolePlaces, params, LIST);
	const rows = active && places.kind === "ready" ? places.held.data.list.rows : undefined;
	const [found, setFound] = useState<ReadonlyMap<WorkspaceId, Bot>>(() => new Map());

	const report = useCallback((session: WorkspaceId, bot: Bot | undefined) => {
		setFound((prev) => {
			const existing = prev.get(session);
			if (
				existing === bot ||
				(existing !== undefined &&
					bot !== undefined &&
					existing.row.name === bot.row.name &&
					existing.look.shape === bot.look.shape &&
					existing.look.color === bot.look.color &&
					existing.row.marks[BotAbout.name] === bot.row.marks[BotAbout.name] &&
					existing.row.touchedAt === bot.row.touchedAt)
			)
				return prev;
			const next = new Map(prev);
			if (bot === undefined) next.delete(session);
			else next.set(session, bot);
			return next;
		});
	}, []);

	useEffect(() => {
		if (!active) {
			setFound((prev) => (prev.size === 0 ? prev : new Map()));
			return;
		}
		if (rows === undefined) return;
		const live = new Set(rows.map((r) => r.workspace));
		setFound((prev) => {
			let changed = false;
			for (const key of prev.keys()) {
				if (!live.has(key)) {
					changed = true;
					break;
				}
			}
			if (!changed) return prev;
			const next = new Map<WorkspaceId, Bot>();
			for (const [k, v] of prev) if (live.has(k)) next.set(k, v);
			return next;
		});
	}, [active, rows]);

	const bots = useMemo(
		() => [...found.values()].sort((a, b) => a.look.order - b.look.order || a.row.name.localeCompare(b.row.name)),
		[found],
	);

	const probes =
		!active || rows === undefined
			? null
			: rows.map((row, index) => (
					<SessionProfileProbe index={index} key={row.workspace} report={report} row={row} />
				));

	return { bots, probes };
}

function SessionProfileProbe({
	row,
	index,
	report,
}: {
	readonly row: RolePlaceRow;
	readonly index: number;
	readonly report: (session: WorkspaceId, bot: Bot | undefined) => void;
}) {
	const session = row.workspace;
	const things = useThings(session, ONLY_PROFILE);
	const ownRow = things.kind === "ready" ? things.rows.find((item) => item.from === null) : undefined;
	const profileId = ownRow === undefined ? undefined : idOf(ProfileKind, ownRow);
	const hold = useThing(ProfileKind, session, profileId, READ_PROFILE);
	const profile = hold.kind === "ready" ? (hold.held.data.profile ?? undefined) : undefined;

	useEffect(() => {
		if (things.kind === "loading" || (profileId !== undefined && hold.kind === "loading")) return;
		if (profile === undefined) {
			report(session, undefined);
			return;
		}
		const parent = row.path.at(-2)?.workspace ?? session;
		const botRow = {
			row: session,
			kind: SessionWorkspace.name,
			name: row.name,
			parent,
			touchedAt: row.activity?.touchedAt ?? NO_TIME,
			attention: row.activity?.attention ?? "none",
			summary: "",
			marks: { [BotAbout.name]: profile.about },
		} as unknown as BotRow;
		report(session, {
			row: botRow,
			look: { ...PLAIN, shape: profile.shape, color: profile.color, order: index },
		});
	}, [things.kind, profileId, hold.kind, profile, session, row, index, report]);

	return null;
}
