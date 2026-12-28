// Model providers with a switch each, in Pi's Settings. Pi can hide a thing only from places below the one it lives in,
// so a provider living at the top has no "off" of its own. Here off moves it into a parking project: no agent outside
// that project is offered its models or gets its sign-in, while its id, sign-in and settings stay with it. On moves it
// back. With this plugin off the project is an ordinary one, and Move… on a provider brings it back by hand.
import { MyMarks, PI_WORKSPACE, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	ErrorLine,
	RowHeading,
	RowNote,
	SwitchRow,
	useAction,
	useHeld,
	useKindIcon,
	useLinks,
	useMessages,
	useNames,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { IsParking } from "./contract.ts";
import { messages } from "./messages.ts";
import { useSheetOf } from "./sheet.ts";

const PROVIDERS = { kind: ModelProvider };
const CHILDREN = ["children"] as const;
const INFO = ["info"] as const;
const NO_READ = [] as const;
/** The built-in group of the same providers: this one takes its place. */
const STOCK = `[data-things-interface-group="${ModelProvider.name}"]`;

/** The parking project, once one was made: the marked one, else (its mark refused) the one with its name. */
export function useParking(): WorkspaceId | undefined {
	const { t } = useMessages(messages);
	const pi = useWorkspace(PI_WORKSPACE, CHILDREN);
	const rows = pi.kind === "ready" ? pi.held.data.children.rows : [];
	const projects = rows.filter((row) => row.kind === Project.name && row.presence.kind === "present");
	const marked = projects.find(
		(row) => row.presence.kind === "present" && row.presence.marks[IsParking.name] === true,
	);
	return (marked ?? projects.find((row) => row.name === t("parking")))?.workspace;
}

type Wanted = { readonly thing: ThingId; readonly on: boolean };

export function ProviderSwitches() {
	const { t } = useMessages(messages);
	const names = useNames();
	const icon = useKindIcon();
	const links = useLinks();
	const action = useAction();
	const parking = useParking();
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const parked = useWorkspace(parking, NO_READ);
	const marks = useHeld(MyMarks, {}, NO_READ);
	const home = pi.kind === "ready" ? pi.held : undefined;
	const homeId = home?.data.info.workspace;
	const on = useThings(PI_WORKSPACE, PROVIDERS);
	// Before there is a parking project, the same list again: one hold, its rows not read.
	const off = useThings(parking ?? PI_WORKSPACE, PROVIDERS);
	// A switch turned: carried out once both places are held. The first "off" makes the parking project before.
	const [wanted, setWanted] = useState<Wanted>();
	const takesIn = parked.kind === "ready" ? parked.held.can.move : undefined;
	const takesBack = home?.can.move;
	const { run } = action;
	useEffect(() => {
		if (wanted === undefined || parking === undefined || homeId === undefined) return;
		const move = wanted.on ? takesBack : takesIn;
		if (move === undefined) return;
		setWanted(undefined);
		void run((ctx) => move.moveThing({ thing: wanted.thing, from: wanted.on ? parking : homeId }, ctx));
	}, [wanted, parking, homeId, takesBack, takesIn, run]);
	const turn = (thing: ThingId, next: boolean) => {
		if (parking !== undefined || next) return setWanted({ thing, on: next });
		void run(async (ctx) => {
			const made = await home?.can.make?.makeWorkspace(
				{ kind: Project.name, name: t("parking"), input: { folder: "/tmp", model: null } },
				ctx,
			);
			if (made === undefined) throw new Error(t("cantPark"));
			const { workspace } = made;
			if (marks.kind === "ready")
				await marks.held.plain.set({ workspace, row: workspace, mark: IsParking.name, value: true }, ctx);
			setWanted({ thing, on: false });
		});
	};
	const rows = useMemo(() => {
		const here = on.kind === "ready" ? on.rows.map((row) => ({ row, on: true, at: homeId })) : [];
		const there =
			parking !== undefined && off.kind === "ready" ? off.rows.map((row) => ({ row, on: false, at: parking })) : [];
		// What a place's list shows from above lives in the other list (`from`: where).
		return [...here, ...there]
			.filter(({ row }) => row.from === null)
			.sort((a, b) => a.row.name.localeCompare(b.row.name));
	}, [on, off, homeId, parking]);
	const ids = rows.map(({ row }) => row.thing);
	useSheetOf(
		ids.length === 0
			? ""
			: [STOCK, ...ids.flatMap((id) => [`[data-things-kind-item="${id}"]`, `[data-things-row="${id}"]`])]
					.map((stock) => `[data-things-list] > li:is(${stock}, :has(${stock})) { display: none; }`)
					.join("\n"),
	);
	if (rows.length === 0) return null;
	const waiting = action.pending || wanted !== undefined;
	return (
		<>
			<li data-provider-switches="">
				<RowHeading>{t("providers")}</RowHeading>
			</li>
			{rows.map(({ row, on, at }) => {
				const kind = names.kind(row.kind);
				return (
					<SwitchRow
						checked={wanted?.thing === row.thing ? wanted.on : on}
						data={{ "data-provider-switch": row.name }}
						description={on ? (kind === row.name ? undefined : kind) : t("providerOff")}
						disabled={waiting}
						href={
							at === undefined
								? undefined
								: links.href({ kind: "thing", workspace: at, thing: row.thing }, { kind: "settings" })
						}
						Icon={icon(row.kind)}
						key={row.thing}
						label={row.name}
						onChange={(next) => turn(row.thing, next)}
					/>
				);
			})}
			<li>
				<RowNote>{t("providersNote")}</RowNote>
				<ErrorLine text={action.error} />
			</li>
		</>
	);
}
