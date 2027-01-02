// Regular (non-bot) sessions: color-coded rounded squares in the expanded and collapsed sidebar, with a Color action
// in each session's ⋯ / right-click menu using the 11 Grok Bot colors.

import { Popover } from "@earendil-works/elanor-react";
import { type Context, MyMarks, type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, useAction, useHeld, useMessages, usePreHold, useSelection } from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import styles from "./bots.module.css";
import { COLORS, type Color, SESSION_COLOR_PICK, SessionColor, Sessions } from "./contract.ts";
import { messages, NAMES } from "./messages.ts";
import { botsPlugin } from "./plugin.ts";
import { useParking } from "./providers.tsx";
import { FILLS } from "./shapes.ts";
import { useSheetOf } from "./sheet.ts";

const NO_READ = [] as const;
const LIGHT_COLORS = new Set<Color>(["white", "amber", "orange", "green"]);

export type SessionRow = SelectionRow<WorkspaceId>;
export type ColoredSession = { readonly row: SessionRow; readonly color: Color };

/** Parses a stored `SessionColor` mark, falling back to `"gray"`. */
export function sessionColorFrom(stored: unknown): Color {
	return COLORS.find((color) => color === stored) ?? "gray";
}

/** Every non-bot session below `root` (excluding switched-off providers), project chats first then Global chats. */
export function useColoredSessions(root: WorkspaceId): readonly ColoredSession[] {
	const list = useSelection(Sessions, { workspace: root, screen: CodingApp });
	const parking = useParking();
	const rows = list.kind === "ready" ? list.rows : undefined;
	return useMemo(
		() =>
			(rows ?? [])
				.filter((row) => row.parent !== parking)
				.map((row) => ({ row, color: sessionColorFrom(row.marks[SessionColor.name]) }))
				.sort((a, b) => {
					const aProj = a.row.parent !== root ? 0 : 1;
					const bProj = b.row.parent !== root ? 0 : 1;
					if (aProj !== bProj) return aProj - bProj;
					return b.row.touchedAt - a.row.touchedAt;
				}),
		[rows, parking, root],
	);
}

/** Writes a session's sidebar square color; `undefined` until the person's marks are held. */
export function useSetSessionColor():
	| ((session: WorkspaceId, color: Color, ctx: Context) => Promise<void>)
	| undefined {
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held.plain : undefined;
	return useMemo(
		() =>
			marks === undefined
				? undefined
				: async (session, color, ctx) => {
						await marks.set({ workspace: session, row: session, mark: SessionColor.name, value: color }, ctx);
					},
		[marks],
	);
}

/** Applies each regular session's color to its row in the expanded Projects and Other chats lists. */
export function useSessionColorRules(sessions: readonly ColoredSession[]): void {
	const css = useMemo(
		() =>
			sessions
				.map(({ row, color }) => {
					const id = CSS.escape(row.row);
					return `:is([data-coding-row="${id}"], [data-coding-pinned-item="${id}"]) { --session-color: ${FILLS[color]}; }`;
				})
				.join("\n"),
		[sessions],
	);
	useSheetOf(css);
}

/** Rounded-square swatch icon for the "Color" item in a session's ⋯ / right-click menu. */
function ColorSwatchIcon() {
	return (
		<svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
			<circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
			<path
				d="M9 12.2l2 2 4-4.2"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.75"
			/>
		</svg>
	);
}

/** Contributed to `CodingRailActions`: adds "Color" to every regular session's ⋯ and right-click menu. */
export const sessionColorAction: RailAction = {
	id: botsPlugin.id("session-color"),
	title: messages.message("sessionColor"),
	order: 75,
	icon: ColorSwatchIcon,
	appliesTo: (row) => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name,
	run: async (row) => {
		if (row.kind !== "workspace") return;
		window.dispatchEvent(
			new CustomEvent<PickRequest>(SESSION_COLOR_PICK, { detail: { session: row.workspace, name: row.name } }),
		);
	},
};

type PickRequest = { readonly session: WorkspaceId; readonly name: string };

/** Collapsed-sidebar strip of regular (project + other) sessions as color-coded rounded squares. */
export function CollapsedSessions({
	model,
	sessions,
}: {
	readonly model: RailModel;
	readonly sessions: readonly ColoredSession[];
}) {
	const { t } = useMessages(messages);
	if (sessions.length === 0) return null;
	return (
		<section aria-label={t("collapsedSessions")} className={styles.collapsedSessions} data-bots-collapsed-sessions="">
			<ul className={styles.list}>
				{sessions.map((session) => (
					<CollapsedSessionItem key={session.row.row} model={model} session={session} />
				))}
			</ul>
		</section>
	);
}

