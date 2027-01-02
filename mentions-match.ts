// Pure matching logic for bot and cross-project session mentions, kept free of JSX so Node unit tests import it.

import type { EpochMs, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type PreparedLabel, prepareLabel, rankLabel, rankPreparedLabel } from "@earendil-works/pi-roam/v1/mentions";
import type { SourceItem } from "@earendil-works/pi-roam/v1/web/mentions";
import type { ComponentType } from "react";
import type { Color, MentionSessionSubject, Shape } from "./contract.ts";
import type { Bot } from "./marks.ts";

/** The lowest score a typed query lists: a substring (`rankLabel`'s 50), a word or a prefix. */
const MATCH_MIN = 50;

/** How many items a source reports at most (matches Pi Roam's mentions bound). */
const ITEMS_MAX = 20;

/**
 * The bots matching `query`, excluding `own` (the composer's own session). Bare `@` lists them in sidebar order
 * (pinned first, then by `order`); a typed query keeps matches of `rankLabel` 50 or more, best first.
 */
export function matchingBots(
	bots: readonly Bot[],
	query: string,
	own: SessionId | undefined,
	pinnedLabel: string,
	iconOf?: (shape: Shape, color: Color) => ComponentType,
): readonly SourceItem<MentionSessionSubject>[] {
	const bare = query.trim() === "";
	const found: { readonly bot: Bot; readonly score: number; readonly rank: number }[] = [];
	for (const [rank, bot] of bots.entries()) {
		const session = bot.row.row as SessionId;
		if (session === own || bot.row.name === "") continue;
		const score = rankLabel(query, bot.row.name);
		if (bare || score >= MATCH_MIN) found.push({ bot, score, rank });
	}
	found.sort((a, b) => {
		if (b.score !== a.score) return b.score - a.score;
		if (a.bot.look.pinned !== b.bot.look.pinned) return a.bot.look.pinned ? -1 : 1;
		return a.rank - b.rank;
	});
	return found.slice(0, ITEMS_MAX).map(({ bot, score }, at) => {
		const session = bot.row.row as SessionId;
		const icon = iconOf?.(bot.look.shape, bot.look.color);
		return {
			key: session,
			subject: { session },
			label: bot.row.name,
			hint: bot.look.pinned ? pinnedLabel : bot.look.section,
			...(icon === undefined ? {} : { icon }),
			score: score - at / 1_000,
		};
	});
}

export type SessionCandidate = {
	readonly session: SessionId;
	readonly name: string;
	readonly touchedAt: EpochMs;
	readonly parent: WorkspaceId | undefined;
	readonly parentName: string | undefined;
	readonly inProject: boolean;
	readonly label?: PreparedLabel;
};

/**
 * Non-bot sessions outside the composer's own sibling workspace (so project sessions are reachable from bots and
 * other projects, and Global chats are reachable from projects, without duplicating `pi.sessions.session`).
 */
export function matchingOtherSessions(
	rows: readonly SessionCandidate[],
	query: string,
	options: {
		readonly own: SessionId | undefined;
		readonly excludeIds: ReadonlySet<WorkspaceId>;
		readonly excludeParent: WorkspaceId | undefined;
		readonly globalHint: string;
		readonly icon?: ComponentType;
	},
): readonly SourceItem<MentionSessionSubject>[] {
	const trimmed = query.trim();
	const wanted = prepareLabel(trimmed);
	const bare = trimmed === "";
	const found: { readonly row: SessionCandidate; readonly score: number }[] = [];
	for (const row of rows) {
		if (row.session === options.own) continue;
		if (options.excludeIds.has(row.session)) continue;
		if (options.excludeParent !== undefined && row.parent === options.excludeParent) continue;
		const score = row.label === undefined ? rankLabel(query, row.name) : rankPreparedLabel(wanted, row.label);
		if (bare || score >= MATCH_MIN) found.push({ row, score });
	}
	found.sort((a, b) => b.score - a.score || b.row.touchedAt - a.row.touchedAt);
	return found.slice(0, ITEMS_MAX).map(({ row, score }, at) => {
		const hint = row.inProject ? row.parentName : options.globalHint;
		return {
			key: row.session,
			subject: { session: row.session },
			label: row.name,
			...(options.icon === undefined ? {} : { icon: options.icon }),
			...(hint === undefined ? {} : { hint }),
			score: score - at / 1_000,
		};
	});
}
