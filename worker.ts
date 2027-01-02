// The agent's tools for its own bot's tasks (`trr__bots__tasks__…`): only the list in its own chat, never another's, and
// no tool to delete or reorder, which are the person's.
import {
	agentTool,
	arr,
	bool,
	type Ctx,
	defineFacet,
	described,
	idOf,
	int,
	invalid,
	nul,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	str,
	type ThingId,
	ThingsList,
	union,
	Workspace,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	makeAsAgents,
	type SessionObjects,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	ACTIONS_MAX,
	ActionInput,
	type ActionsId,
	ActionsKind,
	type CardId,
	CardKind,
	COLORS,
	QuickAction,
	SHAPES,
	Task,
	type TaskLink,
	TaskProgress,
	type TasksId,
	TasksKind,
} from "./contract.ts";
import { mentionsWorker } from "./mentions-worker.ts";

type Here = SessionObjects["here"];
type Scope = Ctx<PiRoamPrincipal>;

export default defineFacet((_host, self) => {
	thingTools(self, TasksKind, {
		description:
			"Your tasks: the short list of big tasks the person sees beside this chat. List, add, update and complete them.",
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [list(here), add(here), update(here), complete(here)],
	});
	thingTools(self, CardKind, {
		description:
			"Bots: makes a session one of the person's bots in their sidebar, with its avatar (shape, color), section and pin; " +
			"and gives the person a download button for a file in the chat.",
		tools: ({ here }) => [look(here), download()],
	});
	thingTools(self, ActionsKind, {
		description:
			"Your sidebar quick-action buttons shown above Tasks. List or set buttons that send a prompt into this chat when clicked.",
		tools: ({ here }) => [listActions(here), setActions(here)],
	});
	mentionsWorker(self);
});

/** How to use them, on demand. */
const INSTRUCTIONS = [
	"The list is for the person to see at a glance where the big things stand: a handful of tasks (“Check the shop pages”), never " +
		"one per page, file or step. Many like parts are one task with `progress`.",
	"List first: update a task that is there rather than adding it again.",
	"Keep `progress` current as you work, and complete a task only once it is really done.",
	"Deleting and reordering are the person's.",
].join("\n");

/** The card in session `session`, the first when two were made at once. */
async function cardIn(session: WorkspaceId, ctx: Scope): Promise<CardId | undefined> {
	const things = await ctx.get(ThingsList, { workspace: session, kind: CardKind.name, from: "" });
	const listed = await things.list.watch(ctx);
	await listed.stop();
	return listed.value.rows.flatMap((row) => (row.from === null ? [idOf(CardKind, row) ?? []].flat() : [])).sort()[0];
}

function look(here: Here) {
	return defineTool({
		name: "look",
		description:
			"Makes a session a bot in the person's sidebar, or changes how a bot looks there: give what should change, the " +
			"rest stays as the person has it (a new bot: a gray circle in Managers). `bot` is the session's workspace id " +
			"(yours when left out; another's needs Editor there). To make a new bot, make its session first " +
			`(${agentTool("pi.sessions.session", "make")}), then call this with its id. It shows once the person's sidebar is ` +
			"open. Do only what the person asked for. Answers `{ asked: true }`.",
		parameters: obj({
			bot: opt(described(WorkspaceId, "The bot's session.")),
			shape: opt(oneOf(...SHAPES)),
			color: opt(oneOf(...COLORS)),
			section: opt(
				described(
					str({ min: 1, max: 60, pattern: "\\S" }),
					"The sidebar section, by its exact name; a new name makes one.",
				),
			),
			pinned: opt(bool()),
			about: opt(described(str({ max: 600 }), "The person's note on what the bot is for; it replaces theirs.")),
		}),
		structuredOutputSchema: obj({ asked: bool() }),
		execute: async ({ bot, ...wish }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const session = bot ?? here.info.value.workspace;
					const card =
						(await cardIn(session, ctx)) ??
						(await makeAsAgents(here, bot, CardKind, { name: "Bot look", input: {} }, ctx));
					await (await getThingWith(CardKind, card, "write", ctx)).ask(wish, ctx);
					return { asked: true };
				}, context),
			),
	});
}

