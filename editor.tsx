// The bot editor, for a new bot and an existing one: its face large, its name, the shapes, the colours and its place.
import { Button, ButtonLink, Input, Stack } from "@earendil-works/elanor-react";
import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import {
	ErrorLine,
	SheetFrame,
	useAction,
	useLinks,
	useMessages,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { type Look, PLAIN } from "./contract.ts";
import { Faces } from "./faces.tsx";
import { useBotModel, useMakeBot } from "./make.tsx";
import { type Bot, useSetLook } from "./marks.ts";
import { messages } from "./messages.ts";

const NO_READ = [] as const;
const ONLY_INSTRUCTIONS = { kind: InstructionsKind };

export function EditBot({
	bot,
	last,
	sections,
	onClose,
}: {
	readonly bot: Bot;
	/** A number after every bot's: where one moved to another group stands, which leaves the groups in their order. */
	readonly last: number;
	readonly sections: readonly string[];
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const session = bot.row.row;
	const place = useWorkspace(session, NO_READ);
	const rename = place.kind === "ready" ? place.held.can.rename : undefined;
	const setLook = useSetLook();
	const action = useAction();
	const links = useLinks();
	const things = useThings(session, ONLY_INSTRUCTIONS);
	const own = things.kind === "ready" ? things.rows.find((row) => row.from === null) : undefined;
	const instructions = own === undefined ? undefined : idOf(InstructionsKind, own);
	const [name, setName] = useState(bot.row.name);
	const [look, setDraft] = useState(bot.look);
	const save = async (next: Look | null) => {
		const done = await action.run(async (ctx) => {
			const wanted = name.trim();
			if (next !== null && wanted !== "" && wanted !== bot.row.name) await rename?.setName({ name: wanted }, ctx);
			const tidied = next === null ? null : tidy(next);
			const moves = tidied !== null && (tidied.section !== bot.look.section || tidied.pinned !== bot.look.pinned);
			await setLook?.(session, moves ? { ...tidied, order: last } : tidied, ctx);
		});
		if (done.kind === "done") onClose();
	};
	return (
		<SheetFrame onClose={onClose} title={t("editTitle")}>
			<Fields
				sections={sections}
				look={look}
				name={name}
				onLook={setDraft}
				onName={rename === undefined ? undefined : setName}
			/>
			<Stack align="center" direction="row" gap="small" wrap="wrap">
				<Button
					data-bot-save=""
					disabled={setLook === undefined}
					onClick={() => save(look)}
					pending={action.pending}
				>
					{t("save")}
				</Button>
				{instructions === undefined ? null : (
					<ButtonLink
						hierarchy="secondary"
						href={links.href({
							kind: "thing",
							workspace: session,
							thing: instructions,
						})}
					>
						{t("instructions")}
					</ButtonLink>
				)}
				<Button hierarchy="tertiary" onClick={() => save(null)}>
					{t("remove")}
				</Button>
			</Stack>
			<ErrorLine text={action.error} />
		</SheetFrame>
	);
}

export function NewBot({
	root,
	order,
	sections,
	onClose,
}: {
	readonly root: WorkspaceId;
	readonly sections: readonly string[];
	readonly order: number;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { makeBot } = useMakeBot(root);
	const model = useBotModel(root);
	const action = useAction();
	const links = useLinks();
	const [name, setName] = useState("");
	const [look, setLook] = useState<Look>({ ...PLAIN, color: "teal", order });
	return (
		<SheetFrame onClose={onClose} title={t("newBot")}>
			<Fields sections={sections} look={look} name={name} onLook={setLook} onName={setName} />
			<div className={styles.setupModel}>
				<span className={styles.quiet}>{t("setupModel")}</span>
				{model.picker}
			</div>
			<Button
				data-bot-make=""
				disabled={makeBot === undefined || !model.ready || name.trim() === ""}
				onClick={async () => {
					const made = await action.run(async (ctx) => makeBot?.(name.trim(), tidy(look), model.value, ctx));
					if (made.kind === "done" && made.value !== undefined)
						links.open({ kind: "workspace", workspace: made.value });
				}}
				pending={action.pending}
			>
				{t("create")}
			</Button>
			<ErrorLine text={action.error} />
		</SheetFrame>
	);
}

/** A section's name without stray spaces; an empty one is the usual section. */
const tidy = (look: Look): Look => ({ ...look, section: look.section.trim() || PLAIN.section });

function Fields({
	look,
	sections,
	name,
	onLook,
	onName,
}: {
	readonly look: Look;
	readonly sections: readonly string[];
	readonly name: string;
	readonly onLook: (look: Look) => void;
	readonly onName: ((name: string) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const known = useId();
	return (
		<div className={styles.editor}>
			<div className={styles.preview}>
				<Avatar look={look} size={96} />
			</div>
			<Input
				aria-label={t("name")}
				data-bot-name=""
				disabled={onName === undefined}
				onChange={(event) => onName?.(event.currentTarget.value)}
				placeholder={t("name")}
				value={name}
			/>
			<Faces look={look} onLook={onLook} />
			<div className={styles.places}>
				<Input
					aria-label={t("place")}
					data-bot-section=""
					onFocus={(event) => event.currentTarget.select()}
					list={known}
					maxLength={40}
					onChange={(event) => onLook({ ...look, section: event.currentTarget.value })}
					placeholder={t("sectionName")}
					value={look.section}
				/>
				<datalist id={known}>
					{sections.map((section) => (
						<option key={section} value={section} />
					))}
				</datalist>
				<button
					aria-pressed={look.pinned}
					className={styles.place}
					data-bot-pin=""
					onClick={() => onLook({ ...look, pinned: !look.pinned })}
					type="button"
				>
					{t("pin")}
				</button>
			</div>
		</div>
	);
}
