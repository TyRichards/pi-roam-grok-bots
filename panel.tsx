// The open bot's panel: its face (a press picks another), its name, what it is for and its routines. Beside the chat
// where the window has the room, over the chat's end where it hasn't, a sheet on a phone.
import { Popover, TextArea } from "@earendil-works/elanor-react";
import {
	CloseIcon,
	EditIcon,
	ErrorLine,
	SettingsIcon,
	SheetFrame,
	useAction,
	useMessages,
	useNarrowViewport,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Actions } from "./actions.tsx";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { BOT_PANEL, BotAbout, type Look } from "./contract.ts";
import { Faces } from "./faces.tsx";
import { type Bot, useSetAbout, useSetLook } from "./marks.ts";
import { messages } from "./messages.ts";
import { type BotProfileState, useBotProfile } from "./profile.ts";
import { Routines } from "./routines.tsx";
import { Tasks } from "./tasks.tsx";

/** Where this browser keeps whether the panel stands beside the chat. */
const KEPT = "trr.bots.panel-open";
/** The panel's width, and the window's from which the chat has room beside it. */
const WIDTH = 340;
const ROOM = `(width >= ${WIDTH + 760}px)`;

/** Whether the panel shows: on a phone a sheet, which Back closes; else a choice this browser keeps while it has room. */
export function usePanel() {
	const narrow = useNarrowViewport();
	const sheet = useSheet();
	const [open, setOpen] = useState(() => matchMedia(ROOM).matches && localStorage.getItem(KEPT) === "1");
	const show = useCallback((next: boolean) => {
		setOpen(next);
		if (matchMedia(ROOM).matches) localStorage.setItem(KEPT, next ? "1" : "0");
	}, []);
	const shown = narrow ? sheet.isOpen("panel") : open;
	const close = () => (narrow ? sheet.close() : show(false));
	const toggle = () => {
		if (shown) close();
		else if (narrow) sheet.open("panel");
		else show(true);
	};
	const latest = useRef(toggle);
	useLayoutEffect(() => {
		latest.current = toggle;
	});
	// A phone's pill is in the title bar, which another token draws: it asks here.
	useEffect(() => {
		const ask = () => latest.current();
		window.addEventListener(BOT_PANEL, ask);
		return () => window.removeEventListener(BOT_PANEL, ask);
	}, []);
	return { open: shown, close, toggle };
}

