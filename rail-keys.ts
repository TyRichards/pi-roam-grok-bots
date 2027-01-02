// Alt+ArrowUp / Alt+ArrowDown steps through every visible bot and chat session in the sidebar, top to bottom.
import { type RefObject, useEffect } from "react";

const LINKS = [
	"[data-bot] a[href]",
	"[data-bots-session] a[href]",
	'[data-bots-projects] [data-coding-item-of="session"] a[href]',
	'[data-bots-others] [data-coding-item-of="session"] a[href]',
	"[data-bots-others] [data-coding-pinned-item] a[href]",
].join(", ");

const SKIP_INSIDE = '[role="dialog"], [role="menu"], [role="listbox"], [data-terminal], .xterm';

/** The next index to open when stepping by `direction` (-1 up, +1 down) through `total` items; wraps around. */
export function nextRailIndex(current: number, total: number, direction: -1 | 1): number {
	if (total <= 0) return -1;
	if (current < 0) return direction === 1 ? 0 : total - 1;
	return (current + direction + total) % total;
}

/** Visible bot and chat links in `rail` in visual DOM order, deduplicated by href. */
function visibleLinks(rail: HTMLElement): HTMLAnchorElement[] {
	const seen = new Set<string>();
	const links: HTMLAnchorElement[] = [];
	for (const link of rail.querySelectorAll<HTMLAnchorElement>(LINKS)) {
		if (link.getClientRects().length === 0) continue;
		const href = link.getAttribute("href");
		if (href === null || seen.has(href)) continue;
		seen.add(href);
		links.push(link);
	}
	return links;
}

/** Listens for Alt+ArrowUp / Alt+ArrowDown to move through visible bots and sessions in `rail`. */
export function useRailKeys(rail: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
			if (event.target instanceof Element && event.target.closest(SKIP_INSIDE) !== null) return;
			const nav = rail.current;
			if (nav === null) return;
			const links = visibleLinks(nav);
			if (links.length === 0) return;
			const current = links.findIndex((link) => link.getAttribute("aria-current") === "page");
			const next = nextRailIndex(current, links.length, event.key === "ArrowDown" ? 1 : -1);
			const target = links[next];
			if (target === undefined) return;
			event.preventDefault();
			target.scrollIntoView({ block: "nearest" });
			target.click();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [rail]);
}
