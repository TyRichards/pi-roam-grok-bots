// Mentioning bots and sessions across projects with `@`:
// - Bots (`trr.bots.bot`): every bot in the person's sidebar, with its avatar and section, from any chat (including
//   project chats where Pi Roam's built-in `pi.sessions.session` only lists sibling sessions in that project).
// - Other sessions (`trr.bots.session`): every non-bot session outside the current workspace's siblings (so project
//   chats like "@Site Migration" can be mentioned from any bot or other project, without duplicating the built-in
//   `pi.sessions.session` siblings).
// Both report only for `purpose === "insert"` in the composer's own place (`base`), so cmd+K (`purpose === "open"`)
// stays untouched and free of duplicates.

import { Chip } from "@earendil-works/elanor-react";
import {
	type FacetSelf,
	NO_TIME,
	PI_WORKSPACE,
	type RolePlaceRow,
	RolePlaces,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { prepareLabel } from "@earendil-works/pi-roam/v1/mentions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ChatBubbleIcon,
	ForumIcon,
	SmartToyIcon,
	useErrorText,
	useHeld,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { type ChipProps, mentionType, type SourceProps } from "@earendil-works/pi-roam/v1/web/mentions";
import { type ComponentType, useEffect, useMemo } from "react";
import styles from "./bots.module.css";
import {
	BotMention,
	type Color,
	type Look,
	type MentionSessionSubject,
	PLAIN,
	ProjectSessionMention,
	type Shape,
} from "./contract.ts";
import { bodyTurn, eyesPath, restOf } from "./face.ts";
import { useBots } from "./marks.ts";
import { matchingBots, matchingOtherSessions, type SessionCandidate } from "./mentions-match.ts";
import { messages } from "./messages.ts";
import { FILLS, OUTLINES } from "./shapes.ts";

/** A snowflake's arm: a stem with one pair of twigs. */
const ARM = "M50 50V8M50 27L37 14M50 27L63 14";

const SESSION_PLACES = {
	under: PI_WORKSPACE,
	kind: SessionWorkspace.name,
	containers: false,
	makes: "",
	activity: true,
};
const LIST = ["list"] as const;
const INFO = ["info"] as const;

/** Registers bot and cross-project session mentions on the page. */
export function mentionsPage(self: FacetSelf): void {
	mentionType(self, BotMention, {
		title: messages.message("mentionBots"),
		icon: SmartToyIcon,
		source: BotMentionSource,
		chip: BotMentionChip,
		open: ({ session }) => ({ kind: "target", target: { kind: "workspace", workspace: session } }),
		describe: () => messages.message("mentionBot"),
	});
	mentionType(self, ProjectSessionMention, {
		title: messages.message("mentionSessions"),
		icon: ChatBubbleIcon,
		source: OtherSessionsSource,
		open: ({ session }) => ({ kind: "target", target: { kind: "workspace", workspace: session } }),
		describe: () => messages.message("mentionSession"),
	});
}

/** Static, lightweight bot avatar for suggestion rows and mention chips. */
function MiniAvatar({
	look: { shape, color },
	size,
}: {
	readonly look: Pick<Look, "shape" | "color">;
	readonly size: number;
}) {
	const fill = FILLS[color];
	const rest = restOf(shape);
	return (
		<svg
			aria-hidden="true"
			className={styles.avatar}
			data-bot-avatar={shape}
			height={size}
			viewBox="0 0 100 100"
			width={size}
		>
			<g transform={bodyTurn(shape, rest)}>
				{shape === "snowflake" ? (
					<g fill="none" stroke={fill} strokeLinecap="round" strokeWidth="10">
						{[0, 60, 120, 180, 240, 300].map((turn) => (
							<path d={ARM} key={turn} transform={`rotate(${turn + 12} 50 50)`} />
						))}
					</g>
				) : (
					<path d={OUTLINES[shape]} fill={fill} />
				)}
			</g>
			<path className={styles.eyes} d={eyesPath(shape, rest)} />
		</svg>
	);
}

const avatarIcons = new Map<string, ComponentType>();

function botIconOf(shape: Shape, color: Color): ComponentType {
	const key = `${shape}:${color}`;
	let Icon = avatarIcons.get(key);
	if (Icon === undefined) {
		Icon = function BotIcon() {
			return <MiniAvatar look={{ shape, color }} size={16} />;
		};
		avatarIcons.set(key, Icon);
	}
	return Icon;
}

function NothingFound({ query, report }: Pick<SourceProps<MentionSessionSubject>, "query" | "report">) {
	useEffect(() => {
		report({ query, items: [], done: true });
	}, [query, report]);
	return null;
}

function BotMentionSource(props: SourceProps<MentionSessionSubject>) {
	return props.base && props.purpose === "insert" ? <BotsSource {...props} /> : <NothingFound {...props} />;
}

function BotsSource({ query, where, report }: SourceProps<MentionSessionSubject>) {
	const { list, bots } = useBots(PI_WORKSPACE);
	const { t } = useMessages(messages);
	const errorText = useErrorText();
	const error = list.kind === "failed" ? errorText(list.error) : undefined;
	const pinnedLabel = t("pinnedLabel");
	useEffect(() => {
		if (list.kind === "loading") return report({ query, items: [], done: false });
		if (list.kind === "failed")
			return report({ query, items: [], done: true, ...(error === undefined ? {} : { error }) });
		const items = matchingBots(bots, query, where.session, pinnedLabel, botIconOf);
		report({ query, items, done: true });
	}, [query, list.kind, error, bots, where.session, pinnedLabel, report]);
	return null;
}

function BotMentionChip({ subject, label, place, outcome, WithTooltip }: ChipProps<MentionSessionSubject>) {
	const { bots } = useBots(PI_WORKSPACE);
	const { t } = useMessages(messages);
	const look = bots.find(({ row }) => row.row === subject.session)?.look ?? PLAIN;
	const warning =
		outcome === "unavailable"
			? place === "composer"
				? t("mentionUnavailable")
				: t("mentionNotRead")
			: outcome === "failed"
				? t("mentionNotRead")
				: undefined;
	return (
		<WithTooltip
			render={
				<Chip.Root
					data-chip-kind="mention"
					data-mention-type={BotMention.name}
					data-mention-unavailable={warning === undefined ? undefined : ""}
					density="compact"
					semantic={warning === undefined ? undefined : "warning"}
					variant="soft"
				/>
			}
			tooltip={warning ?? t("mentionBotTooltip", label)}
		>
			<Chip.Icon>
				<MiniAvatar look={look} size={14} />
			</Chip.Icon>
			<Chip.Label>
				<span className={styles.mentionAt}>@</span>
				{label}
			</Chip.Label>
		</WithTooltip>
	);
}

function OtherSessionsSource(props: SourceProps<MentionSessionSubject>) {
	return props.base && props.purpose === "insert" ? <AllOtherSessions {...props} /> : <NothingFound {...props} />;
}

const prepared = new WeakMap<RolePlaceRow, SessionCandidate>();

function prepareSession(row: RolePlaceRow): SessionCandidate {
	let candidate = prepared.get(row);
	if (candidate === undefined) {
		const parentStep = row.path.at(-2);
		candidate = {
			session: row.workspace as SessionId,
			name: row.name,
			touchedAt: row.activity?.touchedAt ?? NO_TIME,
			parent: parentStep?.workspace,
			parentName: parentStep?.name,
			inProject: row.path.length > 2,
			label: prepareLabel(row.name),
		};
		prepared.set(row, candidate);
	}
	return candidate;
}

function AllOtherSessions({ query, where, report }: SourceProps<MentionSessionSubject>) {
	const places = useHeld(RolePlaces, SESSION_PLACES, LIST);
	const { list: botsList, bots } = useBots(PI_WORKSPACE);
	const own = useWorkspace(where.session ?? where.workspace, INFO);
	const { t } = useMessages(messages);
	const errorText = useErrorText();
	const error = places.kind === "failed" ? errorText(places.error) : undefined;
	const rows = places.kind === "ready" ? places.held.data.list.rows : undefined;
	const sessions = useMemo(() => rows?.filter((row) => row.name !== "").map(prepareSession), [rows]);
	const botIds = useMemo(() => new Set<WorkspaceId>(bots.map(({ row }) => row.row)), [bots]);
	const ownInfo = own.kind === "ready" ? own.held.data.info : undefined;
	const currentParent =
		ownInfo === undefined
			? undefined
			: ownInfo.kind === SessionWorkspace.name
				? (ownInfo.parent ?? undefined)
				: ownInfo.workspace;
	const globalHint = t("mentionGlobal");
	useEffect(() => {
		if (places.kind === "loading" || botsList.kind === "loading" || own.kind === "loading")
			return report({ query, items: [], done: false });
		if (places.kind === "failed")
			return report({ query, items: [], done: true, ...(error === undefined ? {} : { error }) });
		const items =
			sessions === undefined
				? []
				: matchingOtherSessions(sessions, query, {
						own: where.session,
						excludeIds: botIds,
						excludeParent: currentParent,
						globalHint,
						icon: ForumIcon,
					});
		report({ query, items, done: true });
	}, [
		query,
		places.kind,
		botsList.kind,
		own.kind,
		error,
		sessions,
		where.session,
		botIds,
		currentParent,
		globalHint,
		report,
	]);
	return null;
}
