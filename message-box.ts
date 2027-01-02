// The message box's two forms: one slim row while its text fits on a line between the buttons, else the text at full
// width with the buttons in a row below it. CSS can't ask how many lines a text takes, so this asks for each box as its
// text or its width changes, before the page paints, and says it with `data-bots-tall` (look.module.css).
import { useLayoutEffect } from "react";

const TALL = "data-bots-tall";
/** Narrower than any letter's average: a text of more letters than fit at this width isn't tried on one line. */
const NARROWEST = 3;

/** Whether the text of `prompt` takes more than one line in the slim row, which its box is in now. */
function wraps(prompt: HTMLElement): boolean {
	const { lineHeight, paddingBlockStart, paddingBlockEnd } = getComputedStyle(prompt);
	const line = Number.parseFloat(lineHeight);
	const text = prompt.scrollHeight - Number.parseFloat(paddingBlockStart) - Number.parseFloat(paddingBlockEnd);
	return text > line * 1.5;
}

export function MessageBoxHold() {
	useLayoutEffect(() => {
		/** What each box was last measured for. */
		const known = new Map<HTMLElement, string>();
		const measure = (field: HTMLElement) => {
			if (field.hasAttribute("data-bots-replying")) {
				known.delete(field);
				return field.setAttribute(TALL, "");
			}
			const prompt = field.querySelector<HTMLElement>("[data-message]");
			if (prompt === null) return;
			const width = field.clientWidth;
			const asked = `${width} ${prompt.innerHTML}`;
			if (width === 0 || known.get(field) === asked) return;
			known.set(field, asked);
			const length = prompt.textContent?.length ?? 0;
			if (length * NARROWEST > width) return field.setAttribute(TALL, "");
			field.removeAttribute(TALL);
			if (!prompt.hasAttribute("data-empty") && wraps(prompt)) field.setAttribute(TALL, "");
		};
		const sizes = new ResizeObserver((entries) => {
			for (const { target } of entries) if (target instanceof HTMLElement) measure(target);
		});
		const look = () => {
			for (const field of known.keys())
				if (!field.isConnected) {
					sizes.unobserve(field);
					known.delete(field);
				}
			for (const field of document.querySelectorAll<HTMLElement>("[data-composer-field]")) {
				if (!known.has(field)) sizes.observe(field);
				measure(field);
			}
		};
		look();
		const changes = new MutationObserver(look);
		changes.observe(document.body, { childList: true, characterData: true, subtree: true });
		// Another text size fits another length.
		const again = new MutationObserver(() => {
			known.clear();
			look();
		});
		again.observe(document.documentElement, { attributeFilter: ["data-bots-text"] });
		return () => {
			changes.disconnect();
			again.disconnect();
			sizes.disconnect();
			for (const field of document.querySelectorAll(`[${TALL}]`)) field.removeAttribute(TALL);
		};
	}, []);
	return null;
}
