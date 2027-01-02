// Worker-side expansion for bot and cross-project session mentions (`trr.bots.bot`, `trr.bots.session`).
// Runs as the session's agents (never as the sender): readable only while the agents have a role in the mentioned
// session (`Locate` returns its path as a session); otherwise `unavailable` with its session id and reason.

import {
	agentTool,
	type Ctx,
	type FacetSelf,
	isChordError,
	Locate,
	NOT_ASKED,
	type PathRow,
	type PiRoamPrincipal,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Availability,
	type Expanded,
	type MentionTypeWorker,
	mentionExpander,
} from "@earendil-works/pi-roam/v1/worker/mentions";
import { BotMention, type MentionSessionSubject, ProjectSessionMention } from "./contract.ts";

const READABLE: Availability = { kind: "readable" };
const UNAVAILABLE: Availability = { kind: "unavailable" };

/** Registers bot and cross-project session expanders on every session's worker. */
export function mentionsWorker(self: FacetSelf): void {
	mentionExpander(self, BotMention, sessionExpander("Bot", "bot"));
	mentionExpander(self, ProjectSessionMention, sessionExpander("Session", "session"));
}

function sessionExpander(title: "Bot" | "Session", noun: "bot" | "session"): MentionTypeWorker<MentionSessionSubject> {
	const noRole: Expanded = {
		kind: "unavailable",
		reason: `this session's agents have no role in that ${noun}; a person can give them one`,
	};
	return {
		ids: ({ session }) => [["session", session]],
		available: async ({ session }, _at, ctx) => ((await pathTo(session, ctx)) === undefined ? UNAVAILABLE : READABLE),
		expand: async ({ session }, _at, _budget, ctx) => {
			const path = await pathTo(session, ctx);
			if (path === undefined) return noRole;
			const own = path.at(-1)!;
			const above = path.slice(0, -1).map((row) => row.name);
			const text = [
				`${title} "${own.name}" (${session}), in ${above.join(" › ")}.`,
				`Its things: ${agentTool(Workspace.name, "things")}({ workspace: "${session}" }).`,
				`Its settings: ${agentTool(SessionWorkspace.name, "config")}({ session: "${session}" }).`,
			].join("\n");
			return {
				kind: "expanded",
				attributes: [
					["name", own.name],
					["path", path.map((row) => row.name).join(" › ")],
				],
				content: [{ type: "text", text }],
			};
		},
	};
}

/**
 * Session `session`'s path from Pi as the agents see it; `undefined` where they have no role, it is gone, or the id
 * names no session (a subject is wire input).
 */
async function pathTo(session: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<readonly PathRow[] | undefined> {
	try {
		const { located } = await ctx.get(Locate, { ...NOT_ASKED, workspace: session });
		if (located.value.kind !== "ready") return undefined;
		const { path } = located.value;
		return path.at(-1)?.kind === SessionWorkspace.name ? path : undefined;
	} catch (error) {
		if (isChordError(error, "forbidden")) return undefined;
		throw error;
	}
}
