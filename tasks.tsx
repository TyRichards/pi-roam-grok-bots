// A bot's tasks in its panel, between About and Routines: a box to check, how far each is, and what it opens. The done
// ones fold away. A drag, or the sheet's arrows, puts them in order.
import { Button, Input, Stack } from "@earendil-works/elanor-react";
import { idOf, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	EditIcon,
	ErrorLine,
	KeyboardArrowDownIcon,
	SheetFrame,
	useAction,
	useLinks,
	useMakeIn,
	useMessages,
	useSheet,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { type DragEvent, useState } from "react";
import styles from "./bots.module.css";
import { type Task, type TaskLink, type TaskProgress, type TasksId, TasksKind } from "./contract.ts";
import { messages } from "./messages.ts";

const ONLY_TASKS = { kind: TasksKind };
const MAKES = ["makes"] as const;
const READ = ["tasks"] as const;

export function TasksIcon() {
	return (
		<svg aria-hidden="true" className={styles.clock} viewBox="0 0 24 24">
			<circle cx="12" cy="12" r="9" />
			<path d="M8 12.500l2.800 2.800L16 9.500" />
		</svg>
	);
}

export function Tasks({ session }: { readonly session: WorkspaceId }) {
	const { t } = useMessages(messages);
	const things = useThings(session, ONLY_TASKS);
	const place = useWorkspace(session, MAKES);
	const may = place.kind === "ready" && mayMake(place.held.data.makes, TasksKind);
	const lists = (things.kind === "ready" ? things.rows : [])
		.flatMap((row) => {
			const list = row.from === null ? idOf(TasksKind, row) : undefined;
			return list === undefined ? [] : [list];
		})
		.sort();
	return (
		<section className={styles.panelSection} data-bot-tasks="">
			<h3>{t("tasks")}</h3>
			{things.kind === "failed" ? <ErrorLine text={things.error} /> : null}
			{lists.map((list) => (
				<TaskList key={list} list={list} session={session} />
			))}
			{things.kind === "ready" && lists.length === 0 ? <FirstTask may={may} session={session} /> : null}
		</section>
	);
}

/** Before there is a list: the first task makes it. */
function FirstTask({ session, may }: { readonly session: WorkspaceId; readonly may: boolean }) {
	const { t } = useMessages(messages);
	const makeIn = useMakeIn();
	const action = useAction();
	return (
		<div className={styles.card} data-empty="">
			{t("noTasks")}
			{may ? (
				<AddTask
					onAdd={async (first) =>
						(await action.run((ctx) => makeIn(session, TasksKind, { name: t("tasks"), input: { first } }, ctx)))
							.kind === "done"
					}
					pending={action.pending}
				/>
			) : null}
			<ErrorLine text={action.error} />
		</div>
	);
}

/** The field at the list's end: Enter adds what is typed; refused, it stays to try again. */
function AddTask({
	onAdd,
	pending,
}: {
	readonly onAdd: (title: string) => Promise<boolean>;
	readonly pending: boolean;
}) {
	const { t } = useMessages(messages);
	const [title, setTitle] = useState("");
	return (
		<form
			className={styles.addTask}
			onSubmit={async (event) => {
				event.preventDefault();
				const next = title.trim();
				if (next === "" || pending) return;
				if (await onAdd(next)) setTitle((now) => (now === title ? "" : now));
			}}
		>
			<AddIcon />
			<input
				aria-label={t("addTask")}
				data-task-add=""
				enterKeyHint="done"
				maxLength={200}
				onChange={(event) => setTitle(event.currentTarget.value)}
				placeholder={t("addTask")}
				value={title}
			/>
		</form>
	);
}

/** Where a dragged task would land. */
type Aim = { readonly task: string; readonly after: boolean };

function TaskList({ session, list }: { readonly session: WorkspaceId; readonly list: TasksId }) {
	const { t } = useMessages(messages);
	const hold = useThing(TasksKind, session, list, READ);
	const sheet = useSheet();
	const action = useAction();
	const [folded, setFolded] = useState(true);
	const [editing, setEditing] = useState<string>();
	const [dragged, setDragged] = useState<string>();
	const [aim, setAim] = useState<Aim>();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const { data, can } = hold.held;
	const open = data.tasks.filter(({ done }) => !done);
	const done = data.tasks.filter((task) => task.done);
	const edited = data.tasks.find(({ task }) => task === editing);
	const move = (task: string, before: string | null) =>
		action.overlap(async (ctx) => can.arrange?.move({ task, before }, ctx));
	const endDrag = () => {
		setDragged(undefined);
		setAim(undefined);
	};
	const row = (task: Task) => (
		<TaskRow
			aim={aim?.task === task.task ? (aim.after ? "after" : "before") : undefined}
			drag={
				can.arrange === undefined || task.done
					? undefined
					: {
							start: () => setDragged(task.task),
							end: endDrag,
							over: (after) => {
								if (dragged === undefined) return false;
								if (dragged === task.task) setAim(undefined);
								else if (aim?.task !== task.task || aim.after !== after) setAim({ task: task.task, after });
								return true;
							},
							drop: (after) => {
								const moved = dragged;
								endDrag();
								if (moved === undefined || moved === task.task) return;
								const others = open.filter((each) => each.task !== moved);
								const next = others[others.indexOf(task) + 1]?.task;
								void move(moved, after ? (next ?? null) : task.task);
							},
						}
			}
			dragged={dragged === task.task}
			key={task.task}
			onCheck={
				can.write === undefined
					? undefined
					: (done) => action.overlap(async (ctx) => can.write?.update({ task: task.task, done }, ctx))
			}
			onEdit={
				can.write === undefined
					? undefined
					: () => {
							setEditing(task.task);
							sheet.open("edit");
						}
			}
			task={task}
		/>
	);
	return (
		<>
			<div className={styles.tasks}>
				{open.length === 0 && done.length === 0 && can.write === undefined ? (
					<p className={styles.quiet}>{t("noTasks")}</p>
				) : null}
				<ul>{open.map(row)}</ul>
				{can.write === undefined ? null : (
					<AddTask
						onAdd={async (title) =>
							(await action.run(async (ctx) => can.write?.add({ title }, ctx))).kind === "done"
						}
						pending={action.pending}
					/>
				)}
				{done.length === 0 ? null : (
					<>
						<button
							aria-expanded={!folded}
							className={styles.fold}
							data-tasks-done=""
							onClick={() => setFolded(!folded)}
							type="button"
						>
							<KeyboardArrowDownIcon />
							{t("tasksDone", done.length)}
						</button>
						{folded ? null : <ul>{done.map(row)}</ul>}
					</>
				)}
			</div>
			<ErrorLine text={action.error} />
			{sheet.isOpen("edit") && edited !== undefined && can.write !== undefined ? (
				<EditTask
					key={edited.task}
					onClose={sheet.close}
					onMove={
						can.arrange === undefined || edited.done
							? undefined
							: (by) => {
									const at = open.indexOf(edited);
									void move(edited.task, open[by < 0 ? at - 1 : at + 2]?.task ?? null);
								}
					}
					onRemove={async () =>
						(await action.run(async (ctx) => can.arrange?.remove({ task: edited.task }, ctx))).kind === "done"
					}
					onSave={async (change) =>
						(await action.run(async (ctx) => can.write?.update({ task: edited.task, ...change }, ctx))).kind ===
						"done"
					}
					place={[open.indexOf(edited), open.length]}
					error={action.error}
					removes={can.arrange !== undefined}
					task={edited}
				/>
			) : null}
		</>
	);
}

type Drag = {
	readonly start: () => void;
	readonly end: () => void;
	/** `false`: nothing of this list is dragged. */
	readonly over: (after: boolean) => boolean;
	readonly drop: (after: boolean) => void;
};

function pastMiddle(event: DragEvent<HTMLElement>): boolean {
	const { top, height } = event.currentTarget.getBoundingClientRect();
	return event.clientY > top + height / 2;
}

function TaskRow({
	task: { title, done, progress, link },
	aim,
	drag,
	dragged,
	onCheck,
	onEdit,
}: {
	readonly task: Task;
	readonly aim: "before" | "after" | undefined;
	readonly drag: Drag | undefined;
	readonly dragged: boolean;
	readonly onCheck: ((done: boolean) => Promise<unknown>) | undefined;
	readonly onEdit: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	// Checked at once; the row goes to its other place when the list says so.
	const [wanted, setWanted] = useState<boolean>();
	const checked = wanted ?? done;
	const words = (
		<>
			<span className={styles.taskTitle}>{title}</span>
			{progress === null ? null : (
				<span className={styles.taskProgress}>
					<span aria-hidden="true" className={styles.taskBar}>
						<span className={styles.taskFill} style={{ inlineSize: `${(100 * progress.done) / progress.of}%` }} />
					</span>
					{t("taskProgress", progress.done, progress.of)}
				</span>
			)}
		</>
	);
	const href =
		link === null
			? undefined
			: link.kind === "web"
				? link.url
				: links.href({ kind: "thing", workspace: link.workspace, thing: link.thing });
	return (
		<li
			className={styles.task}
			data-aim={aim}
			data-done={checked ? "" : undefined}
			data-dragged={dragged ? "" : undefined}
			data-task={title}
			draggable={drag !== undefined}
			onDragEnd={drag?.end}
			onDragOver={(event) => {
				if (drag?.over(pastMiddle(event)) !== true) return;
				event.preventDefault();
				event.stopPropagation();
			}}
			onDragStart={(event) => {
				if (drag === undefined) return;
				event.stopPropagation();
				event.dataTransfer.effectAllowed = "move";
				// Firefox starts no drag without data; no field takes this kind.
				event.dataTransfer.setData("application/x-bots-task", title);
				drag.start();
			}}
			onDrop={(event) => {
				if (drag === undefined) return;
				event.preventDefault();
				event.stopPropagation();
				drag.drop(pastMiddle(event));
			}}
		>
			<input
				aria-label={title}
				checked={checked}
				className={styles.taskCheck}
				data-task-check=""
				disabled={onCheck === undefined}
				onChange={async (event) => {
					setWanted(event.currentTarget.checked);
					await onCheck?.(event.currentTarget.checked);
					setWanted(undefined);
				}}
				type="checkbox"
			/>
			{href !== undefined ? (
				<a
					className={styles.taskWords}
					data-task-open=""
					draggable={false}
					href={href}
					{...(link?.kind === "web" ? { target: "_blank", rel: "noreferrer" } : {})}
				>
					{words}
				</a>
			) : (
				<button className={styles.taskWords} disabled={onEdit === undefined} onClick={onEdit} type="button">
					{words}
				</button>
			)}
			{onEdit === undefined ? null : (
				<button
					aria-label={t("editTask", title)}
					className={styles.taskEdit}
					data-task-edit=""
					onClick={onEdit}
					title={t("editTaskTitle")}
					type="button"
				>
					<EditIcon />
				</button>
			)}
		</li>
	);
}

type Change = {
	readonly title: string;
	readonly progress: TaskProgress | null;
	readonly link?: TaskLink | null;
};

/** `value` as a whole number from `least` on, `undefined` for anything else. */
function whole(value: string, least: number): number | undefined {
	const number = Number(value);
	return value.trim() !== "" && Number.isInteger(number) && number >= least && number <= 1_000_000
		? number
		: undefined;
}

function EditTask({
	task,
	place: [at, count],
	removes,
	error,
	onSave,
	onMove,
	onRemove,
	onClose,
}: {
	readonly task: Task;
	/** Where it stands among the open ones, and how many those are. */
	readonly place: readonly [number, number];
	readonly removes: boolean;
	readonly error: string | undefined;
	readonly onSave: (change: Change) => Promise<boolean>;
	readonly onMove: ((by: -1 | 1) => void) | undefined;
	readonly onRemove: () => Promise<boolean>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [title, setTitle] = useState(task.title);
	const [done, setDone] = useState(String(task.progress?.done ?? ""));
	const [of, setOf] = useState(String(task.progress?.of ?? ""));
	const thing = task.link?.kind === "thing";
	const [url, setUrl] = useState(task.link?.kind === "web" ? task.link.url : "");
	const [keeps, setKeeps] = useState(thing);
	const none = done.trim() === "" && of.trim() === "";
	const [parts, all] = [whole(done === "" ? "0" : done, 0), whole(of, 1)];
	const progress = none
		? null
		: parts !== undefined && all !== undefined && parts <= all
			? { done: parts, of: all }
			: undefined;
	const address = url.trim();
	const badUrl = address !== "" && !/^https?:\/\/\S+$/.test(address);
	return (
		<SheetFrame onClose={onClose} title={t("editTaskTitle")}>
			<form
				className={styles.form}
				data-task-form=""
				onSubmit={async (event) => {
					event.preventDefault();
					if (title.trim() === "" || progress === undefined || badUrl) return;
					const link = keeps ? {} : { link: address === "" ? null : ({ kind: "web", url: address } as const) };
					if (await onSave({ title: title.trim(), progress, ...link })) onClose();
				}}
			>
				<Input
					aria-label={t("taskTitle")}
					data-task-title=""
					maxLength={200}
					onChange={(event) => setTitle(event.currentTarget.value)}
					value={title}
				/>
				<div className={styles.when}>
					{t("progress")}
					<input
						aria-label={t("progressDone")}
						data-task-done=""
						inputMode="numeric"
						onChange={(event) => setDone(event.currentTarget.value)}
						placeholder="0"
						size={5}
						value={done}
					/>
					{t("progressOf")}
					<input
						aria-label={t("progressAll")}
						data-task-of=""
						inputMode="numeric"
						onChange={(event) => setOf(event.currentTarget.value)}
						size={5}
						value={of}
					/>
				</div>
				{progress === undefined ? <p className={styles.quiet}>{t("progressHint")}</p> : null}
				{keeps ? (
					<div className={styles.when}>
						{t("opensThing")}
						<Button density="compact" hierarchy="secondary" onClick={() => setKeeps(false)}>
							{t("unlink")}
						</Button>
					</div>
				) : (
					<Input
						aria-label={t("taskLink")}
						data-task-link=""
						inputMode="url"
						maxLength={2_000}
						onChange={(event) => setUrl(event.currentTarget.value)}
						placeholder={t("taskLink")}
						value={url}
					/>
				)}
				{badUrl ? <p className={styles.quiet}>{t("badLink")}</p> : null}
				<Stack align="center" direction="row" gap="small" wrap="wrap">
					<Button
						data-task-save=""
						disabled={title.trim() === "" || progress === undefined || badUrl}
						type="submit"
					>
						{t("save")}
					</Button>
					{onMove === undefined ? null : (
						<>
							<Button data-task-up="" disabled={at <= 0} hierarchy="secondary" onClick={() => onMove(-1)}>
								{t("moveUp")}
							</Button>
							<Button disabled={at < 0 || at >= count - 1} hierarchy="secondary" onClick={() => onMove(1)}>
								{t("moveDown")}
							</Button>
						</>
					)}
					{removes ? (
						<Button
							data-task-delete=""
							hierarchy="tertiary"
							onClick={async () => {
								if (await onRemove()) onClose();
							}}
						>
							{t("delete")}
						</Button>
					) : null}
				</Stack>
				<ErrorLine text={error} />
			</form>
		</SheetFrame>
	);
}
