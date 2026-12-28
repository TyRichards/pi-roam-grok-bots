// A bot's answers in its avatar's colour. Which chats are bots' is the person's own marks, so the rules are made here from
// the list of bots; every other chat keeps the bubbles of look.module.css.
import { useMemo } from "react";
import type { Color } from "./contract.ts";
import type { Bot } from "./marks.ts";
import { FILLS } from "./shapes.ts";
import { useSheetOf } from "./sheet.ts";

const DARK = "#111111";
const LIGHT = "#ffffff";

function luminance(color: string): number {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of two `#rrggbb` colours, 1 to 21. */
export function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)];
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The text's colour on a bubble of `color`: dark or light, whichever reads better. */
export function inkOn(color: Color): string {
	const fill = FILLS[color];
	return contrast(fill, DARK) >= contrast(fill, LIGHT) ? DARK : LIGHT;
}

/** The page's own colours that a bubble's inside takes from its ink, and those a block of code in it takes back. */
const FULL = ["text-primary", "text-link", "text-code", "text-mention", "icon-primary", "focus-ring"];
const QUIET = ["text-secondary", "icon-secondary"];
const LINES = ["border-primary", "border-secondary", "border-edge"];
const SOFT = ["background-surface", "background-fill-secondary", "background-fill-ghost-neutral-hover"];
const ALL = ["background-canvas", ...FULL, ...QUIET, ...LINES, ...SOFT];
const set = (names: readonly string[], value: (name: string) => string) =>
	names.map((name) => `--semantic-color-${name}: ${value(name)};`).join(" ");
const mixed = (share: number) => `color-mix(in srgb, var(--bots-ink) ${share}%, transparent)`;

/** The style rules colouring the answers of `bots`. */
export function bubbleRules(bots: readonly Bot[]): string {
	if (bots.length === 0) return "";
	const chat = ({ row }: Bot) => `[data-coding-session="${row.row}"]`;
	const chats = `:root[data-bots-look] :is(${bots.map(chat).join(", ")})`;
	const inside = [
		set(["background-canvas"], () => "var(--bots-bubble)"),
		set(FULL, () => "var(--bots-ink)"),
		set(QUIET, () => mixed(86)),
		set(LINES, () => mixed(28)),
		set(SOFT, () => mixed(13)),
	].join(" ");
	return [
		...bots.map((bot) => {
			const { color } = bot.look;
			return `${chat(bot)} { --bots-bubble: ${FILLS[color]}; --bots-ink: ${inkOn(color)}; }`;
		}),
		`${chats} [data-transcript-scroller] { ${ALL.map((name) => `--bots-page-${name}: var(--semantic-color-${name});`).join(" ")} }`,
		`${chats} [data-transcript-answer] { ${inside} background: var(--bots-bubble); color: var(--bots-ink); }`,
		// Code keeps the colours it is highlighted in, on the page's own ground.
		`${chats} [data-transcript-answer] :is(pre, [data-code-snippet]) { ${set(ALL, (name) => `var(--bots-page-${name})`)} background-color: var(--bots-page-background-canvas); color: var(--bots-page-text-primary); }`,
	].join("\n");
}

/** Keeps the bubbles of `bots` in their colours while the caller shows. */
export function useBubbles(bots: readonly Bot[]): void {
	useSheetOf(useMemo(() => bubbleRules(bots), [bots]));
}
