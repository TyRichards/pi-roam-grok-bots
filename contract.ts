// What a bot is: an ordinary session the person marked, with how it looks and where it stands in their sidebar. Marks
// are the person's own, so turning the plugin off leaves plain sessions, and turning it on again finds the bots.
import {
	arr,
	bool,
	EpochMs,
	editor,
	type IdOf,
	int,
	lit,
	marked,
	method,
	nul,
	obj,
	oneOf,
	opt,
	PersonId,
	SessionId,
	type Static,
	str,
	type ThingId,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { botsPlugin } from "./plugin.ts";

export const SHAPES = [
	"circle",
	"cloud",
	"square",
	"star",
	"quad",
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

/** A non-bot session's sidebar square color (`""`: default gray). */
export const SessionColor = botsPlugin.mark("session-color", oneOf("", ...COLORS), "");

/** Every bot of the person below a workspace. The page orders them by their look. */
export const Bots = botsPlugin.selection("bots", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: marked(IsBot, true),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** Every non-bot session below a workspace, with its color mark and live status. */
export const Sessions = botsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: marked(IsBot, false),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The page event opening the color picker for a regular session in the sidebar. */
export const SESSION_COLOR_PICK = "trr.bots.session-color";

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

/** What the person says a bot is for, shown in its panel. A note to themselves: the agent never reads it. */
export const BotAbout = botsPlugin.mark("about", str({ max: 600 }), "");

/** The page event showing or hiding the open bot's panel. */
export const BOT_PANEL = "trr.bots.panel";

/** When a routine runs, by the clock of `timeZone`: on `days` (0: Sunday) at `minute` of the day, or every hour. */
export const Plan = union([
	obj({
		kind: lit("days"),
		days: arr(int({ min: 0, max: 6 }), { max: 7 }),
		minute: int({ min: 0, max: 1439 }),
		timeZone: str({ min: 1, max: 100 }),
	}),
	obj({ kind: lit("hourly"), minute: int({ min: 0, max: 59 }), timeZone: str({ min: 1, max: 100 }) }),
]);
export type Plan = Static<typeof Plan>;

const Prompt = str({ min: 1, max: 20_000 });

/** How a routine stands: its next time (0: off), its last run (0: none) and what went wrong with it (`""`: nothing). */
export const RoutineStatus = obj({ nextAt: EpochMs, lastAt: EpochMs, error: str() });

/** A prompt sent to the bot whose session it lives in, at the times of its plan, while whoever set it may write there. */
export const RoutineKind = botsPlugin.thing("routine", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	input: obj({ plan: Plan, prompt: Prompt }),
	state: { plan: Plan, prompt: str(), enabled: bool(), status: RoutineStatus },
	methods: {
		change: method(obj({ plan: Plan, prompt: Prompt })),
		switchOn: method(obj({ on: bool() })),
		/** Sends its prompt now, whether it is on or off. */
		runNow: method(),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["plan", "prompt", "enabled", "status"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "change", "switchOn", "runNow"],
			atLeast: editor,
		},
	},
});
export type RoutineId = IdOf<typeof RoutineKind>;
export const RoutineId = str<RoutineId>();

const TaskTitle = str({ min: 1, max: 200, pattern: "\\S" });

/** How far a task is: `done` of `of` parts. */
export const TaskProgress = obj({ done: int({ min: 0, max: 1_000_000 }), of: int({ min: 1, max: 1_000_000 }) });
export type TaskProgress = Static<typeof TaskProgress>;

/** What a press on a task opens: a thing of this Pi, seen from `workspace`, or a web address. */
export const TaskLink = union([
	obj({ kind: lit("thing"), workspace: WorkspaceId, thing: str<ThingId>({ min: 1, max: 200 }) }),
	obj({ kind: lit("web"), url: str({ max: 2_000, pattern: "^https?://\\S+$" }) }),
]);
export type TaskLink = Static<typeof TaskLink>;

export const Task = obj({
	task: str({ min: 1, max: 60 }),
	title: str(),
	done: bool(),
	progress: union([TaskProgress, nul()]),
	link: union([TaskLink, nul()]),
});
export type Task = Static<typeof Task>;

/** The most tasks a list holds: big ones, for a person to see at a glance. */
export const TASKS_MAX = 100;

/** A bot's tasks, in the chat it lives in: made with the first one. People and the bot's own agent write in it. */
export const TasksKind = botsPlugin.thing("tasks", {
	version: 1,
	make: { atLeast: editor },
	/** `first`: the title of the task it starts with. */
	input: obj({ first: opt(TaskTitle) }),
	state: { tasks: arr(Task) },
	methods: {
		add: method(obj({ title: TaskTitle, progress: opt(TaskProgress), link: opt(TaskLink) }), Task),
		/** Changes what is given; `null` takes the progress or the link away. */
		update: method(
			obj({
				task: str({ max: 60 }),
				title: opt(TaskTitle),
				done: opt(bool()),
				progress: opt(union([TaskProgress, nul()])),
				link: opt(union([TaskLink, nul()])),
			}),
			Task,
		),
		/** Puts a task before another, or last. */
		move: method(obj({ task: str({ max: 60 }), before: union([str({ max: 60 }), nul()]) })),
		remove: method(obj({ task: str({ max: 60 }) })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["tasks"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "add", "update"], atLeast: editor },
		arrange: {
			label: messages.message("tickArrange"),
			for: "people",
			gives: ["write", "move", "remove"],
			atLeast: editor,
		},
	},
});
export type TasksId = IdOf<typeof TasksKind>;
export const TasksId = str<TasksId>();

/** What an agent asks for a bot's look: what is left out stays as the person has it. */
const wish = {
	shape: opt(oneOf(...SHAPES)),
	color: opt(oneOf(...COLORS)),
	section: opt(str({ min: 1, max: 60, pattern: "\\S" })),
	pinned: opt(bool()),
	about: opt(str({ max: 600 })),
};
export const Wish = obj(wish);
export type Wish = Static<typeof Wish>;
/** A wish with its number in its card, from 1 on. */
export const Asked = obj({ n: int({ min: 1 }), ...wish });
export type Asked = Static<typeof Asked>;

/**
 * What agents asked for the look of the bot whose session it lives in. Marks are the person's alone, so an agent can
 * only ask: the person's sidebar makes the session a bot and writes the look as them (cards.tsx), each wish once.
 */
export const CardKind = botsPlugin.thing("card", {
	version: 1,
	make: { atLeast: editor },
	input: obj({}),
	state: { asked: arr(Asked) },
	methods: { ask: method(Wish) },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["asked"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "ask"], atLeast: editor },
	},
});

