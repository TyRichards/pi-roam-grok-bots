// A phone's chat, as a messenger draws it: the menu button, the bot's face and name and Invite float over the messages.
// Opened by itself, those stand in the window's title bar (`TitleBarView`). Where the host keeps that bar for itself
// (Pi through Radius: its menu button and machine switcher), the name and Invite float just below it instead.
// The chat's other views (files, changes, a document) are behind ⋯, in the place of a strip of tabs.
import { PI_WORKSPACE, type SessionId } from "@earendil-works/pi-roam/v1";
import {
	ChoiceRow,
	CloseIcon,
	MoreHorizIcon,
	RowHeading,
	RowList,
	Share,
	SheetFrame,
	useMessages,
	useNarrowViewport,
	useRegistry,
	useSheet,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	HostPhoneRail,
	TitleBarItem,
	type TitleBarViewProps,
	useSharedPhoneBar,
} from "@earendil-works/pi-roam/v1/web/chrome";
import { type CodingScreenTitleProps, RailOpenItem, type SessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { ReactNode } from "react";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { BOT_PANEL } from "./contract.ts";
import { useBots } from "./marks.ts";
import { messages } from "./messages.ts";

const NAME = "trr.bots.name";
const VIEWS = "trr.bots.views";
const INVITE = "trr.bots.invite";
const INFO = ["info"] as const;
const NO_READ = [] as const;

/** The title bar: ours on a phone with a bar of its own, the built-in one everywhere else. */
export function Bar(model: TitleBarViewProps) {
	const { BuiltIn, form, items, title, plugins, connection, account, home } = model;
	// The registry, not `useSharedPhoneBar`: that is true only once the built-in bar has drawn the host's slots.
	const hosted = useRegistry(HostPhoneRail) != null;
	const entry = (id: string) => items.find((item) => item.id === id);
	const own = [entry(RailOpenItem), entry(NAME), entry(VIEWS), entry(INVITE)];
	if (form !== "phone" || hosted) return <BuiltIn {...model} />;
	const [menu, name, views, invite] = own;
	const others = items.filter((item) => !own.includes(item));
	return (
		<header className={styles.bar} data-bots-bar="" data-title-bar="" data-top-bar="phone">
			{menu?.node ?? home}
			{name?.node}
			<div className={styles.barTitle}>{title}</div>
			{others.map((item, index) => (
				<span key={item.id ?? index}>{item.node}</span>
			))}
			{plugins}
			{connection}
			{views?.node}
			{invite?.node ?? account}
		</header>
	);
}

/** Puts `children` in the phone's bar as item `id`, or, under a host's bar, in a row of their own over the chat. */
function Floating({ id, children }: { readonly id: string; readonly children: ReactNode }) {
	const shared = useSharedPhoneBar();
	if (!shared) return <TitleBarItem id={id}>{children}</TitleBarItem>;
	return (
		<div className={styles.floating} data-bots-floating={id}>
			{children}
		</div>
	);
}

/** The drawer's button, beside the name: under a host's bar the coding app puts its own up there, which this presses. */
function MenuButton() {
	const { t } = useMessages(messages);
	return (
		<button
			aria-label={t("openBots")}
			className={`${styles.round} ${styles.menu}`}
			data-bots-menu=""
			onClick={() => document.querySelector<HTMLElement>("[data-shared-phone-bar] [data-coding-rail-open]")?.click()}
			type="button"
		/>
	);
}

/** What the chat is, while no sidebar says it: a phone's pill; a desktop's bot has its pill already. */
export function ScreenTitle({ shows, BuiltIn }: CodingScreenTitleProps) {
	const narrow = useNarrowViewport();
	if (shows.kind !== "session") return <BuiltIn shows={shows} />;
	return <ChatName fallback={narrow ? null : <BuiltIn shows={shows} />} narrow={narrow} session={shows.session} />;
}

function ChatName({
	session,
	narrow,
	fallback,
}: {
	readonly session: SessionId;
	readonly narrow: boolean;
	readonly fallback: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { bots, list } = useBots(PI_WORKSPACE);
	const bot = bots.find(({ row }) => row.row === session);
	const plain = narrow && bot === undefined && list.kind !== "loading";
	const own = useWorkspace(session, NO_READ);
	// A plain chat's name is read from its place; a bot's row has it already.
	const place = useWorkspace(plain ? session : undefined, INFO);
	const sheet = useSheet();
	const shared = useSharedPhoneBar();
	if (!narrow) return bot === undefined ? fallback : null;
	const name = bot?.row.name ?? (place.kind === "ready" ? place.held.data.info.name : "");
	const mayShare = own.kind === "ready" && own.held.can.share !== undefined;
	return (
		<>
			{name === "" && !shared ? null : (
				<Floating id={NAME}>
					{shared ? <MenuButton /> : null}
					{name === "" ? null : bot === undefined ? (
						<span className={styles.chatName} data-bots-chat-name="">
							<span className={styles.name}>{name}</span>
						</span>
					) : (
						<button
							aria-label={t("openPanel", name)}
							className={styles.chatName}
							data-bots-chat-name=""
							onClick={() => window.dispatchEvent(new Event(BOT_PANEL))}
							type="button"
						>
							<Avatar look={bot.look} size={28} />
							<span className={styles.name}>{name}</span>
						</button>
					)}
				</Floating>
			)}
			{mayShare ? (
				<Floating id={INVITE}>
					<button className={styles.invite} data-bots-invite="" onClick={() => sheet.open("share")} type="button">
						{t("invite")}
					</button>
				</Floating>
			) : null}
			{sheet.isOpen("share") ? (
				<SheetFrame onClose={sheet.close} title={t("invite")}>
					<Share inSheet workspace={session} />
				</SheetFrame>
			) : null}
		</>
	);
}

/** The chat's views in the place of a strip of tabs: ⋯ opens them in a sheet, the open ones first, then what can open. */
export function Views({ tabs }: { readonly tabs: SessionTabs }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const chat = tabs.views[0];
	const elsewhere = chat !== undefined && !chat.shown;
	const things = tabs.things.kind === "ready" ? tabs.things.rows : [];
	const unseen = tabs.views.some((view) => view.unseen);
	// The sheet's history entry ends before the view's own begins, so Back from the view returns to the chat.
	const pick = (act: () => void) => () => {
		sheet.close();
		setTimeout(act, 0);
	};
	const shown = tabs.views.find((view) => view.shown);
	return (
		<>
			{elsewhere ? null : <span data-bots-over="" hidden />}
			<Floating id={VIEWS}>
				{elsewhere && shown !== undefined ? (
					<button
						aria-label={t("closeView", shown.title)}
						className={styles.round}
						data-bots-view-close=""
						onClick={() => tabs.close([shown.pane])}
						type="button"
					>
						<CloseIcon />
					</button>
				) : (
					<button
						aria-label={t("views")}
						className={styles.round}
						data-bots-views=""
						onClick={() => sheet.open("views")}
						type="button"
					>
						<MoreHorizIcon />
						{unseen ? <span className={styles.dot} /> : null}
					</button>
				)}
			</Floating>
			{sheet.isOpen("views") ? (
				<SheetFrame onClose={sheet.close} title={t("views")}>
					<RowList>
						{tabs.views.map((view) => (
							<ChoiceRow
								current={view.shown}
								data={{ "data-bots-view": view.pane }}
								Icon={view.icon}
								key={view.pane}
								name={view.title}
								onChoose={pick(() => tabs.show(view.pane))}
							/>
						))}
					</RowList>
					<RowHeading>{t("openView")}</RowHeading>
					<RowList>
						{tabs.entries.map(({ part, title, icon }) => (
							<ChoiceRow
								data={{ "data-bots-open-view": part }}
								Icon={icon}
								key={part}
								name={title}
								onChoose={pick(() => tabs.open({ kind: "part", part }))}
							/>
						))}
						{things.map(({ thing, name }) => (
							<ChoiceRow
								Icon={undefined}
								key={thing}
								name={name}
								onChoose={pick(() => tabs.open({ kind: "thing", thing }))}
							/>
						))}
						{tabs.make === undefined ? null : (
							<ChoiceRow Icon={undefined} name={t("newThing")} onChoose={pick(tabs.make)} />
						)}
					</RowList>
				</SheetFrame>
			) : null}
		</>
	);
}
