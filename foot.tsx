// The sidebar's foot (`RailFootView`): the person at its start, then Inbox, things, Settings and Collapse as quiet round
// buttons. Collapsed, the same controls in a column.
import { ButtonLink, IconButton, Sidebar } from "@earendil-works/elanor-react";
import {
	AddIcon,
	DockToRightIcon,
	InboxIcon,
	LayersIcon,
	SettingsIcon,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, PersonInitial } from "@earendil-works/pi-roam/v1/web/chrome";
import type { RailFootModel } from "@earendil-works/pi-roam/v1/web/coding";
import { CommandMenuButton } from "@earendil-works/pi-roam/v1/web/commands";
import { useModalRouteHref } from "@earendil-works/pi-roam/v1/web/kit";
import styles from "./bots.module.css";
import { NEW_BOT } from "./contract.ts";
import { messages } from "./messages.ts";

const NEXT = { none: "content", content: "all", all: "none" } as const;

export function Foot({ model }: { readonly model: RailFootModel }) {
	const { t } = useMessages(messages);
	const me = useMe();
	const href = useModalRouteHref();
	const { frame, inbox, settings, things } = model;
	const compact = frame.kind === "sidebar" && frame.collapsed;
	return (
		<div className={styles.foot} data-bots-foot="" data-compact={compact ? "" : undefined}>
			{me?.kind === "person" ? (
				<ButtonLink
					aria-label={`${me.name}, ${t("you")}`}
					className={styles.me}
					hierarchy="tertiary"
					href={href(MeModalRoute)}
				>
					<PersonInitial name={me.name} />
					{compact ? null : <span className={styles.name}>{me.name}</span>}
				</ButtonLink>
			) : null}
			{compact ? (
				<>
					<IconButton
						aria-label={t("newBot")}
						className={styles.footNew}
						data-bots-new-compact=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => window.dispatchEvent(new Event(NEW_BOT))}
						title={t("newBot")}
					>
						<AddIcon />
					</IconButton>
					<span className={styles.footSearch}>
						<CommandMenuButton tipSide="inline-end" />
					</span>
				</>
			) : null}
			<span className={styles.footTools}>
				{inbox === undefined ? null : (
					<IconButton
						aria-label={inbox.label}
						aria-pressed={inbox.pressed}
						density="compact"
						hierarchy="tertiary"
						onClick={inbox.toggle}
					>
						<span className={styles.face}>
							<InboxIcon />
							{inbox.waiting ? <span className={styles.dot} /> : null}
						</span>
					</IconButton>
				)}
				{compact ? null : (
					<IconButton
						aria-label={t("things")}
						aria-pressed={things.shown !== "none"}
						density="compact"
						hierarchy="tertiary"
						onClick={() => things.show(NEXT[things.shown])}
					>
						<LayersIcon />
					</IconButton>
				)}
				{settings === undefined ? null : (
					<IconButton
						aria-label={t("settings")}
						aria-pressed={settings.pressed}
						density="compact"
						hierarchy="tertiary"
						onClick={settings.toggle}
					>
						<SettingsIcon />
					</IconButton>
				)}
			</span>
			{frame.kind === "sidebar" ? (
				<Sidebar.Trigger aria-label={t(compact ? "expand" : "collapse")}>
					<DockToRightIcon aria-hidden="true" />
				</Sidebar.Trigger>
			) : null}
		</div>
	);
}
