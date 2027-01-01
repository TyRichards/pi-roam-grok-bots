// A bot's card on the server: the wishes for its look, numbered so each sidebar carries one out once.
import { arr, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Asked, CardKind } from "./contract.ts";
import { botsPlugin } from "./plugin.ts";

/** How many wishes a card keeps: the newest. */
const KEPT = 20;
const Wishes = botsPlugin.thingValue(CardKind, "card-wishes", { version: 1, schema: arr(Asked), empty: [] });

export function serveCards(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, CardKind, {
		values: [Wishes],
		implement: ({ thing, self }) => {
			const wishes = Wishes.at(self, thing);
			return {
				asked: () => wishes.value,
				ask: (wish, ctx) =>
					wishes.update((now) => [...now, { ...wish, n: (now.at(-1)?.n ?? 0) + 1 }].slice(-KEPT), ctx),
			};
		},
	});
}
