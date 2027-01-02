// Client hook for reading and updating a bot's shared, creator-owned profile (`ProfileKind`).
import { type Context, idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMakeIn, useMe, useThing, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { type BotProfile, type Color, ProfileKind, type Shape } from "./contract.ts";

const ONLY_PROFILE = { kind: ProfileKind };
const READ = ["profile"] as const;
const NO_READ = [] as const;

export type BotProfileState = {
	readonly profile: BotProfile | undefined;
	readonly loading: boolean;
	readonly isOwner: boolean;
	readonly canEdit: boolean;
	readonly saveProfile: (
		change: { readonly shape?: Shape; readonly color?: Color; readonly about?: string },
		fallback: { readonly shape: Shape; readonly color: Color; readonly about: string },
		ctx: Context,
	) => Promise<void>;
	readonly setOpenEdit: (
		open: boolean,
		fallback: { readonly shape: Shape; readonly color: Color; readonly about: string },
		ctx: Context,
	) => Promise<void>;
};

export function useBotProfile(session: WorkspaceId): BotProfileState {
	const me = useMe();
	const place = useWorkspace(session, NO_READ);
	const things = useThings(session, ONLY_PROFILE);
	const makeIn = useMakeIn();
	const ownRow = things.kind === "ready" ? things.rows.find((row) => row.from === null) : undefined;
	const profileId = ownRow === undefined ? undefined : idOf(ProfileKind, ownRow);
	const hold = useThing(ProfileKind, session, profileId, READ);
	const profile = hold.kind === "ready" ? (hold.held.data.profile ?? undefined) : undefined;
	const edit = hold.kind === "ready" ? hold.held.can.edit : undefined;
	const isAdmin = place.kind === "ready" && place.held.can.share !== undefined;
	const loading =
		things.kind === "loading" || place.kind === "loading" || (profileId !== undefined && hold.kind === "loading");
	const isOwner = me?.kind === "person" && (profile !== undefined ? profile.owner === me.person : !loading && isAdmin);
	const canEdit = isOwner || profile?.openEdit === true;

	const saveProfile: BotProfileState["saveProfile"] = async (change, fallback, ctx) => {
		if (edit !== undefined) {
			await edit.update(change, ctx);
			return;
		}
		if (profileId === undefined && isAdmin) {
			await makeIn(
				session,
				ProfileKind,
				{
					name: "Bot profile",
					input: {
						shape: change.shape ?? fallback.shape,
						color: change.color ?? fallback.color,
						about: change.about ?? fallback.about,
					},
				},
				ctx,
			);
		}
	};

	const setOpenEdit: BotProfileState["setOpenEdit"] = async (open, fallback, ctx) => {
		if (edit !== undefined) {
			await edit.setOpenEdit({ open }, ctx);
			return;
		}
		if (profileId === undefined && isAdmin) {
			await makeIn(session, ProfileKind, { name: "Bot profile", input: { ...fallback, openEdit: open } }, ctx);
		}
	};

	return { profile, loading, isOwner, canEdit, saveProfile, setOpenEdit };
}
