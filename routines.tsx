// A bot's routines in its panel: each with its times and a switch, and the sheet that makes or changes one.
import { Button, Input, Stack, Switch, TextArea } from "@earendil-works/elanor-react";
import { idOf, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ConfirmPopover,
	ErrorLine,
	type MakeProps,
	SheetFrame,
	useAction,
	useMakeIn,
	useMakeState,
	useMessages,
	useSheet,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import styles from "./bots.module.css";
import { type Plan, type RoutineId, RoutineKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { DAYS, planWords } from "./plan.ts";

const ONLY_ROUTINES = { kind: RoutineKind };
const MAKES = ["makes"] as const;
const NO_READ = [] as const;
const READ = ["plan", "prompt", "enabled", "status"] as const;

export function ClockIcon() {
	return (
		<svg aria-hidden="true" className={styles.clock} viewBox="0 0 24 24">
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v5H8.500" />
		</svg>
	);
}

export function Routines({ session }: { readonly session: WorkspaceId }) {
	const { t } = useMessages(messages);
	const things = useThings(session, ONLY_ROUTINES);
	const place = useWorkspace(session, MAKES);
	const sheet = useSheet();
	const may = place.kind === "ready" && mayMake(place.held.data.makes, RoutineKind);
	const rows = (things.kind === "ready" ? things.rows : []).filter((row) => row.from === null);
	const add = () => sheet.open("new");
	return (
		<section className={styles.panelSection} data-bot-routines="">
			<div className={styles.panelHead}>
				<h3>{t("routines")}</h3>
				{may && rows.length > 0 ? (
					<button
						aria-label={t("newRoutine")}
						className={styles.quietButton}
						data-routine-new=""
						onClick={add}
						title={t("newRoutine")}
						type="button"
					>
						<AddIcon />
					</button>
				) : null}
			</div>
			{things.kind === "failed" ? <ErrorLine text={things.error} /> : null}
			{rows.length > 0 ? (
				<ul className={styles.card}>
					{rows.map((row) => {
						const routine = idOf(RoutineKind, row);
						return routine === undefined ? null : (
							<RoutineRow key={row.thing} name={row.name} routine={routine} session={session} />
						);
					})}
				</ul>
			) : things.kind !== "ready" ? null : (
				<div className={styles.card} data-empty="">
					{t("noRoutines")}
					{may ? (
						<Button data-routine-new="" density="compact" hierarchy="secondary" onClick={add}>
							{t("newRoutine")}
						</Button>
					) : null}
				</div>
			)}
			{sheet.isOpen("new") ? <NewRoutine onClose={sheet.close} session={session} /> : null}
		</section>
	);
}

type RowProps = { readonly session: WorkspaceId; readonly routine: RoutineId; readonly name: string };

const useRoutine = ({ session, routine }: Omit<RowProps, "name">) => useThing(RoutineKind, session, routine, READ);
type HeldRoutine = Extract<ReturnType<typeof useRoutine>, { kind: "ready" }>["held"];

function RoutineRow({ session, routine, name }: RowProps) {
	const { t } = useMessages(messages);
	const hold = useRoutine({ session, routine });
	const sheet = useSheet();
	const action = useAction();
	// Where the switch goes, until the server says so too.
	const [wanted, setWanted] = useState<boolean>();
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const { plan, prompt, enabled, status } = held.data;
	const { edit } = held.can;
	return (
		<li className={styles.routine} data-routine={name}>
			<button
				className={styles.routineOpen}
				disabled={edit === undefined}
				onClick={() => sheet.open("edit")}
				title={prompt}
				type="button"
			>
				<ClockIcon />
				<span className={styles.words}>
					<span className={styles.name}>{name}</span>
					<span className={styles.preview2} title={status.error || undefined}>
						{status.error === "" ? planWords(plan) : t("lastFailed")}
					</span>
				</span>
			</button>
			<Switch.Root
				aria-label={name}
				checked={wanted ?? enabled}
				data-routine-switch=""
				disabled={edit === undefined || action.pending}
				onCheckedChange={async (on) => {
					setWanted(on);
					await action.run(async (ctx) => edit?.switchOn({ on }, ctx));
					setWanted(undefined);
				}}
			>
				<Switch.Thumb />
			</Switch.Root>
			<ErrorLine text={action.error} />
			{sheet.isOpen("edit") && edit !== undefined ? (
				<EditRoutine held={held} name={name} onClose={sheet.close} routine={routine} session={session} />
			) : null}
		</li>
	);
}

/** The form's fields as typed. */
type Draft = {
	readonly prompt: string;
	readonly hourly: boolean;
	readonly days: readonly number[];
	/** `08:30`; `""` while the field is unfinished. */
	readonly time: string;
	readonly past: number;
	readonly timeZone: string;
};

const two = (value: number) => String(value).padStart(2, "0");
const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const FIRST = (): Draft => ({
	prompt: "",
	hourly: false,
	days: [1, 2, 3, 4, 5],
	time: "09:00",
	past: 0,
	timeZone: myZone(),
});

function draftOf(plan: Plan, prompt: string): Draft {
	const from = { ...FIRST(), prompt, timeZone: plan.timeZone };
	if (plan.kind === "hourly") return { ...from, hourly: true, past: plan.minute };
	return { ...from, days: plan.days, time: `${two(Math.floor(plan.minute / 60))}:${two(plan.minute % 60)}` };
}

/** What the form says, `undefined` while something is missing. */
function said({ prompt, hourly, days, time, past, timeZone }: Draft): { plan: Plan; prompt: string } | undefined {
	const text = prompt.trim();
	if (text === "") return undefined;
	if (hourly) return { prompt: text, plan: { kind: "hourly", minute: past, timeZone } };
	const [hour, minute] = time.split(":").map(Number);
	if (days.length === 0 || time === "" || hour === undefined || minute === undefined) return undefined;
	return { prompt: text, plan: { kind: "days", days: [...days].sort(), minute: hour * 60 + minute, timeZone } };
}

function NewRoutine({ session, onClose }: { readonly session: WorkspaceId; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const makeIn = useMakeIn();
	const action = useAction();
	const [name, setName] = useState("");
	const [draft, setDraft] = useState(FIRST);
	const input = said(draft);
	return (
		<SheetFrame onClose={onClose} title={t("newRoutine")}>
			<div className={styles.form} data-routine-form="">
				<NameField name={name} onName={setName} />
				<Fields draft={draft} onDraft={setDraft} />
				<Stack align="center" direction="row" gap="small">
					<Button
						data-routine-save=""
						disabled={input === undefined || name.trim() === ""}
						onClick={async () => {
							if (input === undefined) return;
							const made = await action.run((ctx) =>
								makeIn(session, RoutineKind, { name: name.trim(), input }, ctx),
							);
							if (made.kind === "done") onClose();
						}}
						pending={action.pending}
					>
						{t("makeRoutine")}
					</Button>
					<Button hierarchy="tertiary" onClick={onClose}>
						{t("cancel")}
					</Button>
				</Stack>
				<ErrorLine text={action.error} />
			</div>
		</SheetFrame>
	);
}

function EditRoutine({
	session,
	routine,
	name: stored,
	held,
	onClose,
}: RowProps & { readonly held: HeldRoutine; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const { edit } = held.can;
	const place = useWorkspace(session, NO_READ);
	const can = place.kind === "ready" ? place.held.can : undefined;
	const action = useAction();
	const running = useAction();
	const [name, setName] = useState(stored);
	const [draft, setDraft] = useState(() => draftOf(held.data.plan, held.data.prompt));
	const [sent, setSent] = useState(false);
	const input = said(draft);
	return (
		<SheetFrame onClose={onClose} title={t("editRoutine")}>
			<div className={styles.form} data-routine-form="">
				<NameField name={name} onName={can?.rename === undefined ? undefined : setName} />
				<Fields draft={draft} onDraft={setDraft} />
				<Stack align="center" direction="row" gap="small" wrap="wrap">
					<Button
						data-routine-save=""
						disabled={input === undefined || name.trim() === ""}
						onClick={async () => {
							if (input === undefined) return;
							const done = await action.run(async (ctx) => {
								await edit?.change(input, ctx);
								if (name.trim() !== stored)
									await can?.rename?.renameThing({ thing: routine, name: name.trim() }, ctx);
							});
							if (done.kind === "done") onClose();
						}}
						pending={action.pending}
					>
						{t("save")}
					</Button>
					<Button
						data-routine-run=""
						hierarchy="secondary"
						onClick={async () => {
							const done = await running.run(async (ctx) => edit?.runNow(ctx));
							setSent(done.kind === "done");
						}}
						pending={running.pending}
					>
						{t(sent ? "sent" : "runNow")}
					</Button>
					{can?.move === undefined ? null : (
						<ConfirmPopover
							act={t("delete")}
							onConfirm={async (ctx) => {
								await can.move?.removeThing({ thing: routine }, ctx);
							}}
							text={t("deleteRoutineText")}
							title={t("deleteRoutine")}
							trigger={
								<Button data-routine-delete="" hierarchy="tertiary">
									{t("delete")}
								</Button>
							}
						/>
					)}
				</Stack>
				<ErrorLine text={action.error ?? running.error ?? (held.data.status.error || undefined)} />
			</div>
		</SheetFrame>
	);
}

/** The "+ New" dialog's form of a routine; the dialog draws the name. */
export function RoutineMake({ onState }: MakeProps<{ plan: Plan; prompt: string }>) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState(FIRST);
	useMakeState(onState, () => {
		const input = said(draft);
		return input === undefined ? { kind: "missing", line: t("missingRoutine") } : { kind: "ready", input };
	}, [draft, t]);
	return (
		<div className={styles.form}>
			<Fields draft={draft} onDraft={setDraft} />
		</div>
	);
}

function NameField({ name, onName }: { readonly name: string; readonly onName: ((name: string) => void) | undefined }) {
	const { t } = useMessages(messages);
	return (
		<Input
			aria-label={t("routineName")}
			data-routine-name=""
			disabled={onName === undefined}
			maxLength={100}
			onChange={(event) => onName?.(event.currentTarget.value)}
			placeholder={t("routineName")}
			value={name}
		/>
	);
}

function Fields({ draft, onDraft }: { readonly draft: Draft; readonly onDraft: (draft: Draft) => void }) {
	const { t } = useMessages(messages);
	const id = useId();
	const { hourly, days } = draft;
	return (
		<>
			<TextArea
				aria-label={t("routinePrompt")}
				data-routine-prompt=""
				maxLength={20_000}
				onChange={(event) => onDraft({ ...draft, prompt: event.currentTarget.value })}
				placeholder={t("routinePrompt")}
				rows={5}
				value={draft.prompt}
			/>
			<fieldset className={styles.repeats}>
				<legend className={styles.hidden}>{t("repeats")}</legend>
				{[false, true].map((each) => (
					<button
						aria-pressed={hourly === each}
						className={styles.place}
						data-routine-repeats={each ? "hourly" : "days"}
						key={String(each)}
						onClick={() => onDraft({ ...draft, hourly: each })}
						type="button"
					>
						{t(each ? "hourly" : "onDays")}
					</button>
				))}
			</fieldset>
			{hourly ? (
				<label className={styles.when} htmlFor={`${id}past`}>
					{t("minutePast")}
					<input
						data-routine-past=""
						id={`${id}past`}
						max={59}
						min={0}
						onChange={(event) => {
							const past = Math.floor(event.currentTarget.valueAsNumber);
							onDraft({ ...draft, past: Number.isNaN(past) ? 0 : Math.min(59, Math.max(0, past)) });
						}}
						type="number"
						value={draft.past}
					/>
				</label>
			) : (
				<>
					<div className={styles.days}>
						{DAYS.map(({ day, name, letter }) => (
							<button
								aria-label={name}
								aria-pressed={days.includes(day)}
								data-routine-day={day}
								key={day}
								onClick={() =>
									onDraft({
										...draft,
										days: days.includes(day) ? days.filter((each) => each !== day) : [...days, day],
									})
								}
								title={name}
								type="button"
							>
								{letter}
							</button>
						))}
					</div>
					<label className={styles.when} htmlFor={`${id}time`}>
						{t("time")}
						<input
							data-routine-time=""
							id={`${id}time`}
							onChange={(event) => onDraft({ ...draft, time: event.currentTarget.value })}
							type="time"
							value={draft.time}
						/>
					</label>
				</>
			)}
			<p className={styles.quiet}>{t("inZone", draft.timeZone)}</p>
		</>
	);
}
