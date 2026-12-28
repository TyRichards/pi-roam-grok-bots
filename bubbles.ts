// A bot's answers in its avatar's colour. Which chats are bots' is the person's own marks, so the rules are made here from
// the list of bots; every other chat keeps the bubbles of look.module.css.
import { useMemo } from "react";
import type { Color } from "./contract.ts";
import type { Bot } from "./marks.ts";
import { FILLS } from "./shapes.ts";
import { useSheetOf } from "./sheet.ts";

/** The look's light text, and the least contrast it has on a bubble: a theme's own light text may be a little darker. */
export const LIGHT = "#f2f2f2";
export const READS = 3.5;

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

/** A bubble of `color`: the avatar's own, as much darker as light text on it needs; a white bot's is a plain grey. */
export function bubbleOf(color: Color): string {
	if (color === "white") return "#5c5c5c";
	const parts = [1, 3, 5].map((at) => Number.parseInt(FILLS[color].slice(at, at + 2), 16));
	for (let share = 1; ; share -= 0.01) {
		const bubble = `#${parts
			.map((part) =>
				Math.round(part * share)
					.toString(16)
					.padStart(2, "0"),
			)
			.join("")}`;
		if (contrast(bubble, LIGHT) >= READS) return bubble;
	}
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
		set(QUIET, () => mixed(90)),
		set(LINES, () => mixed(28)),
		set(SOFT, () => mixed(13)),
	].join(" ");
	return [
		...bots.map((bot) => {
			return `${chat(bot)} { --bots-bubble: ${bubbleOf(bot.look.color)}; }`;
		}),
		`${chats} [data-transcript-scroller] { ${ALL.map((name) => `--bots-page-${name}: var(--semantic-color-${name});`).join(" ")} --bots-ink: var(--bots-page-text-primary); }`,
		`:root[data-bots-look][data-color-scheme="light"] [data-transcript-scroller][data-transcript-scroller] { --bots-ink: ${LIGHT}; }`,
		`${chats} [data-transcript-answer] { ${inside} background: var(--bots-bubble); color: var(--bots-ink); }`,
		// Code keeps the colours it is highlighted in, on the page's own ground.
		`${chats} [data-transcript-answer] :is(pre, [data-code-snippet]) { ${set(ALL, (name) => `var(--bots-page-${name})`)} background-color: var(--bots-page-background-canvas); color: var(--bots-page-text-primary); }`,
	].join("\n");
}

/** Keeps the bubbles of `bots` in their colours while the caller shows. */
export function useBubbles(bots: readonly Bot[]): void {
	useSheetOf(useMemo(() => bubbleRules(bots), [bots]));
}