/** Its card draws the button (download.tsx): the page reads the file as the person, so nothing is read here. */
function download() {
	return defineTool({
		name: "download",
		description:
			"Puts a big Download button for a file in the chat: a press saves it on the device the person is using, also " +
			"through a browser elsewhere. `path` is the file's full path on the machine you work on; check that it is there " +
			"first. Use it when the person wants a file. Answers `{ offered: true }`.",
		parameters: obj({ path: str({ min: 1, max: 1_000, pattern: "^(/|[A-Za-z]:[\\\\/])" }) }),
		structuredOutputSchema: obj({ offered: bool() }),
		replay: "safe",
		execute: async () => answered({ offered: true }),
	});
}

/** The lists living in the agent's own chat: one, or two when both sides made the first at once. */
async function listsOf(here: Here, ctx: Scope): Promise<TasksId[]> {
	const things = await ctx.get(ThingsList, {
		workspace: here.info.value.workspace,
		kind: TasksKind.name,
		from: "",
	});
	const listed = await things.list.watch(ctx);
	await listed.stop();
	return listed.value.rows.flatMap((row) => (row.from === null ? [idOf(TasksKind, row) ?? []].flat() : [])).sort();
}

async function tasksIn(list: TasksId, ctx: Scope): Promise<readonly Task[]> {
	return (await getThingWith(TasksKind, list, "read", ctx)).tasks.value;
}

const TASK = described(
	str({ min: 1, max: 60 }),
	`Its id, from ${agentTool(TasksKind.name, "list")} or an add's answer.`,
);
const PROGRESS = described(TaskProgress, "How far it is, shown as “5 / 42”: `done` of `of` parts.");
const OPENS = described(
	str({ min: 1, max: 2_000 }),
	"What a press on it opens: a web address (https://…), or the id of a widget, document or other thing " +
		`(\`thing\` from ${agentTool(Workspace.name, "things")} or a make's answer).`,
);
const OPENS_IN = described(WorkspaceId, "Where the thing in `opens` lives, when that isn't your own chat.");

function linkTo(here: Here, opens: string, workspace: WorkspaceId | undefined): TaskLink {
	if (/^https?:\/\/\S+$/.test(opens)) return { kind: "web", url: opens };
	if (/[\s:/]/.test(opens)) throw invalid("args", "`opens` is a http(s) address or a thing's id");
	// Cast: an id as the agent read it; a press on one that isn't there says so.
	return { kind: "thing", workspace: workspace ?? here.info.value.workspace, thing: opens as ThingId };
}

function list(here: Here) {
	return defineTool({
		name: "list",
		description: "Lists your tasks in the order the person sees them. Answers `{ tasks }`.",
		parameters: obj({}),
		structuredOutputSchema: obj({ tasks: arr(Task) }),
		replay: "safe",
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const lists = await Promise.all((await listsOf(here, ctx)).map((each) => tasksIn(each, ctx)));
					return { tasks: lists.flat() };
				}, context),
			),
	});
}

function add(here: Here) {
	return defineTool({
		name: "add",
		description: "Adds a big task at the end of your list. Answers `{ task }`, its `task.task` the id.",
		parameters: obj({
			title: str({ min: 1, max: 200, pattern: "\\S" }),
			progress: opt(PROGRESS),
			opens: opt(OPENS),
			workspace: opt(OPENS_IN),
		}),
		structuredOutputSchema: obj({ task: Task }),
		execute: async ({ title, progress, opens, workspace }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const link = opens === undefined ? undefined : linkTo(here, opens, workspace);
					const [first] = await listsOf(here, ctx);
					const into =
						first ?? (await makeAsAgents(here, undefined, TasksKind, { name: "Tasks", input: {} }, ctx));
					const held = await getThingWith(TasksKind, into, "write", ctx);
					const given = {
						title,
						...(progress === undefined ? {} : { progress }),
						...(link === undefined ? {} : { link }),
					};
					return { task: await held.add(given, ctx) };
				}, context),
			),
	});
}

/** Opens the list holding `task` to write in it. */
async function holding(here: Here, task: string, ctx: Scope) {
	for (const each of await listsOf(here, ctx))
		if ((await tasksIn(each, ctx)).some((one) => one.task === task))
			return getThingWith(TasksKind, each, "write", ctx);
	throw invalid("args", `no task ${task} in your list: ${agentTool(TasksKind.name, "list")} gives their ids`);
}

