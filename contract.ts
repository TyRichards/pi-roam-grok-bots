// What a bot is: an ordinary session the person marked, with how it looks and where it stands in their sidebar. Marks
// are the person's own, so turning the plugin off leaves plain sessions, and turning it on again finds the bots.
import { bool, marked, oneOf, str } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { botsPlugin } from "./plugin.ts";

export const SHAPES = [
	"circle",
	"cloud",
	"square",
	"star",
	"clover",
	"heart",
	"flower",
	"drop",
	"pill",
	"triangle",
	"pentagon",
	"splash",
	"hexagon",
	"snowflake",
] as const;
export const COLORS = [
	"white",
	"brown",
	"red",
	"orange",
	"amber",
	"green",
	"teal",
	"blue",
	"violet",
	"pink",
	"gray",
] as const;

/**
 * How a bot looks and where it stands: `pinned` puts it in the grid at the top, and `section` names the list it is in
 * otherwise (kept while pinned, so unpinning puts it back). A section is there while a bot names it.
 */
export type Look = {
	readonly shape: (typeof SHAPES)[number];
	readonly color: (typeof COLORS)[number];
	readonly pinned: boolean;
	readonly section: string;
	readonly order: number;
	readonly chief: boolean;
};
export type Shape = Look["shape"];
export type Color = Look["color"];

/** Whether the person made this session one of their bots. */
export const IsBot = botsPlugin.mark("is-bot", bool(), false);
/** The section a bot is in unless told otherwise. */
export const MANAGERS = "Managers";
/** What a bot with no stored look has. */
export const PLAIN: Look = {
	shape: "circle",
	color: "gray",
	pinned: false,
	section: MANAGERS,
	order: 1000,
	chief: false,
};
/** The bot's look as JSON (a mark holds one plain value); `""`: none stored. Read with `lookFrom` (marks.ts). */
export const BotLook = botsPlugin.mark("look", str({ max: 400 }), "");

/** Every bot of the person below a workspace. The page orders them by their look. */
export const Bots = botsPlugin.selection("bots", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: marked(IsBot, true),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The bots "Create my bots" makes, each with blank instructions. */
export const STARTERS: readonly { readonly name: string; readonly look: Look }[] = [
	{ name: "Chief", look: { ...PLAIN, color: "white", pinned: true, order: 0, chief: true } },
	{ name: "Tremolo", look: { ...PLAIN, color: "amber", order: 1 } },
	{ name: "Money", look: { ...PLAIN, color: "brown", order: 2 } },
	{ name: "Paradox", look: { ...PLAIN, color: "teal", order: 3 } },
	{ name: "Mission", look: { ...PLAIN, color: "violet", order: 4 } },
	{ name: "Ebay", look: { ...PLAIN, color: "blue", order: 5 } },
	{ name: "Family", look: { ...PLAIN, color: "red", order: 6 } },
];

/** The project the person's switched-off model providers wait in (providers.tsx). */
export const IsParking = botsPlugin.mark("is-parking", bool(), false);

/** The chat's text sizes in px: 15 is Grok's, 16 Pi Roam's own. */
export const TEXT_SIZES = [14, 15, 16, 18] as const;
export const ChatText = botsPlugin.preference<(typeof TEXT_SIZES)[number]>("chat-text", {
	version: 1,
	schema: oneOf(...TEXT_SIZES),
	default: 15,
});

/** The page event asking the roster for its "New bot" sheet. */
export const NEW_BOT = "trr.bots.new";

/** The page event asking the roster to edit the bot whose session is its `detail`. */
export const EDIT_BOT = "trr.bots.edit";
