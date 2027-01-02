// Server-enforced bot profile ownership (`ProfileKind`): records the original creator (`owner`) on creation and
// rejects edits to avatar/description from anyone else unless the creator explicitly turns on `openEdit`. Only the
// creator may toggle `openEdit`.
import {
	bool,
	eq,
	type FacetHost,
	forbidden,
	invalid,
	json,
	method,
	obj,
	oneOf,
	opt,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { BotProfile, COLORS, ProfileId, ProfileKind, SHAPES } from "./contract.ts";
import { messages } from "./messages.ts";
import { botsPlugin } from "./plugin.ts";

const Profiles = botsPlugin.table("profiles", {
	version: 1,
	columns: { profile: ProfileId, data: json(BotProfile, { version: 1 }) },
	key: ["profile"],
});

const Store = botsPlugin.local("profile-store", {
	version: 1,
	params: {},
	members: {
		rows: queries(obj({ data: BotProfile }), { one: obj({ profile: ProfileId }) }),
		create: method(
			obj({
				profile: ProfileId,
				owner: PersonId,
				shape: oneOf(...SHAPES),
				color: oneOf(...COLORS),
				about: str({ max: 600 }),
				openEdit: opt(bool()),
			}),
		),
		update: method(
			obj({
				profile: ProfileId,
				caller: PersonId,
				shape: opt(oneOf(...SHAPES)),
				color: opt(oneOf(...COLORS)),
				about: opt(str({ max: 600 })),
			}),
			BotProfile,
		),
		setOpenEdit: method(obj({ profile: ProfileId, caller: PersonId, open: bool() }), BotProfile),
		clear: method(obj({ profile: ProfileId })),
	},
});

function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const table = self.table(Profiles);
		return {
			rows: self.queries(
				table,
				{ map: ({ data }) => ({ data }), reads: ["data"] },
				{ one: ({ profile }: { profile: ProfileId }) => query(Profiles).where((row) => eq(row.profile, profile)) },
			),
			create: ({ profile, owner, shape, color, about, openEdit }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(table, { profile })) === undefined)
						tx.put(table, { profile, data: { owner, openEdit: openEdit === true, shape, color, about } });
					return null;
				}, ctx),
			update: ({ profile, caller, shape, color, about }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(table, { profile });
					if (row === undefined) throw invalid("args", "bots: profile not found");
					const current = row.data;
					if (current.owner !== caller && !current.openEdit)
						throw forbidden("bots: only the bot's creator can edit this bot", {
							message: messages.message("ownerOnlyError"),
						});
					const next: BotProfile = {
						...current,
						shape: shape ?? current.shape,
						color: color ?? current.color,
						about: about ?? current.about,
					};
					tx.update(table, { profile }, { data: next });
					return next;
				}, ctx),
			setOpenEdit: ({ profile, caller, open }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(table, { profile });
					if (row === undefined) throw invalid("args", "bots: profile not found");
					const current = row.data;
					if (current.owner !== caller)
						throw forbidden("bots: only the bot's creator can change editing permissions", {
							message: messages.message("ownerOnlyPermissionError"),
						});
					const next: BotProfile = { ...current, openEdit: open };
					tx.update(table, { profile }, { data: next });
					return next;
				}, ctx),
			clear: ({ profile }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(table, { profile });
					return null;
				}, ctx),
		};
	});
}

function personOf(principal: { readonly kind: string; readonly person?: PersonId } | undefined): PersonId {
	if (principal?.kind !== "person" || principal.person === undefined)
		throw forbidden("bots: only a person may change a bot's profile", {
			message: messages.message("ownerOnlyError"),
		});
	return principal.person;
}

export function serveProfiles(host: FacetHost<PiRoamPrincipal>): void {
	serveStore(host);
	thingServer(host, ProfileKind, {
		implement: ({ thing, self }) => {
			const store = self.get(Store, {});
			const rows = self.liveQuery(store.rows.one, { profile: thing }, { first: 1 });
			return {
				profile: () => self.derive([rows], ([{ rows: found }]) => found[0]?.data ?? null),
				update: (change, ctx) => store.update({ profile: thing, caller: personOf(ctx.principal), ...change }, ctx),
				setOpenEdit: ({ open }, ctx) =>
					store.setOpenEdit({ profile: thing, caller: personOf(ctx.principal), open }, ctx),
			};
		},
		making: async ({ thing, input, by }, ctx) => {
			const owner = personOf(by);
			await (await ctx.get(Store, {})).create({ profile: thing, owner, ...input }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).clear({ profile: thing }, ctx);
		},
	});
}
