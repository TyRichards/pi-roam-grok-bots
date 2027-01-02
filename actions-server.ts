// A bot's sidebar quick-action buttons on the server: stored per session, and clicking a button sends its prompt into
// the session as the clicking person.
import {
	arr,
	type Context,
	type Ctx,
	callerKeyOf,
	eq,
	type FacetHost,
	forbidden,
	invalid,
	json,
	method,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	type SessionId,
	sessionOf,
	str,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerOf, ServerRuntime, SessionAccess, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ACTIONS_MAX, ActionInput, ActionsId, ActionsKind, QuickAction } from "./contract.ts";
import { messages } from "./messages.ts";
import { botsPlugin } from "./plugin.ts";

const SEND_MS = 90_000;
const ActionList = arr(QuickAction);

const Rows = botsPlugin.table("actions", {
	version: 1,
	columns: {
		list: ActionsId,
		title: str(),
		actions: json(ActionList, { version: 1 }),
	},
	key: ["list"],
});

const Store = botsPlugin.local("actions-store", {
	version: 1,
	params: {},
	members: {
		rows: queries(obj({ title: str(), actions: ActionList }), { one: obj({ list: ActionsId }) }),
		create: method(obj({ list: ActionsId, title: opt(str()), actions: opt(arr(ActionInput)) })),
		set: method(obj({ list: ActionsId, title: opt(str()), actions: arr(ActionInput) }), ActionList),
		clear: method(obj({ list: ActionsId })),
	},
});

const materialize = (items: readonly ActionInput[]): QuickAction[] =>
	items.map((item) => ({ id: uuidv7(), label: item.label.trim(), prompt: item.prompt.trim() }));

function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Rows);
		return {
			rows: self.queries(
				rows,
				{ map: ({ title, actions }) => ({ title, actions }), reads: ["title", "actions"] },
				{ one: ({ list }: { list: ActionsId }) => query(Rows).where((row) => eq(row.list, list)) },
			),
			create: ({ list, title, actions }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(rows, { list })) === undefined) {
						const items = actions ?? [];
						if (items.length > ACTIONS_MAX) throw invalid("args", `bots: at most ${ACTIONS_MAX} quick actions`);
						tx.put(rows, { list, title: title?.trim() ?? "", actions: materialize(items) });
					}
					return null;
				}, ctx),
			set: ({ list, title, actions }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { list });
					if (row === undefined) throw invalid("args", "bots: no such quick actions list");
					if (actions.length > ACTIONS_MAX) throw invalid("args", `bots: at most ${ACTIONS_MAX} quick actions`);
					const next = materialize(actions);
					tx.update(rows, { list }, { title: title === undefined ? row.title : title.trim(), actions: next });
					return next;
				}, ctx),
			clear: ({ list }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { list });
					return null;
				}, ctx),
		};
	});
}

async function checkSession(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const held = await ctx.get(Workspace, { workspace });
	try {
		if (held.info.value.kind === SessionWorkspace.name) return;
	} finally {
		held.release();
	}
	throw invalid("args", "bots: quick actions live in a session", { message: messages.message("actionsNeedsBot") });
}

async function checkSend(
	session: SessionId,
	principal: Extract<PiRoamPrincipal, { readonly kind: "person" }>,
	root: Ctx<PiRoamPrincipal>,
	bounded: Context,
): Promise<void> {
	const access = await root.get(SessionAccess, { session, callerKey: callerKeyOf(callerOf(principal)) });
	try {
		const answer = await until(access.answer, (now) => now !== undefined, bounded);
		if (answer?.ticks.includes("send") === true) return;
	} finally {
		access.release();
	}
	throw forbidden("bots: you may not send messages in this chat", { message: messages.message("actionsMayNotSend") });
}

export function serveActions(host: FacetHost<PiRoamPrincipal>): void {
	serveStore(host);
	thingServer(host, ActionsKind, {
		implement: ({ thing, workspace, self }) => {
			const store = self.get(Store, {});
			const runtime = self.registry(ServerRuntime);
			const rows = self.liveQuery(store.rows.one, { list: thing }, { first: 1 });
			return {
				title: () => self.derive([rows], ([{ rows: found }]) => found[0]?.title ?? ""),
				actions: () => self.derive([rows], ([{ rows: found }]) => found[0]?.actions ?? []),
				set: (change, ctx) => store.set({ list: thing, ...change }, ctx),
				trigger: async ({ id }, ctx) => {
					const principal = ctx.principal;
					if (principal?.kind !== "person")
						throw forbidden("bots: only a person can run a quick action", {
							message: messages.message("actionsPersonOnly"),
						});
					const [row] = (await store.rows.one.page({ list: thing }, 1, ctx)).items;
					const action = row?.actions.find((each) => each.id === id);
					if (action === undefined)
						throw invalid("args", "bots: no such quick action", { message: messages.message("actionGone") });
					const session = sessionOf(workspace);
					await runtime.value.host.root(async (root) => {
						const bounded = withAbortSignal(AbortSignal.timeout(SEND_MS), root);
						await checkSend(session, principal, root, bounded);
						const control = await root.get(SessionControl, { session });
						try {
							await control.send(
								{
									text: action.prompt,
									author: { kind: "person", person: principal.person, name: principal.name },
									requestId: `${thing}:${id}:${uuidv7()}`,
									whenBusy: "followUp",
								},
								bounded,
							);
						} finally {
							control.release();
						}
					}, ctx);
					return null;
				},
			};
		},
		making: async ({ thing, workspace, input }, ctx) => {
			await checkSession(workspace, ctx);
			await (await ctx.get(Store, {})).create({ list: thing, ...input }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).clear({ list: thing }, ctx);
		},
	});
}
