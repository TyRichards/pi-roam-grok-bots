// Routines on the server: what each is, and the one timer that sends their prompts. A prompt goes into the main
// conversation of the bot its routine lives in, under an id of the routine and its time, so a send repeated after a
// restart is taken once: the next time is written only after the send.
import {
	bool,
	Caller,
	type Context,
	type Ctx,
	callerKeyOf,
	contribute,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	forbidden,
	idOf,
	invalid,
	json,
	method,
	NO_TIME,
	obj,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	queries,
	query,
	reportError,
	SelectionList,
	type SessionId,
	type Static,
	sessionOf,
	str,
	type ThingId,
	until,
	untilAborted,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
	callerOf,
	ServerRuntime,
	SessionAccess,
	serveSelections,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Plan, RoutineId, RoutineKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { knownZone, nextTime } from "./plan.ts";
import { botsPlugin } from "./plugin.ts";

/** The longest the timer waits: a laptop's sleep stops a timer, not the clock. */
const LOOK_MS = 30_000;
/** A time missed while Pi was off still runs, once, when it is at most this late. */
const LATE_MS = 6 * 60 * 60_000;
/** How long a chat may take to take a prompt: its worker may have to start. */
const SEND_MS = 90_000;
/** What a routine shows while its row isn't there (it is being removed). */
const GONE: Plan = { kind: "hourly", minute: 0, timeZone: "UTC" };

const Stored = obj({
	routine: RoutineId,
	plan: Plan,
	prompt: str(),
	enabled: bool(),
	nextAt: EpochMs,
	lastAt: EpochMs,
	error: str(),
	/** Whoever set it last: it runs only while they may write in the chat. */
	by: Caller,
});
type Stored = Static<typeof Stored>;

const Rows = botsPlugin.table("routines", {
	version: 1,
	columns: {
		routine: RoutineId,
		plan: json(Plan, { version: 1 }),
		prompt: str(),
		enabled: bool(),
		nextAt: EpochMs,
		lastAt: EpochMs,
		error: str(),
		by: json(Caller, { version: 1 }),
	},
	key: ["routine"],
	indexes: { due: ["enabled", "nextAt"] },
});

const COLUMNS = ["routine", "plan", "prompt", "enabled", "nextAt", "lastAt", "error", "by"] as const;

const Store = botsPlugin.local("routine-store", {
	version: 1,
	params: {},
	members: {
		rows: queries(Stored, {
			one: obj({ routine: RoutineId }),
			/** Those that are on, the next one first. */
			next: obj({}),
		}),
		create: method(obj({ routine: RoutineId, plan: Plan, prompt: str(), by: Caller })),
		change: method(obj({ routine: RoutineId, plan: Plan, prompt: str(), by: Caller })),
		switchOn: method(obj({ routine: RoutineId, on: bool(), by: Caller })),
		/** It ran for its time `dueAt` (0: by hand), `at` or never (0): its next time is written, unless it was changed. */
		ran: method(obj({ routine: RoutineId, dueAt: EpochMs, at: EpochMs, error: str() })),
		/** Safe to repeat. */
		clear: method(obj({ routine: RoutineId })),
	},
});

function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Rows);
		return {
			rows: self.queries(
				rows,
				{
					map: (row) => row,
					reads: COLUMNS,
				},
				{
					one: ({ routine }: { routine: RoutineId }) => query(Rows).where((row) => eq(row.routine, routine)),
					next: (_all: Record<never, never>) =>
						query(Rows)
							.where((row) => eq(row.enabled, true))
							.orderBy((row) => row.nextAt, "asc"),
				},
			),
			create: ({ routine, plan, prompt, by }, ctx) =>
				self.tx(async (tx) => {
					const nextAt = nextTime(plan, epochNow());
					tx.put(rows, { routine, plan, prompt, by, enabled: true, nextAt, lastAt: NO_TIME, error: "" });
					return null;
				}, ctx),
			change: ({ routine, plan, prompt, by }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { routine });
					if (row === undefined) return null;
					const nextAt = row.enabled ? nextTime(plan, epochNow()) : NO_TIME;
					tx.update(rows, { routine }, { plan, prompt, by, nextAt });
					return null;
				}, ctx),
			switchOn: ({ routine, on, by }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { routine });
					if (row === undefined) return null;
					tx.update(rows, { routine }, { enabled: on, nextAt: on ? nextTime(row.plan, epochNow()) : NO_TIME, by });
					return null;
				}, ctx),
			ran: ({ routine, dueAt, at, error }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { routine });
					if (row === undefined) return null;
					const moves = row.enabled && row.nextAt === dueAt;
					tx.update(
						rows,
						{ routine },
						{
							lastAt: at === NO_TIME ? row.lastAt : at,
							error,
							nextAt: moves ? nextTime(row.plan, epochNow()) : row.nextAt,
						},
					);
					return null;
				}, ctx),
			clear: ({ routine }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { routine });
					return null;
				}, ctx),
		};
	});
}