function update(here: Here) {
	return defineTool({
		name: "update",
		description:
			"Changes a task of yours: what you give changes, the rest stays. `null` takes `progress` or `opens` away; " +
			"`done: false` opens a done one again. Answers `{ task }`.",
		parameters: obj({
			task: TASK,
			title: opt(str({ min: 1, max: 200, pattern: "\\S" })),
			progress: opt(union([PROGRESS, nul()])),
			opens: opt(union([OPENS, nul()])),
			workspace: opt(OPENS_IN),
			done: opt(bool()),
		}),
		structuredOutputSchema: obj({ task: Task }),
		execute: async ({ opens, workspace, ...change }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const link = opens == null ? opens : linkTo(here, opens, workspace);
					const held = await holding(here, change.task, ctx);
					return { task: await held.update({ ...change, ...(link === undefined ? {} : { link }) }, ctx) };
				}, context),
			),
	});
}

function complete(here: Here) {
	return defineTool({
		name: "complete",
		description:
			"Checks a task of yours off; its progress, if it has any, becomes full. Answers `{ task, left }`, `left` how many are open.",
		parameters: obj({ task: TASK }),
		structuredOutputSchema: obj({ task: Task, left: int() }),
		execute: async ({ task: id }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const held = await holding(here, id, ctx);
					const progress = held.tasks.value.find(({ task }) => task === id)?.progress;
					const full = progress == null ? {} : { progress: { done: progress.of, of: progress.of } };
					const task = await held.update({ task: id, done: true, ...full }, ctx);
					const lists = await Promise.all((await listsOf(here, ctx)).map((each) => tasksIn(each, ctx)));
					return { task, left: lists.flat().filter((each) => !each.done && each.task !== id).length };
				}, context),
			),
	});
}

async function actionsIn(here: Here, ctx: Scope): Promise<ActionsId | undefined> {
	const things = await ctx.get(ThingsList, {
		workspace: here.info.value.workspace,
		kind: ActionsKind.name,
		from: "",
	});
	const listed = await things.list.watch(ctx);
	await listed.stop();
	return listed.value.rows
		.flatMap((row) => (row.from === null ? [idOf(ActionsKind, row) ?? []].flat() : []))
		.sort()[0];
}

function listActions(here: Here) {
	return defineTool({
		name: "list",
		description: "Lists your sidebar quick-action buttons. Answers `{ title, actions }`.",
		parameters: obj({}),
		structuredOutputSchema: obj({ title: str(), actions: arr(QuickAction) }),
		replay: "safe",
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const id = await actionsIn(here, ctx);
					if (id === undefined) return { title: "", actions: [] };
					const held = await getThingWith(ActionsKind, id, "read", ctx);
					return { title: held.title.value, actions: [...held.actions.value] };
				}, context),
			),
	});
}

function setActions(here: Here) {
	return defineTool({
		name: "set",
		description:
			"Sets or replaces your sidebar quick-action buttons shown above Tasks. Clicking a button sends its `prompt` into this chat. Pass `actions: []` to hide the section. Answers `{ title, actions }`.",
		parameters: obj({
			title: opt(described(str({ min: 1, max: 60, pattern: "\\S" }), "Section heading shown above the buttons.")),
			actions: described(arr(ActionInput, { max: ACTIONS_MAX }), "Ordered list of buttons (`label` and `prompt`)."),
		}),
		structuredOutputSchema: obj({ title: str(), actions: arr(QuickAction) }),
		execute: async ({ title, actions }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const existing = await actionsIn(here, ctx);
					if (existing === undefined) {
						const made = await makeAsAgents(
							here,
							undefined,
							ActionsKind,
							{ name: title ?? "Quick actions", input: { ...(title === undefined ? {} : { title }), actions } },
							ctx,
						);
						const held = await getThingWith(ActionsKind, made, "read", ctx);
						return { title: held.title.value, actions: [...held.actions.value] };
					}
					const held = await getThingWith(ActionsKind, existing, "write", ctx);
					const next = await held.set({ ...(title === undefined ? {} : { title }), actions }, ctx);
					return { title: title ?? held.title.value, actions: [...next] };
				}, context),
			),
	});
}
