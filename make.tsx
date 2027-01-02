// Making bots: a session at the sidebar's root as the person, blank instructions in it, then its look. "Create my bots"
// makes the starters one after another and leaves out names that are bots already, so a second press finishes a first
// one that stopped halfway.
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { type Context, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, useAction, useMakeIn, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { firstOffered, ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { type Look, ProfileKind, STARTERS } from "./contract.ts";
import { type Bot, useSetLook } from "./marks.ts";
import { messages } from "./messages.ts";

const MAKES = ["makes"] as const;

export type BotModel = {
	readonly value: ModelChoice | null;
	readonly picker: React.ReactNode;
	readonly ready: boolean;
};

/** The model new bots start on: the place's default, else the first one offered, until the person picks another. */
export function useBotModel(root: WorkspaceId): BotModel {
	const offered = useSessionModels(root, "new");
	const models = offered.kind === "ready" ? offered.rows : undefined;
	const nearest = useNearestDefaults(root);
	const [picked, setPicked] = useState<ModelChoice>();
	const preset = nearest.kind === "ready" ? nearest.defaults?.model : undefined;
	const value = picked ?? preset ?? firstOffered(models) ?? null;
	return {
		value,
		ready: offered.kind !== "loading" && nearest.kind !== "loading",
		picker: <ModelPicker addProvidersAt={root} models={models} onChange={setPicked} value={value} variant="ghost" />,
	};
}

/** Makes one bot and answers its session; `undefined` while the person can't make sessions at `root`. */
export function useMakeBot(root: WorkspaceId) {
	const place = useWorkspace(root, MAKES);
	const setLook = useSetLook();
	const makeIn = useMakeIn();
	const held = place.kind === "ready" ? place.held : undefined;
	const make = held !== undefined && mayMake(held.data.makes, SessionWorkspace) ? held.can.make : undefined;
	const loading = place.kind === "loading" || setLook === undefined;
	if (make === undefined || setLook === undefined) return { loading, makeBot: undefined };
	const makeBot = async (name: string, look: Look, model: ModelChoice | null, ctx: Context): Promise<WorkspaceId> => {
		const { workspace } = await make.makeWorkspace(
			{ kind: SessionWorkspace.name, name, input: model === null ? {} : { model } },
			ctx,
		);
		// Its look first: whatever fails after it, the bot is in the sidebar and never made twice.
		await setLook(workspace, look, ctx);
		await makeIn(
			workspace,
			ProfileKind,
			{ name: "Bot profile", input: { shape: look.shape, color: look.color, about: "" } },
			ctx,
		);
		await makeIn(workspace, InstructionsKind, { name: `${name} instructions`, input: { text: "" } }, ctx);
		return workspace;
	};
	return { loading, makeBot };
}

/** The starters not made yet, and the button making them. */
export function Setup({
	root,
	bots,
	onBusy,
}: {
	readonly root: WorkspaceId;
	readonly bots: readonly Bot[];
	/** `true` from the press until every starter is made: a failure halfway keeps the setup, its button finishing it. */
	readonly onBusy: (busy: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const { loading, makeBot } = useMakeBot(root);
	const model = useBotModel(root);
	const action = useAction();
	const missing = STARTERS.filter(({ name }) => !bots.some(({ row }) => row.name === name));
	if (loading) return null;
	return (
		<Stack className={styles.setup} data-bots-setup="" gap="small">
			<div className={styles.setupFaces}>
				{missing.map(({ name, look }) => (
					<Avatar key={name} look={look} size={26} />
				))}
			</div>
			<strong>{t("setupTitle")}</strong>
			<Text className={styles.quiet}>{t("setupBody", missing.map(({ name }) => name).join(", "))}</Text>
			<div className={styles.setupModel}>
				<span className={styles.quiet}>{t("setupModel")}</span>
				{model.picker}
			</div>
			<Button
				data-bots-create=""
				disabled={makeBot === undefined || !model.ready}
				onClick={() => {
					onBusy(true);
					void action.run(async (ctx) => {
						for (const { name, look } of missing) await makeBot?.(name, look, model.value, ctx);
						onBusy(false);
					});
				}}
				pending={action.pending}
			>
				{t(action.pending ? "settingUp" : "setup")}
			</Button>
			{makeBot === undefined ? <Text className={styles.quiet}>{t("cantMake")}</Text> : null}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