export type CardId = IdOf<typeof CardKind>;

/** The last wish of a card the person's sidebar has carried out. */
export const Carried = botsPlugin.mark("card-carried", int({ min: 0 }), 0, { rises: true });

/** Every card below a workspace, the sessions' own too. */
export const Cards = botsPlugin.selection("cards", {
	kinds: [CardKind],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "asc" }],
});

/** What a bot or cross-project session mention names: its session workspace id. */
export const MentionSessionSubject = obj({ session: SessionId });
export type MentionSessionSubject = Static<typeof MentionSessionSubject>;

/** Mentioning a bot anywhere in Pi Roam (`@Chief`, `@Dev`). */
export const BotMention = defineMentionType(botsPlugin.id("bot"), MentionSessionSubject);

/** Mentioning any non-bot session outside the current workspace (`@Site Migration`). */
export const ProjectSessionMention = defineMentionType(botsPlugin.id("session"), MentionSessionSubject);

/** Canonical shared profile of a bot: its creator (`owner`), whether others may edit it, and its avatar + description. */
export const BotProfile = obj({
	owner: PersonId,
	openEdit: bool(),
	shape: oneOf(...SHAPES),
	color: oneOf(...COLORS),
	about: str({ max: 600 }),
});
export type BotProfile = Static<typeof BotProfile>;

/**
 * A bot's shared profile, living in its session. Only the original creator (`owner`) may edit name, avatar,
 * description and instructions unless they turn on `openEdit`.
 */
export const ProfileKind = botsPlugin.thing("profile", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	input: obj({
		shape: oneOf(...SHAPES),
		color: oneOf(...COLORS),
		about: str({ max: 600 }),
		openEdit: opt(bool()),
	}),
	state: { profile: union([BotProfile, nul()]) },
	methods: {
		update: method(
			obj({
				shape: opt(oneOf(...SHAPES)),
				color: opt(oneOf(...COLORS)),
				about: opt(str({ max: 600 })),
			}),
			BotProfile,
		),
		setOpenEdit: method(obj({ open: bool() }), BotProfile),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["profile"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "update", "setOpenEdit"],
			atLeast: editor,
		},
	},
});
export type ProfileId = IdOf<typeof ProfileKind>;
export const ProfileId = str<ProfileId>();

/** Whether this person's sidebar has already adopted a shared bot's profile into their bots list. */
export const ProfileAdopted = botsPlugin.mark("profile-adopted", bool(), false);

/** Every bot profile below a workspace, so invited users automatically see shared bots as bots. */
export const Profiles = botsPlugin.selection("profiles", {
	kinds: [ProfileKind],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "asc" }],
});

const ActionTitle = str({ min: 1, max: 60, pattern: "\\S" });
const ActionLabel = str({ min: 1, max: 60, pattern: "\\S" });
const ActionPrompt = str({ min: 1, max: 4_000, pattern: "\\S" });

/** Input for creating or replacing a bot's sidebar quick-action button. */
export const ActionInput = obj({ label: ActionLabel, prompt: ActionPrompt });
export type ActionInput = Static<typeof ActionInput>;

/** A clickable quick-action button in a bot's sidebar panel that sends `prompt` into the bot's chat. */
export const QuickAction = obj({ id: str({ min: 1, max: 60 }), label: ActionLabel, prompt: ActionPrompt });
export type QuickAction = Static<typeof QuickAction>;

/** The most quick-action buttons a bot's panel holds. */
export const ACTIONS_MAX = 12;

/** A bot's sidebar quick-action buttons, shown above Tasks in its panel. */
export const ActionsKind = botsPlugin.thing("actions", {
	version: 1,
	make: { atLeast: editor },
	input: obj({ title: opt(ActionTitle), actions: opt(arr(ActionInput, { max: ACTIONS_MAX })) }),
	state: { title: str(), actions: arr(QuickAction) },
	methods: {
		set: method(obj({ title: opt(ActionTitle), actions: arr(ActionInput, { max: ACTIONS_MAX }) }), arr(QuickAction)),
		trigger: method(obj({ id: str({ min: 1, max: 60 }) })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["title", "actions"], atLeast: viewer },
		run: { label: messages.message("tickRun"), for: "people", gives: ["read", "trigger"], atLeast: editor },
		write: { label: messages.message("tickWrite"), gives: ["read", "set"], atLeast: editor },
	},
});
export type ActionsId = IdOf<typeof ActionsKind>;
export const ActionsId = str<ActionsId>();
