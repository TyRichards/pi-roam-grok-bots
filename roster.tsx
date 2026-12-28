// The sidebar (`RailView`): search and "+" at the top, the pinned bots in a grid, the managers as rows with what they
// last did, then the projects and every other chat through the coding app's own sections, so projects, pins, folds and row menus work as
// they always do. A bot's right-click (or its pill above the chat) opens its editor.
import { ContextMenu, IconButton } from "@earendil-works/elanor-react";
import { mayMake, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	AddThing,
	ErrorLine,
	homePath,
	KeyboardArrowDownIcon,
	navigate,
	useAction,
	useMessages,
	useNarrowViewport,
	usePreHold,
	useSheet,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { CommandMenuButton } from "@earendil-works/pi-roam/v1/web/commands";
import { markOf, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	type DragEvent,
	type FocusEvent,
	type MouseEvent,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { useBubbles } from "./bubbles.ts";
import { NEW_BOT, STARTERS } from "./contract.ts";
import { EditBot, NewBot } from "./editor.tsx";
import { Setup } from "./make.tsx";
import { type Bot, placed, type Spot, sectionNames, sectionsOf, useBots, useSetLook } from "./marks.ts";
import { messages } from "./messages.ts";
import { BotPanel, usePanel } from "./panel.tsx";
import { useParking } from "./providers.tsx";
import { useSheetOf } from "./sheet.ts";

export function Roster({ model }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const { list, bots } = useBots(model.root);
	useHiddenBelow(bots);
	useBubbles(bots);
	const sheet = useSheet();
	const rail = useRef<HTMLElement>(null);
	const [editing, setEditing] = useState<string>();
	const edited = bots.find(({ row }) => row.row === editing);
	const setLook = useSetLook();
	const action = useAction();
	// The setup stays while it makes the bots, and after a failure halfway, though the first ones show already.
	const [creating, setCreating] = useState(false);
	const [dragged, setDragged] = useState<WorkspaceId>();
	const names = sectionNames(bots);
	/** Writes changed looks one after another; the list follows as each lands. */
	const write = (changed: readonly Bot[]) =>
		action.overlap(async (ctx) => {
			for (const { row, look } of changed) await setLook?.(row.row, look, ctx);
		});
	const move = (moved: WorkspaceId, spot: Spot) => write(placed(bots, moved, spot));
	// The collapsed sidebar's "+" is in the foot, which another token draws: it asks here.
	const { open } = sheet;
	useEffect(() => {
		const ask = () => open("new");
		window.addEventListener(NEW_BOT, ask);
		return () => window.removeEventListener(NEW_BOT, ask);
	}, [open]);
	const narrow = useNarrowViewport();
	const panel = usePanel();
	const [onlyUnread, setOnlyUnread] = useState(false);
	const unread = bots.filter(({ row }) => markOf(row) === "unread");
	// The phone's menu button is another plugin's or the host's: its dot is drawn from here.
	const waiting = unread.length > 0;
	useEffect(() => {
		document.documentElement.toggleAttribute("data-bots-unread", waiting);
		return () => document.documentElement.removeAttribute("data-bots-unread");
	}, [waiting]);
	const shown = narrow && onlyUnread ? unread : bots;
	const edit = (bot: Bot) => {
		setEditing(bot.row.row);
		sheet.open("edit");
	};
	/** What makes an element a place to drop the dragged bot; other drags (a file, a session's mention) pass by. */
	const drop = (spot: Spot) => ({
		onDragOver: (event: DragEvent) => {
			if (dragged !== undefined) event.preventDefault();
		},
		onDrop: (event: DragEvent) => {
			if (dragged === undefined) return;
			event.preventDefault();
			event.stopPropagation();
			setDragged(undefined);
			void move(dragged, spot);
		},
	});
	const pinned = shown.filter(({ look }) => look.pinned);
	const item = (bot: Bot) => (
		<BotItem
			bot={bot}
			drag={{ start: () => setDragged(bot.row.row), end: () => setDragged(undefined) }}
			drop={drop({
				pinned: bot.look.pinned,
				section: bot.look.pinned ? undefined : bot.look.section,
				before: bot.row.row,
			})}
			key={bot.row.row}
			model={model}
			onEdit={() => edit(bot)}
			panel={panel}
			onMove={(spot) => void move(bot.row.row, spot)}
			rail={rail}
			sections={names}
		/>
	);
	return (
		<nav aria-label={t("sidebar")} className={styles.rail} data-bots-rail="" ref={rail}>
			<div className={styles.top}>
				<CommandMenuButton />
				{narrow ? (
					<button
						aria-label={t("onlyUnread")}
						aria-pressed={onlyUnread}
						className={styles.filter}
						data-bots-filter=""
						onClick={() => setOnlyUnread(!onlyUnread)}
						type="button"
					>
						<svg aria-hidden="true" viewBox="0 0 24 24">
							<path d="M4 7h16M7.5 12h9M10.5 17h3" />
						</svg>
					</button>
				) : null}
				<IconButton
					aria-label={t("newBot")}
					data-bots-new=""
					hierarchy="tertiary"
					onClick={() => sheet.open("new")}
				>
					<AddIcon />
				</IconButton>
			</div>
			{list.kind === "failed" ? <ErrorLine text={list.error} /> : null}
			{narrow && onlyUnread && unread.length === 0 ? <p className={styles.none}>{t("noUnread")}</p> : null}
			{narrow && pinned.length > 0 ? <h3 className={styles.label}>{t("pinnedLabel")}</h3> : null}
			{pinned.length === 0 && dragged === undefined ? null : (
				<ul
					aria-label={t("pinnedBots")}
					className={narrow ? styles.pins : styles.grid}
					data-drop={dragged === undefined ? undefined : ""}
					{...drop({ pinned: true })}
				>
					{pinned.map(item)}
				</ul>
			)}
			{[...sectionsOf(shown)].map(([section, inside]) => (
				<Section
					drop={drop({ pinned: false, section })}
					key={section}
					name={section}
					onRename={(next) =>
						void write(
							bots
								.filter(({ look }) => look.section === section)
								.map((bot) => ({ ...bot, look: { ...bot.look, section: next } })),
						)
					}
				>
					{inside.map(item)}
				</Section>
			))}
			<ErrorLine text={action.error} />
			{list.kind === "ready" && (bots.length === 0 || creating) ? (
				<Setup bots={bots} onBusy={setCreating} root={model.root} />
			) : null}
			<Buttons model={model} />
			<Projects model={model} />
			<OtherChats model={model} />
			<MoreUnreads bots={bots} rail={rail} />
			{sheet.isOpen("new") ? (
				<NewBot onClose={sheet.close} order={nextOrder(bots)} root={model.root} sections={names} />
			) : null}
			{sheet.isOpen("edit") && edited !== undefined ? (
				<EditBot bot={edited} key={edited.row.row} onClose={sheet.close} sections={names} />
			) : null}
		</nav>
	);
}

const nextOrder = (bots: readonly Bot[]) =>
	bots.reduce((most, { look }) => Math.max(most, look.order + 1), STARTERS.length);

/** A named section: a press on its name folds it, a double press renames it; a bot dropped on it moves in. */
function Section({
	name,
	drop,
	onRename,
	children,
}: {
	readonly name: string;
	readonly drop: DropProps;
	readonly onRename: (name: string) => void;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(true);
	const [draft, setDraft] = useState<string>();
	const finish = () => {
		const next = draft?.trim();
		setDraft(undefined);
		if (next !== undefined && next !== "" && next !== name) onRename(next);
	};
	return (
		<section data-bots-section={name} {...drop}>
			{draft === undefined ? (
				<h3 className={styles.label}>
					<button
						aria-expanded={open}
						className={styles.sectionName}
						onClick={() => setOpen(!open)}
						onDoubleClick={() => setDraft(name)}
						onKeyDown={(event) => {
							if (event.key === "F2") setDraft(name);
						}}
						type="button"
					>
						{name}
						<KeyboardArrowDownIcon />
					</button>
				</h3>
			) : (
				<input
					aria-label={t("renameSection", name)}
					// biome-ignore lint/a11y/noAutofocus: the person just asked to type here.
					autoFocus
					className={styles.rename}
					maxLength={40}
					onBlur={finish}
					onChange={(event) => setDraft(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") finish();
						if (event.key === "Escape") setDraft(undefined);
					}}
					value={draft}
				/>
			)}
			<ul className={styles.list} hidden={!open}>
				{children}
			</ul>
		</section>
	);
}

/** Collapsed, only faces and icons show: the one under the pointer gets its words as its tooltip. */
function nameCollapsed({ target }: MouseEvent | FocusEvent): void {
	const on = target instanceof Element ? target.closest<HTMLElement>("a, button") : null;
	if (on === null) return;
	if (on.closest("[data-coding-sidebar][data-collapsed]") === null) on.removeAttribute("title");
	else on.title = on.querySelector("[data-bot-name]")?.textContent ?? on.textContent ?? "";
}

/** While an unread bot is below what the sidebar shows: a press scrolls to the first one. */
function MoreUnreads({
	bots,
	rail,
}: {
	readonly bots: readonly Bot[];
	readonly rail: React.RefObject<HTMLElement | null>;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const count = bots.filter(({ row }) => markOf(row) === "unread").length;
	const [below, setBelow] = useState<readonly Element[]>([]);
	const unread = bots
		.filter(({ row }) => markOf(row) === "unread")
		.map(({ row, look }) => `${row.row}${look.order}`)
		.join(" ");
	useEffect(() => {
		const rows = unread === "" ? [] : [...(rail.current?.querySelectorAll("[data-bot][data-unread]") ?? [])];
		const hidden = new Set<Element>();
		setBelow([]);
		const observer = new IntersectionObserver(
			(entries) => {
				for (const { target, isIntersecting, boundingClientRect, intersectionRect, rootBounds } of entries) {
					const under = boundingClientRect.top > (rootBounds?.height ?? window.innerHeight) / 3;
					if (!isIntersecting && intersectionRect.height === 0 && boundingClientRect.height > 0 && under)
						hidden.add(target);
					else hidden.delete(target);
				}
				setBelow(rows.filter((row) => hidden.has(row)));
			},
			{ threshold: [0, 0.5] },
		);
		for (const row of rows) observer.observe(row);
		return () => observer.disconnect();
	}, [unread, rail]);
	const [first] = below;
	if (first === undefined) return null;
	return (
		<button
			aria-label={t("moreUnreads")}
			className={styles.more}
			data-bots-more=""
			onClick={() => first.scrollIntoView({ block: "center", behavior: "smooth" })}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M12 5v14M6 13l6 6 6-6" />
			</svg>
			<span>{narrow ? t("unreadCount", count) : t("moreUnreads")}</span>
		</button>
	);
}

/** The coding app's own Search, which the round button at the top already is. */
const SEARCH = "pi.coding.search";

/** What other plugins put at the head of the sidebar (Studio, Automations, an inbox), as rows of their own. */
function Buttons({ model }: { readonly model: RailModel }) {
	const buttons = model.sections.filter(({ slot, part }) => slot === "header" && part !== SEARCH);
	if (buttons.length === 0) return null;
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: names the icons left when the sidebar is collapsed.
		<div className={styles.buttons} data-bots-buttons="" onFocus={nameCollapsed} onMouseOver={nameCollapsed}>
			{buttons.map(({ part, component: Button }) => (
				<Button key={part} model={model} root={model.root} />
			))}
		</div>
	);
}

/** A group of the coding app's own rows under a fold, with a "+" for one more where the person may make it. */
function Group({
	title,
	add,
	onAdd,
	children,
	...data
}: {
	readonly title: string;
	readonly add: string;
	readonly onAdd: (() => void) | undefined;
	readonly children: ReactNode;
	readonly [data: `data-${string}`]: string;
}) {
	const [open, setOpen] = useState(true);
	return (
		<section className={styles.others} {...data}>
			<div className={styles.othersHead}>
				<button aria-expanded={open} className={styles.fold} onClick={() => setOpen(!open)} type="button">
					<KeyboardArrowDownIcon />
					{title}
				</button>
				{onAdd === undefined ? null : (
					<IconButton aria-label={add} density="compact" hierarchy="tertiary" onClick={onAdd} title={add}>
						<AddIcon />
					</IconButton>
				)}
			</div>
			<div data-coding-browse="" hidden={!open}>
				{children}
			</div>
		</section>
	);
}

/** The coding app's tree of places and sessions. */
const TREE = "pi.coding.places";
const LEVEL = ["children", "makes"] as const;

/**
 * The projects, each a folder of its chats: the coding app's own tree, of which this shows the places and "Other chats"
 * the rest (bots.module.css), so folds, menus and drags work as they always do.
 */
function Projects({ model }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const parking = useParking();
	const root = useWorkspace(model.root, LEVEL);
	const tree = model.sections.find(({ slot, part }) => slot === "body" && part === TREE);
	if (tree === undefined || root.kind !== "ready") return null;
	const { children, makes } = root.held.data;
	const any = children.rows.some(({ kind, workspace }) => kind !== SessionWorkspace.name && workspace !== parking);
	const may = mayMake(makes, Project);
	if (!any && !may) return null;
	const Tree = tree.component;
	return (
		<Group
			add={t("newProject")}
			data-bots-projects=""
			onAdd={may ? () => sheet.open("project") : undefined}
			title={t("projects")}
		>
			{any ? <Tree model={model} root={model.root} /> : <p className={styles.none}>{t("noProjects")}</p>}
			{sheet.isOpen("project") ? (
				<AddThing
					onAdded={sheet.close}
					onClose={sheet.close}
					opens
					start={{ kind: Project.name }}
					workspace={model.root}
				/>
			) : null}
		</Group>
	);
}

/** The coding app's other groups: Pinned, the chats in no project, Archive. */
function OtherChats({ model }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	return (
		<Group
			add={t("newChat")}
			data-bots-others=""
			onAdd={() => navigate(homePath(["~new", model.root], CodingApp))}
			title={t("otherChats")}
		>
			{model.sections.map(({ part, slot, component: Section }) =>
				slot === "body" ? (
					<section data-coding-section={part} key={part}>
						<Section model={model} root={model.root} />
					</section>
				) : null,
			)}
		</Group>
	);
}

/** Leaves the bots, and the project holding switched-off providers, out of the tree below, which lists everything. */
function useHiddenBelow(bots: readonly Bot[]): void {
	const parking = useParking();
	const hidden = bots.map(({ row: { row: id } }) => {
		const session = `[data-coding-item-of="session"]:has([data-coding-row="${id}"])`;
		return `:is(${session}, [data-coding-pinned-item="${id}"])`;
	});
	const rules = hidden.map((row) => `[data-bots-others] ${row} { display: none; }`);
	if (parking !== undefined)
		rules.push(`[data-coding-item-of="place"]:has(> * [data-coding-row="${parking}"]) { display: none; }`);
	useSheetOf(rules.join("\n"));
}

type DropProps = { readonly onDragOver: (event: DragEvent) => void; readonly onDrop: (event: DragEvent) => void };

function BotItem({
	bot,
	model,
	sections,
	drag,
	drop,
	onEdit,
	onMove,
	panel,
	rail,
}: {
	readonly bot: Bot;
	readonly sections: readonly string[];
	readonly drag: { readonly start: () => void; readonly end: () => void };
	readonly drop: DropProps;
	readonly onMove: (spot: Spot) => void;
	readonly model: RailModel;
	readonly onEdit: () => void;
	readonly panel: ReturnType<typeof usePanel>;
	readonly rail: React.RefObject<HTMLElement | null>;
}) {
	const { t } = useMessages(messages);
	const { row, look } = bot;
	const railRow = useMemo(() => railRowOf(bot), [bot]);
	const selected = model.state.useSelected(railRow);
	const preHold = usePreHold();
	const status = markOf(row);
	const narrow = useNarrowViewport();
	const grid = look.pinned && !narrow;
	const dot = status === "unread" ? <span className={styles.dot} data-bot-unread="" /> : null;
	const link = (
		<a
			aria-current={selected ? "page" : undefined}
			className={styles.link}
			href={model.linkOf(railRow)}
			onDragEnd={drag.end}
			onDragStart={(event) => {
				event.dataTransfer.effectAllowed = "move";
				drag.start();
			}}
			onPointerDown={(event) => {
				if (event.button === 0) model.press(railRow, preHold);
			}}
		>
			<span className={styles.face}>
				<Avatar look={look} size={grid ? 64 : 36} working={status === "working"} />
				{look.chief ? (
					<span className={styles.star}>
						<svg aria-hidden="true" viewBox="0 0 24 24">
							<path d="M12 3.500l2.6 5.3 5.9.9-4.250 4.150 1 5.850L12 16.900l-5.250 2.8 1-5.850L3.5 9.700l5.9-.900z" />
						</svg>
					</span>
				) : null}
				{grid && !look.chief ? dot : null}
			</span>
			<span className={styles.words}>
				<span className={styles.name} data-bot-name="">
					{row.name}
				</span>
				{grid ? (
					status === "idle" ? null : (
						<span className={styles.hidden}>{t(status)}</span>
					)
				) : (
					<span className={styles.preview2}>
						<Doing status={status} row={bot} />
					</span>
				)}
			</span>
			{grid && !look.chief ? null : dot}
		</a>
	);
	return (
		<li
			className={grid ? styles.tile : styles.row}
			data-bot={row.name}
			data-unread={status === "unread" ? "" : undefined}
			{...drop}
		>
			<ContextMenu.Root>
				<ContextMenu.Trigger render={link} />
				<ContextMenu.Portal>
					<ContextMenu.Positioner>
						<ContextMenu.Popup data-bot-menu="">
							<ContextMenu.Item data-bot-menu-pin="" onClick={() => onMove({ pinned: !look.pinned })}>
								{t(look.pinned ? "unpin" : "pin")}
							</ContextMenu.Item>
							{sections
								.filter((section) => section !== look.section)
								.map((section) => (
									<ContextMenu.Item key={section} onClick={() => onMove({ pinned: false, section })}>
										{t("moveTo", section)}
									</ContextMenu.Item>
								))}
							<ContextMenu.Item data-bot-menu-edit="" onClick={onEdit}>
								{t("editBot")}
							</ContextMenu.Item>
						</ContextMenu.Popup>
					</ContextMenu.Positioner>
				</ContextMenu.Portal>
			</ContextMenu.Root>
			{selected ? <Pill bot={bot} onOpen={panel.toggle} open={panel.open} rail={rail} /> : null}
			{selected && panel.open ? (
				<BotPanel bot={bot} key={row.row} onClose={panel.close} onSettings={onEdit} />
			) : null}
		</li>
	);
}

/** What a manager is doing, or when it last answered. */
function Doing({ status, row: { row } }: { readonly status: ReturnType<typeof markOf>; readonly row: Bot }): ReactNode {
	const { t } = useMessages(messages);
	if (status !== "idle") return t(status);
	const answered = row.summary?.answeredAt;
	if (typeof answered !== "number" || answered === 0) return t("fresh");
	return (
		<>
			{t("replied")} <TimeAgo at={row.touchedAt} />
		</>
	);
}

/**
 * The open bot's face and name, floating at the top of its chat; a press shows or hides its panel. Drawn over the page, centred on what
 * the sidebar leaves. A phone names the chat in its own bar.
 */
function Pill({
	bot,
	open,
	onOpen,
	rail,
}: {
	readonly bot: Bot;
	readonly open: boolean;
	readonly onOpen: () => void;
	readonly rail: React.RefObject<HTMLElement | null>;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [start, setStart] = useState(0);
	useEffect(() => {
		const sidebar = rail.current?.closest("aside");
		if (narrow || sidebar === null || sidebar === undefined) return;
		const observer = new ResizeObserver(() => setStart(sidebar.getBoundingClientRect().right));
		observer.observe(sidebar);
		return () => observer.disconnect();
	}, [rail, narrow]);
	if (narrow) return null;
	return createPortal(
		<button
			aria-expanded={open}
			aria-label={t("openPanel", bot.row.name)}
			className={styles.pill}
			data-bot-pill=""
			onClick={onOpen}
			style={{ insetInlineStart: `calc(${start}px + (100vw - ${start}px - var(--bots-panel-beside, 0px)) / 2)` }}
			type="button"
		>
			<Avatar look={bot.look} size={22} />
			{bot.row.name}
		</button>,
		document.body,
	);
}

/** The bot as the rail's model takes a row: its link, its selection, what a press loads ahead. */
function railRowOf({ row }: Bot): RailRow {
	const { touchedAt, attention, summary, marks } = row;
	return {
		kind: "workspace",
		workspace: sessionOf(row.row),
		workspaceKind: row.kind,
		name: row.name,
		path: [row.parent, row.row],
		presence: { kind: "present", touchedAt, attention, summary, marks },
		access: undefined,
	};
}