/** Refuses a plan that never runs. */
function checkPlan(plan: Plan): void {
	if (!knownZone(plan.timeZone))
		throw invalid("args", "bots: unknown time zone", { message: messages.message("routineBadZone") });
	if (plan.kind === "days" && plan.days.length === 0)
		throw invalid("args", "bots: a routine needs a day", { message: messages.message("routineNoDay") });
}

/** Refuses unless `by` may write in `session` now. */
async function checkSend(session: SessionId, by: Caller, root: Ctx<PiRoamPrincipal>, bounded: Context): Promise<void> {
	if (by.kind === "server") return;
	const access = await root.get(SessionAccess, { session, callerKey: callerKeyOf(by) });
	try {
		const answer = await until(access.answer, (now) => now !== undefined, bounded);
		if (answer?.ticks.includes("send") === true) return;
	} finally {
		access.release();
	}
	throw forbidden("bots: whoever set this routine may no longer write in the chat");
}

/** Puts `row`'s prompt in front of the bot in `session`; `requestId` is taken once. */
async function send(
	row: Pick<Stored, "prompt" | "by">,
	{ session, name, requestId }: { readonly session: SessionId; readonly name: string; readonly requestId: string },
	root: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const bounded = withAbortSignal(AbortSignal.timeout(SEND_MS), root);
	await checkSend(session, row.by, root, bounded);
	const control = await root.get(SessionControl, { session });
	try {
		await control.send(
			{
				text: row.prompt,
				author: { kind: "plugin", plugin: botsPlugin.name, name: `Routine: ${name}` },
				requestId,
				whenBusy: "followUp",
			},
			bounded,
		);
	} finally {
		control.release();
	}
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Every live routine, its row naming the session it lives in; one in an archived session is in no live list. */
const LiveRoutines = botsPlugin.selection("routines", { kinds: [RoutineKind], depth: "everything", sort: [] });

type Home = { readonly name: string; readonly session: SessionId };

async function homeOf(routine: RoutineId, root: Ctx<PiRoamPrincipal>): Promise<Home | undefined> {
	const live = await root.get(SelectionList, {
		screen: botsPlugin.id("routine-homes"),
		selection: LiveRoutines.name,
		workspace: PI_WORKSPACE,
	});
	const list = await live.list.watch(root);
	list.start(async () => {});
	try {
		for (;;) {
			const { rows, moreAfter } = list.value;
			const row = rows.find(
				(each) => idOf(RoutineKind, { thing: each.row as ThingId, kind: each.kind }) === routine,
			);
			if (row !== undefined) return { name: row.name, session: sessionOf(row.parent) };
			if (!moreAfter) return undefined;
			await live.more(root);
		}
	} finally {
		await list.stop();
		live.release();
	}
}

/** The timer: waits for the next time of all routines that are on, and sends what is due, each on its own. */
function serveTimer(host: FacetHost<PiRoamPrincipal>): void {
	serveSelections(host, [LiveRoutines]);
	contribute(host, botsPlugin.id("routine-timer"), (self) => {
		const store = self.get(Store, {});
		const runtime = self.registry(ServerRuntime);
		const next = self.liveQuery(store.rows.next, {}, { first: 200 });
		self.onLive(async (ctx) => {
			let timer: ReturnType<typeof setTimeout> | undefined;
			/** The times being sent, and those done whose row the live list may still show as due. */
			const taken = new Map<RoutineId, number>();
			const run = async (row: Stored, context: Context) => {
				const { routine, nextAt: dueAt } = row;
				try {
					await runtime.value.host.root(async (root) => {
						const home = Date.now() - dueAt > LATE_MS ? undefined : await homeOf(routine, root);
						if (home === undefined) return store.ran({ routine, dueAt, at: NO_TIME, error: row.error }, root);
						let error = "";
						try {
							await send(row, { ...home, requestId: `${routine}:${dueAt}` }, root);
						} catch (thrown) {
							// Pi or this code is stopping: still due, it goes on with the next start.
							if (context.abortSignal?.aborted === true) throw thrown;
							error = wordsOf(thrown);
							reportError(`bots: the routine "${home.name}" could not run`, thrown, root);
						}
						return store.ran({ routine, dueAt, at: epochNow(), error }, root);
					}, context);
				} catch (error) {
					if (context.abortSignal?.aborted === true) return;
					reportError("bots: a routine could not be settled", error, context);
					// Tried again at the next look.
					taken.delete(routine);
				}
			};
			const look = () => {
				clearTimeout(timer);
				if (ctx.abortSignal?.aborted === true) return;
				let wait = LOOK_MS;
				for (const row of next.value.rows) {
					// 0: a plan without a next time.
					if (row.nextAt === NO_TIME || taken.get(row.routine) === row.nextAt) continue;
					const left = row.nextAt - Date.now();
					if (left > 0) {
						wait = Math.min(wait, left);
						break;
					}
					taken.set(row.routine, row.nextAt);
					void run(row, ctx);
				}
				timer = setTimeout(look, wait);
			};
			const watch = await next.watch(ctx);
			try {
				watch.start(async () => look());
				look();
				await untilAborted(ctx);
			} finally {
				clearTimeout(timer);
				await watch.stop();
			}
		});
	});
}

export function serveRoutines(host: FacetHost<PiRoamPrincipal>): void {
	serveStore(host);
	serveTimer(host);
	thingServer(host, RoutineKind, {
		implement: ({ thing, workspace, caller, self }) => {
			const store = self.get(Store, {});
			const things = self.get(Things, {});
			const runtime = self.registry(ServerRuntime);
			const rows = self.liveQuery(store.rows.one, { routine: thing }, { first: 1 });
			return {
				plan: () => self.derive([rows], ([{ rows }]) => rows[0]?.plan ?? GONE),
				prompt: () => self.derive([rows], ([{ rows }]) => rows[0]?.prompt ?? ""),
				enabled: () => self.derive([rows], ([{ rows }]) => rows[0]?.enabled ?? false),
				status: () =>
					self.derive([rows], ([{ rows }]) => ({
						nextAt: rows[0]?.nextAt ?? NO_TIME,
						lastAt: rows[0]?.lastAt ?? NO_TIME,
						error: rows[0]?.error ?? "",
					})),
				change: async ({ plan, prompt }, ctx) => {
					checkPlan(plan);
					await store.change({ routine: thing, plan, prompt, by: caller }, ctx);
					return null;
				},
				switchOn: async ({ on }, ctx) => {
					await store.switchOn({ routine: thing, on, by: caller }, ctx);
					return null;
				},
				runNow: async (ctx) => {
					const [row] = (await store.rows.one.page({ routine: thing }, 1, ctx)).items;
					if (row === undefined) return null;
					const name = (await things.nameOf({ thing }, ctx)) ?? "";
					const to = { session: sessionOf(workspace), name, requestId: `${thing}:${uuidv7()}` };
					await runtime.value.host.root((root) => send({ prompt: row.prompt, by: caller }, to, root), ctx);
					await store.ran({ routine: thing, dueAt: NO_TIME, at: epochNow(), error: "" }, ctx);
					return null;
				},
			};
		},
		making: async ({ thing, workspace, input, by }, ctx) => {
			checkPlan(input.plan);
			await checkSession(workspace, ctx);
			await (await ctx.get(Store, {})).create({ routine: thing, ...input, by: callerOf(by) }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).clear({ routine: thing }, ctx);
		},
	});
}

/** Refuses a routine anywhere but in a session. */
async function checkSession(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const held = await ctx.get(Workspace, { workspace });
	try {
		if (held.info.value.kind === SessionWorkspace.name) return;
	} finally {
		held.release();
	}
	throw invalid("args", "bots: a routine lives in a session", { message: messages.message("routineNeedsBot") });
}
