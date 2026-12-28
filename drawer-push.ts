// On a phone the drawer pushes the chat aside instead of covering it: whatever moves the drawer (its button, a finger,
// Back), the page keeps its rounded edge at the drawer's. Read off the drawer frame by frame while it moves, and only then.
import { useLayoutEffect } from "react";

const DRAWER = "[data-coding-drawer-kept]";
/** Frames without a move before it is taken to stand still. */
const STILL = 6;

/** What slides: the whole page, bar and all; under a host's own bar, which stays, the app's main area. */
function pageOf(): HTMLElement | null {
	const main = document.querySelector<HTMLElement>('[data-coding-app="phone"] > main');
	if (main === null || document.querySelector("[data-shared-phone-bar]") !== null) return main;
	let page: HTMLElement = main;
	while (page.parentElement !== null && page.parentElement !== document.body) page = page.parentElement;
	return page;
}

export function DrawerPushHold() {
	useLayoutEffect(() => {
		let moved: HTMLElement | null = null;
		let shift = 0;
		let frame = 0;
		let still = 0;
		const put = (page: HTMLElement | null, next: number) => {
			if (moved !== null && (page !== moved || next === 0)) {
				moved.style.removeProperty("translate");
				moved.removeAttribute("data-bots-pushed");
				moved = null;
			}
			shift = next;
			document.documentElement.toggleAttribute("data-bots-drawer", next > 0);
			if (page === null || next === 0) return;
			moved = page;
			page.style.setProperty("translate", `${next}px 0`);
			page.setAttribute("data-bots-pushed", "");
		};
		const follow = () => {
			frame = 0;
			const drawer = document.querySelector<HTMLElement>(DRAWER);
			const edge =
				drawer === null || drawer.hidden
					? 0
					: Math.max(0, Math.round(drawer.getBoundingClientRect().right * 2) / 2);
			const page = edge === 0 ? null : pageOf();
			still = edge === shift && page === moved ? still + 1 : 0;
			if (still === 0) put(page, edge);
			if (still < STILL) frame = requestAnimationFrame(follow);
		};
		const wake = () => {
			still = 0;
			if (frame === 0) frame = requestAnimationFrame(follow);
		};
		// Its opening, its closing and every step of a swipe are attributes of the drawer, which its portal may bring at any
		// time: the changes of body's children, a level down too, are watched for it, and the start of its own slide.
		const steps = new MutationObserver(wake);
		let watched: Element | null = null;
		const find = () => {
			const drawer = document.querySelector(DRAWER);
			if (drawer === watched) return;
			watched = drawer;
			steps.disconnect();
			if (drawer !== null) steps.observe(drawer, { attributes: true });
			wake();
		};
		const again = () => {
			find();
			wake();
		};
		const slides = (event: Event) => {
			if (event.target instanceof Element && event.target.matches(DRAWER)) again();
		};
		const events = ["resize", "pointerdown", "touchmove"] as const;
		for (const type of events) window.addEventListener(type, again, { passive: true });
		document.addEventListener("transitionrun", slides);
		const come = new MutationObserver(find);
		come.observe(document.body, { childList: true });
		find();
		return () => {
			for (const type of events) window.removeEventListener(type, again);
			document.removeEventListener("transitionrun", slides);
			come.disconnect();
			steps.disconnect();
			cancelAnimationFrame(frame);
			put(null, 0);
		};
	}, []);
	return null;
}
