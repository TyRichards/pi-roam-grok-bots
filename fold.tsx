// The sidebar's Collapse button, which also presses itself: below 40rem the sidebar folds to its faces, and opens again
// once there is room. One the person folded stays folded, and one they open in a small window stays open.

import { Sidebar } from "@earendil-works/elanor-react";
import { bool } from "@earendil-works/pi-roam/v1";
import { DockToRightIcon, plugin, slotOf, useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { messages } from "./messages.ts";

const ROOMY = "(width >= 40rem)";

/** Whether the window folded the sidebar, not the person: only then does more room open it. */
const Folded = plugin("trr.bots").pageSlot("folded-by-width", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

export function Fold({ collapsed }: { readonly collapsed: boolean }) {
	const { t } = useMessages(messages);
	const button = useRef<HTMLButtonElement>(null);
	const roomy = useSyncExternalStore(watchRoom, () => matchMedia(ROOMY).matches);
	const slot = slotOf(useHost(), Folded);
	// What the person left folded is known a moment after the first paint: nothing is pressed before.
	const ready = useSyncExternalStore(slot.subscribe, slot.ready);
	const [folded, setFolded] = usePageSlot(Folded);
	const now = useRef({ collapsed, folded });
	const before = now.current.collapsed;
	now.current = { collapsed, folded };
	useLayoutEffect(() => {
		if (before && !collapsed) setFolded(false);
	}, [before, collapsed, setFolded]);
	useLayoutEffect(() => {
		if (!ready) return;
		const { collapsed: closed, folded: byWidth } = now.current;
		if (!roomy && !closed) {
			setFolded(true);
			button.current?.click();
		} else if (roomy && byWidth) {
			setFolded(false);
			if (closed) button.current?.click();
		}
	}, [ready, roomy, setFolded]);
	return (
		<Sidebar.Trigger aria-label={t(collapsed ? "expand" : "collapse")} ref={button}>
			<DockToRightIcon aria-hidden="true" />
		</Sidebar.Trigger>
	);
}

function watchRoom(changed: () => void): () => void {
	const list = matchMedia(ROOMY);
	list.addEventListener("change", changed);
	return () => list.removeEventListener("change", changed);
}