function CollapsedSessionItem({ model, session }: { readonly model: RailModel; readonly session: ColoredSession }) {
	const { row, color } = session;
	const railRow = useMemo(() => railRowOf(row), [row]);
	const selected = model.state.useSelected(railRow);
	const preHold = usePreHold();
	const status = markOf(row);
	return (
		<li className={styles.sessionItem} data-bots-session={row.row}>
			<a
				aria-current={selected ? "page" : undefined}
				aria-label={row.name}
				className={styles.sessionLink}
				href={model.linkOf(railRow)}
				onContextMenu={(event) => {
					event.preventDefault();
					window.dispatchEvent(
						new CustomEvent<PickRequest>(SESSION_COLOR_PICK, { detail: { session: row.row, name: row.name } }),
					);
				}}
				onPointerDown={(event) => {
					if (event.button === 0) model.press(railRow, preHold);
				}}
				title={row.name}
			>
				<span className={styles.sessionSquare} data-session-color={color} style={{ background: FILLS[color] }} />
				{status === "idle" ? null : <span className={styles.sessionStatus} data-session-status={status} />}
			</a>
		</li>
	);
}

function railRowOf(row: SessionRow): RailRow {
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

/** Popover color picker opened from a session's "Color" menu action (or right-click on a collapsed square). */
export function SessionColorPicker({ sessions }: { readonly sessions: readonly ColoredSession[] }) {
	const { t } = useMessages(messages);
	const setColor = useSetSessionColor();
	const action = useAction();
	const [picking, setPicking] = useState<PickRequest>();
	const [anchor, setAnchor] = useState<Element | null>(null);

	useEffect(() => {
		const onPick = (event: Event) => {
			const detail = (event as CustomEvent<PickRequest>).detail;
			if (detail?.session === undefined) return;
			const id = CSS.escape(detail.session);
			const visible =
				[
					document.querySelector(`[data-bots-session="${id}"]`),
					document.querySelector(`[data-coding-row="${id}"]`),
				].find((el) => el instanceof Element && el.getClientRects().length > 0) ?? null;
			setAnchor(visible);
			setPicking(detail);
		};
		window.addEventListener(SESSION_COLOR_PICK, onPick);
		return () => window.removeEventListener(SESSION_COLOR_PICK, onPick);
	}, []);

	const current =
		picking === undefined ? "gray" : (sessions.find(({ row }) => row.row === picking.session)?.color ?? "gray");

	const choose = async (color: Color) => {
		if (picking === undefined) return;
		const target = picking.session;
		await action.overlap(async (ctx) => setColor?.(target, color, ctx));
		setPicking(undefined);
	};

	return (
		<Popover.Root
			onOpenChange={(open) => {
				if (!open) setPicking(undefined);
			}}
			open={picking !== undefined}
		>
			<Popover.Portal>
				<Popover.Positioner
					align="start"
					anchor={anchor ?? undefined}
					collisionPadding={12}
					side="right"
					sideOffset={8}
				>
					<Popover.Popup
						aria-label={t("sessionColor")}
						className={styles.sessionColorPicker}
						data-session-color-picker=""
					>
						<div className={styles.sessionColorTop}>
							<span>{t("sessionColor")}</span>
							{picking?.name ? <span className={styles.sessionColorName}>{picking.name}</span> : null}
						</div>
						<div className={styles.sessionColorGrid}>
							{COLORS.map((color) => {
								const selected = color === current;
								const darkCheck = LIGHT_COLORS.has(color);
								return (
									<button
										aria-label={NAMES.colors[color]}
										aria-pressed={selected}
										className={styles.sessionSwatch}
										data-color-swatch={color}
										data-selected={selected ? "" : undefined}
										disabled={setColor === undefined}
										key={color}
										onClick={() => void choose(color)}
										style={{ background: FILLS[color], color: darkCheck ? "#111" : "#fff" }}
										title={NAMES.colors[color]}
										type="button"
									>
										{selected ? (
											<svg aria-hidden="true" fill="none" height="14" viewBox="0 0 16 16" width="14">
												<path
													d="M3.5 8.5l3 3 6-6.5"
													stroke="currentColor"
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth="2"
												/>
											</svg>
										) : null}
									</button>
								);
							})}
						</div>
						<ErrorLine text={action.error} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
