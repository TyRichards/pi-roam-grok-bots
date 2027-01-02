// A file offered in the chat: one big button that saves it on the device the person reads on. The bytes are fetched
// before the press and saved from the page, so the press needs no answer of the server's (through Radius, in a frame,
// a download that first asks for its address may never start).
import type { Context, SessionId } from "@earendil-works/pi-roam/v1";
import { agentTool, formatBytes } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { ErrorLine, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { CardCall, ToolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import styles from "./bots.module.css";
import { CardKind } from "./contract.ts";
import { messages } from "./messages.ts";

export const DOWNLOAD_TOOL = agentTool(CardKind.name, "download");
/** The largest file fetched before the press; a larger one is the browser's own download. */
const FETCHED_MAX = 25 * 1024 * 1024;
const NO_READ = [] as const;

export const DOWNLOAD_CARD: ToolCard = {
	describe: () => ({ kind: "file", verb: messages.message("offered") }),
	running: () => ({ kind: "file", verb: messages.message("offered") }),
	hasResult: (call) => call.status === "done",
	result: ({ call }) => <Offer call={call} />,
	callDetail: ({ call }) => <Offer call={call} />,
	standalone: true,
	item: ({ call }) => <Offer call={call} />,
};

function Offer({ call }: { readonly call: CardCall }) {
	const path = call.args.kind === "object" ? call.args.value.path : undefined;
	if (call.status !== "done" || typeof path !== "string" || path === "") return null;
	return <Download key={path} path={path} session={call.session} />;
}

type Ready = { readonly href: string; readonly size: number };

function Download({ path, session }: { readonly path: string; readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const where = useConversationLocation(session, undefined);
	const machine = where.kind === "ready" ? where.chosen?.machine : undefined;
	const hold = useHeld(Files, machine === undefined ? undefined : { workspace: session, machine }, NO_READ);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const { run, error } = useAction();
	const [ready, setReady] = useState<Ready>();
	const asked = useRef(false);
	useEffect(() => {
		if (files === undefined || asked.current) return;
		asked.current = true;
		void run(async (ctx: Context) => {
			const { size = 0 } = await files.info({ path }, ctx);
			const { url } = await files.download({ path, lasts: "hour" }, ctx);
			if (size > FETCHED_MAX) return setReady({ href: url, size });
			const answer = await fetch(url, { signal: ctx.abortSignal });
			if (!answer.ok) throw new Error(`The file answered ${answer.status}.`);
			setReady({ href: URL.createObjectURL(await answer.blob()), size });
		});
	}, [files, path, run]);
	useEffect(
		() => () => {
			if (ready?.href.startsWith("blob:")) URL.revokeObjectURL(ready.href);
		},
		[ready],
	);
	const name = path.split(/[/\\]/).at(-1) ?? path;
	return (
		<div className={styles.offer}>
			<a
				aria-disabled={ready === undefined}
				className={styles.offerButton}
				data-bot-download={ready === undefined ? "loading" : "ready"}
				download={name}
				href={ready?.href}
			>
				<svg aria-hidden="true" viewBox="0 0 24 24">
					<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14" />
				</svg>
				<span className={styles.offerWords}>
					<strong>{t("download")}</strong>
					<small>{ready === undefined ? name : `${name} · ${formatBytes(ready.size)}`}</small>
				</span>
			</a>
			<ErrorLine text={error} />
		</div>
	);
}
