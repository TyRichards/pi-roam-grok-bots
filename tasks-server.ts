// A bot's tasks on the server: each list one row, changed as a whole in one commit, so two writers never lose a task.
import {
	arr,
	bool,
	eq,
	type FacetHost,
	invalid,
	json,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { TASKS_MAX, Task, TaskLink, TaskProgress, TasksId, TasksKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { botsPlugin } from "./plugin.ts";

const Tasks = arr(Task);
const Lists = botsPlugin.table("tasks", {
	version: 1,
	columns: { list: TasksId, tasks: json(Tasks, { version: 1 }) },
	key: ["list"],
});

const Store = botsPlugin.local("tasks-store", {
	version: 1,
	params: {},
	members: {
		lists: queries(obj({ tasks: Tasks }), { one: obj({ list: TasksId }) }),
		create: method(obj({ list: TasksId, first: opt(str()) })),
		add: method(obj({ list: TasksId, title: str(), progress: opt(TaskProgress), link: opt(TaskLink) }), Task),
		update: method(
			obj({
				list: TasksId,
				task: str(),
				title: opt(str()),
				done: opt(bool()),
				progress: opt(union([TaskProgress, nul()])),
				link: opt(union([TaskLink, nul()])),
			}),
			Task,
		),
		move: method(obj({ list: TasksId, task: str(), before: union([str(), nul()]) })),
		remove: method(obj({ list: TasksId, task: str() })),
		/** Safe to repeat. */
		clear: method(obj({ list: TasksId })),
	},
});

const newTask = (title: string): Task => ({
	task: uuidv7(),
	title: title.trim(),
	done: false,
	progress: null,
	link: null,
});

const gone = () => invalid("args", "bots: no such task in this list", { message: messages.message("taskGone") });

function checkProgress(progress: TaskProgress | null | undefined): void {
	if (progress != null && progress.done > progress.of)
		throw invalid("args", "bots: `progress.done` is at most `progress.of`", {
			message: messages.message("taskTooFar"),
		});
}

function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const lists = self.table(Lists);
		/** Changes list `list` in one commit: `change` answers its new tasks and what the call answers. */
		const changing = <T>(
			list: TasksId,
			change: (tasks: readonly Task[]) => readonly [readonly Task[], T],
			ctx: Parameters<typeof self.tx>[1],
		): Promise<T> =>
			self.tx(async (tx) => {
				const row = await tx.get(lists, { list });
				if (row === undefined) throw gone();
				const [tasks, answer] = change(row.tasks);
				tx.update(lists, { list }, { tasks: [...tasks] });
				return answer;
			}, ctx);
		return {
			lists: self.queries(
				lists,
				{ map: ({ tasks }) => ({ tasks }), reads: ["tasks"] },
				{ one: ({ list }: { list: TasksId }) => query(Lists).where((row) => eq(row.list, list)) },
			),
			create: ({ list, first }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(lists, { list })) === undefined)
						tx.put(lists, { list, tasks: first === undefined ? [] : [newTask(first)] });
					return null;
				}, ctx),
			add: ({ list, title, progress, link }, ctx) =>
				changing(
					list,
					(tasks) => {
						if (tasks.length >= TASKS_MAX)
							throw invalid("args", `bots: a list holds at most ${TASKS_MAX} tasks`, {
								message: messages.message("tasksFull"),
							});
						const task = { ...newTask(title), progress: progress ?? null, link: link ?? null };
						return [[...tasks, task], task];
					},
					ctx,
				),
			update: ({ list, task: id, title, done, progress, link }, ctx) =>
				changing(
					list,
					(tasks) => {
						const found = tasks.find(({ task }) => task === id);
						if (found === undefined) throw gone();
						const next = {
							...found,
							title: title?.trim() ?? found.title,
							done: done ?? found.done,
							progress: progress === undefined ? found.progress : progress,
							link: link === undefined ? found.link : link,
						};
						return [tasks.map((each) => (each === found ? next : each)), next];
					},
					ctx,
				),
			move: ({ list, task: id, before }, ctx) =>
				changing(
					list,
					(tasks) => {
						const found = tasks.find(({ task }) => task === id);
						if (found === undefined) throw gone();
						if (before === id) return [tasks, null];
						const rest = tasks.filter((each) => each !== found);
						const at = rest.findIndex(({ task }) => task === before);
						return [at < 0 ? [...rest, found] : [...rest.slice(0, at), found, ...rest.slice(at)], null];
					},
					ctx,
				),
			remove: ({ list, task: id }, ctx) =>
				changing(list, (tasks) => [tasks.filter(({ task }) => task !== id), null], ctx),
			clear: ({ list }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(lists, { list });
					return null;
				}, ctx),
		};
	});
}

export function serveTasks(host: FacetHost<PiRoamPrincipal>): void {
	serveStore(host);
	thingServer(host, TasksKind, {
		implement: ({ thing, self }) => {
			const store = self.get(Store, {});
			const lists = self.liveQuery(store.lists.one, { list: thing }, { first: 1 });
			return {
				tasks: () => self.derive([lists], ([{ rows }]) => rows[0]?.tasks ?? []),
				add: async (task, ctx) => {
					checkProgress(task.progress);
					return store.add({ list: thing, ...task }, ctx);
				},
				update: async (change, ctx) => {
					checkProgress(change.progress);
					return store.update({ list: thing, ...change }, ctx);
				},
				move: (move, ctx) => store.move({ list: thing, ...move }, ctx),
				remove: (task, ctx) => store.remove({ list: thing, ...task }, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			await (await ctx.get(Store, {})).create({ list: thing, ...input }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).clear({ list: thing }, ctx);
		},
	});
}
