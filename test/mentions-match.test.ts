// Unit tests for bot and cross-project session mention matching.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { PLAIN } from "../contract.ts";
import type { Bot } from "../marks.ts";
import { matchingBots, matchingOtherSessions, type SessionCandidate } from "../mentions-match.ts";

const id = (name: string) => name as SessionId;
const ws = (name: string) => name as WorkspaceId;
const at = (ms: number) => ms as EpochMs;

function bot(session: string, name: string, look: Partial<Bot["look"]> = {}): Bot {
	return {
		row: {
			workspace: ws("pi"),
			row: ws(session),
			kind: "pi.sessions.session" as Bot["row"]["kind"],
			name,
			marks: {},
			touchedAt: at(100),
		} as unknown as Bot["row"],
		look: { ...PLAIN, ...look },
	};
}

describe("matchingBots", () => {
	const bots = [
		bot("b-chief", "Chief", { pinned: true, order: 0, color: "white", shape: "quad" }),
		bot("b-dev", "Dev", { section: "Workers", order: 1, color: "violet" }),
		bot("b-money", "Money", { section: "Managers", order: 2, color: "brown" }),
	];

	it("lists bots in pinned-then-order on bare @ and excludes the current session", () => {
		const items = matchingBots(bots, "", id("b-chief"), "Pinned");
		assert.deepEqual(
			items.map((item) => [item.label, item.hint, item.subject.session]),
			[
				["Dev", "Workers", "b-dev"],
				["Money", "Managers", "b-money"],
			],
		);
	});

	it("shows Pinned as the hint for pinned bots and matches by prefix or substring", () => {
		const items = matchingBots(bots, "Chi", id("b-dev"), "Pinned");
		assert.deepEqual(
			items.map((item) => [item.label, item.hint]),
			[["Chief", "Pinned"]],
		);
	});

	it("ignores non-matching queries", () => {
		assert.deepEqual(matchingBots(bots, "zzz", id("b-dev"), "Pinned"), []);
	});
});

describe("matchingOtherSessions", () => {
	const globalId = ws("pi");
	const workProject = ws("proj-work");
	const homeProject = ws("proj-home");

	const candidates: SessionCandidate[] = [
		{
			session: id("b-chief"),
			name: "Chief",
			touchedAt: at(500),
			parent: globalId,
			parentName: "Global",
			inProject: false,
		},
		{
			session: id("s-global"),
			name: "Quick Note",
			touchedAt: at(400),
			parent: globalId,
			parentName: "Global",
			inProject: false,
		},
		{
			session: id("s-mig"),
			name: "Site Migration",
			touchedAt: at(300),
			parent: workProject,
			parentName: "Work",
			inProject: true,
		},
		{
			session: id("s-home"),
			name: "Budget Plan",
			touchedAt: at(200),
			parent: homeProject,
			parentName: "Home",
			inProject: true,
		},
	];

	const botIds = new Set<WorkspaceId>([ws("b-chief")]);

	it("from a bot in Global, finds project sessions by multi-word name and excludes bots and Global siblings", () => {
		const items = matchingOtherSessions(candidates, "Site Migration", {
			own: id("b-chief"),
			excludeIds: botIds,
			excludeParent: globalId,
			globalHint: "Global",
		});
		assert.deepEqual(
			items.map((item) => [item.label, item.hint, item.subject.session]),
			[["Site Migration", "Work", "s-mig"]],
		);

		const all = matchingOtherSessions(candidates, "", {
			own: id("b-chief"),
			excludeIds: botIds,
			excludeParent: globalId,
			globalHint: "Global",
		});
		assert.deepEqual(
			all.map((item) => item.label),
			["Site Migration", "Budget Plan"],
		);
	});

	it("from a project session, finds Global non-bot chats and other projects' sessions without duplicating siblings", () => {
		const all = matchingOtherSessions(candidates, "", {
			own: id("s-mig"),
			excludeIds: botIds,
			excludeParent: workProject,
			globalHint: "Global",
		});
		assert.deepEqual(
			all.map((item) => [item.label, item.hint]),
			[
				["Quick Note", "Global"],
				["Budget Plan", "Home"],
			],
		);
	});
});
