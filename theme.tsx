// The look's switch: while the plugin runs, the page's root carries `data-bots-look`, which every rule of look.module.css
// hangs on, and the dark scheme it is drawn for. Unmounted (the plugin turned off), both go and the page is Pi Roam's own.
import { useLayoutEffect } from "react";
import { movePhoneBreakpoint } from "./breakpoint.ts";
import "./look.module.css";

export function LookHold() {
	useLayoutEffect(movePhoneBreakpoint, []);
	useLayoutEffect(() => {
		const root = document.documentElement;
		let own = root.dataset.colorScheme;
		const dark = () => {
			// A theme writing its colours on the root (Omarchy's) also says light or dark: that is its to keep.
			if (root.style.getPropertyValue("--semantic-color-background-canvas") !== "") return;
			if (root.dataset.colorScheme === "dark") return;
			own = root.dataset.colorScheme;
			root.dataset.colorScheme = "dark";
		};
		root.dataset.botsLook = "";
		dark();
		// The theme preference writes the same attribute when it answers: remember its value, stay dark.
		const observer = new MutationObserver(dark);
		observer.observe(root, { attributeFilter: ["data-color-scheme", "style"] });
		return () => {
			observer.disconnect();
			delete root.dataset.botsLook;
			if (own === undefined) delete root.dataset.colorScheme;
			else root.dataset.colorScheme = own;
		};
	}, []);
	return null;
}