export function BotPanel({
	bot,
	onClose,
	onSettings,
}: {
	readonly bot: Bot;
	readonly onClose: () => void;
	readonly onSettings: () => void;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const settings = (
		<button
			aria-label={t("botSettings")}
			className={styles.panelButton}
			data-bot-panel-settings=""
			onClick={onSettings}
			title={t("botSettings")}
			type="button"
		>
			<SettingsIcon />
		</button>
	);
	if (narrow)
		return (
			<SheetFrame onClose={onClose} title={bot.row.name}>
				<div className={styles.panelBody} data-bot-panel="sheet">
					{settings}
					<Inside bot={bot} named={false} onRun={onClose} />
				</div>
			</SheetFrame>
		);
	return createPortal(
		<Aside label={t("openPanel", bot.row.name)} onClose={onClose}>
			<div className={styles.panelTop}>
				{settings}
				<button
					aria-label={t("closePanel")}
					className={styles.panelButton}
					data-bot-panel-close=""
					onClick={onClose}
					title={t("closePanel")}
					type="button"
				>
					<CloseIcon />
				</button>
			</div>
			<div className={styles.panelBody}>
				<Inside bot={bot} named />
			</div>
		</Aside>,
		document.body,
	);
}

/** The panel's frame: it takes its width from the page while there is room for both, else it floats and Escape closes it. */
function Aside({
	label,
	onClose,
	children,
}: {
	readonly label: string;
	readonly onClose: () => void;
	readonly children: ReactNode;
}) {
	const [beside, setBeside] = useState(() => matchMedia(ROOM).matches);
	useEffect(() => {
		const room = matchMedia(ROOM);
		const look = () => setBeside(room.matches);
		room.addEventListener("change", look);
		return () => room.removeEventListener("change", look);
	}, []);
	useLayoutEffect(() => {
		const root = document.documentElement;
		root.style.setProperty("--bots-panel", `${WIDTH}px`);
		if (beside) root.style.setProperty("--bots-panel-beside", `${WIDTH}px`);
		root.toggleAttribute("data-bots-panel-beside", beside);
		return () => {
			root.style.removeProperty("--bots-panel");
			root.style.removeProperty("--bots-panel-beside");
			root.removeAttribute("data-bots-panel-beside");
		};
	}, [beside]);
	return (
		<aside
			aria-label={label}
			className={styles.panel}
			data-bot-panel={beside ? "beside" : "over"}
			onKeyDown={(event) => {
				// React passes on the keys of a sheet or popover opened from here too: those close themselves.
				const own = event.target instanceof Node && event.currentTarget.contains(event.target);
				if (event.key === "Escape" && own && !beside && !event.defaultPrevented) onClose();
			}}
		>
			{children}
		</aside>
	);
}

function Inside({ bot, named, onRun }: { readonly bot: Bot; readonly named: boolean; readonly onRun?: () => void }) {
	const profileState = useBotProfile(bot.row.row);
	return (
		<>
			<Face bot={bot} profileState={profileState} />
			{named ? <h2 className={styles.panelName}>{bot.row.name}</h2> : null}
			<About bot={bot} profileState={profileState} />
			<Actions onRun={onRun} session={bot.row.row} />
			<Tasks session={bot.row.row} />
			<Routines session={bot.row.row} />
		</>
	);
}

/** The bot's face; a press opens the shapes and colours when allowed, each pick stored at once. */
function Face({ bot, profileState }: { readonly bot: Bot; readonly profileState: BotProfileState }) {
	const { t } = useMessages(messages);
	const setLook = useSetLook();
	const action = useAction();
	const canonical: Look =
		profileState.profile === undefined
			? bot.look
			: { ...bot.look, shape: profileState.profile.shape, color: profileState.profile.color };
	const [before, setBefore] = useState(canonical);
	// The picks so far, shown until the list follows: a second pick builds on the first.
	const [draft, setDraft] = useState<Look>();
	const look = draft ?? canonical;
	const storedAbout = bot.row.marks[BotAbout.name];
	const aboutFallback = profileState.profile?.about ?? (typeof storedAbout === "string" ? storedAbout : "");
	const pick = async (next: Look) => {
		setDraft(next);
		await action.overlap(async (ctx) => {
			await profileState.saveProfile(
				{ shape: next.shape, color: next.color },
				{ shape: canonical.shape, color: canonical.color, about: aboutFallback },
				ctx,
			);
			await setLook?.(bot.row.row, next, ctx);
		});
		setDraft((now) => (now === next ? undefined : now));
	};
	if (!profileState.canEdit) {
		return (
			<div className={styles.panelFace} data-bot-face-readonly="">
				<span className={styles.faceReadOnly}>
					<Avatar look={look} size={88} working={markOf(bot.row) === "working"} />
				</span>
			</div>
		);
	}
	return (
		<div className={styles.panelFace}>
			<Popover.Root
				onOpenChange={(open) => {
					if (open) setBefore(canonical);
				}}
			>
				<Popover.Trigger
					aria-label={t("changeAvatar")}
					className={styles.faceButton}
					data-bot-face=""
					disabled={setLook === undefined}
					title={t("changeAvatar")}
				>
					<Avatar look={look} size={88} working={markOf(bot.row) === "working"} />
					<EditIcon />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner collisionPadding={12} side="bottom" sideOffset={10}>
						<Popover.Popup aria-label={t("changeAvatar")} className={styles.facePicker} data-bot-faces="">
							<div className={styles.facePickerTop}>
								<span>{t("avatar")}</span>
								<button
									className={styles.quietButton}
									data-bot-face-reset=""
									disabled={look.shape === before.shape && look.color === before.color}
									onClick={() => void pick({ ...look, shape: before.shape, color: before.color })}
									type="button"
								>
									{t("reset")}
								</button>
							</div>
							<div className={styles.facePickerBody}>
								<Faces look={look} onLook={(next) => void pick(next)} />
							</div>
							<ErrorLine text={action.error} />
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</div>
	);
}

/** What the bot is for: a press on the words writes them (when allowed), leaving the field stores them. */
function About({ bot, profileState }: { readonly bot: Bot; readonly profileState: BotProfileState }) {
	const { t } = useMessages(messages);
	const setAbout = useSetAbout();
	const action = useAction();
	const stored = bot.row.marks[BotAbout.name];
	const about = profileState.profile?.about ?? (typeof stored === "string" ? stored : "");
	const [draft, setDraft] = useState<string>();
	const [saving, setSaving] = useState<string>();
	const save = async () => {
		const next = (draft ?? about).trim();
		if (next === about) return setDraft(undefined);
		setSaving(next);
		const done = await action.run(async (ctx) => {
			await profileState.saveProfile({ about: next }, { shape: bot.look.shape, color: bot.look.color, about }, ctx);
			await setAbout?.(bot.row.row, next, ctx);
		});
		if (done.kind === "done") setDraft(undefined);
		setSaving(undefined);
	};
	if (!profileState.canEdit) {
		return (
			<section className={styles.panelSection}>
				<h3>{t("about")}</h3>
				<div
					className={`${styles.card} ${styles.aboutReadOnly}`}
					data-bot-about-readonly=""
					data-empty={about === "" ? "" : undefined}
				>
					{about || t("aboutEmpty")}
				</div>
			</section>
		);
	}
	return (
		<section className={styles.panelSection}>
			<h3>{t("about")}</h3>
			{draft === undefined || saving !== undefined ? (
				<button
					className={styles.card}
					data-bot-about=""
					data-empty={(saving ?? about) === "" ? "" : undefined}
					disabled={setAbout === undefined || saving !== undefined}
					onClick={() => setDraft(about)}
					type="button"
				>
					{(saving ?? about) || t("aboutEmpty")}
				</button>
			) : (
				<>
					<TextArea
						aria-label={t("about")}
						autoFocus
						data-bot-about-field=""
						maxLength={600}
						onBlur={() => void save()}
						onChange={(event) => setDraft(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === "Escape") {
								event.preventDefault();
								setDraft(undefined);
							}
							if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
								event.preventDefault();
								event.currentTarget.blur();
							}
						}}
						placeholder={t("aboutEmpty")}
						rows={3}
						value={draft}
					/>
					<p className={styles.quiet}>{t("aboutHint")}</p>
				</>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}
