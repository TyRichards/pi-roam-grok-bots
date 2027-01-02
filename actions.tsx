// A bot's sidebar quick-action buttons, shown above Tasks when the bot has any. Clicking a button sends its prompt
// into the bot's chat as the person.
import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./bots.module.css";
import { type ActionsId, ActionsKind } from "./contract.ts";
import { messages } from "./messages.ts";

const ONLY_ACTIONS = { kind: ActionsKind };
const READ = ["title", "actions"] as const;

export function Actions({ session, onRun }: { readonly session: WorkspaceId; readonly onRun?: () => void }) {
	const things = useThings(session, ONLY_ACTIONS);
	if (things.kind === "failed") return <ErrorLine text={things.error} />;
	if (things.kind !== "ready") return null;
	const lists = things.rows
		.flatMap((row) => {
			const list = row.from === null ? idOf(ActionsKind, row) : undefined;
			return list === undefined ? [] : [list];
		})
		.sort();
	if (lists.length === 0) return null;
	return (
		<>
			{lists.map((list) => (
				<ActionGroup key={list} list={list} onRun={onRun} session={session} />
			))}
		</>
	);
}

function ActionGroup({
	session,
	list,
	onRun,
}: {
	readonly session: WorkspaceId;
	readonly list: ActionsId;
	readonly onRun?: () => void;
}) {
	const { t } = useMessages(messages);
	const hold = useThing(ActionsKind, session, list, READ);
	const action = useAction();
	const [running, setRunning] = useState<string>();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const { data, can } = hold.held;
	if (data.actions.length === 0) return null;
	const run = async (id: string) => {
		if (can.run === undefined || running !== undefined) return;
		setRunning(id);
		const done = await action.run((ctx) => can.run?.trigger({ id }, ctx));
		setRunning(undefined);
		if (done.kind === "done") onRun?.();
	};
	return (
		<section className={styles.panelSection} data-bot-actions="">
			<h3>{data.title || t("actions")}</h3>
			<div className={`${styles.card} ${styles.actionGrid}`}>
				{data.actions.map((item) => (
					<button
						className={styles.actionButton}
						data-bot-action={item.id}
						disabled={can.run === undefined || running !== undefined}
						key={item.id}
						onClick={() => void run(item.id)}
						type="button"
					>
						{item.label}
					</button>
				))}
			</div>
			<ErrorLine text={action.error} />
		</section>
	);
}
