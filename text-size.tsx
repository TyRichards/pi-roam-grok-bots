// The chat's text size, the person's own choice in their settings (Preferences, Bots). Only the messages and the
// composer take it; the page's own Bigger text and Smaller text (Ctrl + and Ctrl −) still scale everything on top.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	type preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useLayoutEffect } from "react";
import { ChatText, TEXT_SIZES } from "./contract.ts";
import { messages } from "./messages.ts";

export const chatTextView: Parameters<typeof preferenceView>[1] = {
	preference: ChatText,
	title: messages.message("chatText"),
	group: messages.message("sidebar"),
	description: messages.message("chatTextHint"),
	component: ChatTextPicker,
};

function ChatTextPicker(named: PreferenceControlProps) {
	const [size, set] = usePreference(ChatText);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-bots-text-choice": "" }}
			onPick={set}
			options={TEXT_SIZES.map((each) => ({ value: each, label: t("chatTextSize", each) }))}
			value={size}
			{...named}
		/>
	);
}

/** The size on the page's root, where look.module.css reads it. */
export function ChatTextHold() {
	const [size] = usePreference(ChatText);
	useLayoutEffect(() => {
		const root = document.documentElement;
		root.dataset.botsText = String(size);
		return () => {
			delete root.dataset.botsText;
		};
	}, [size]);
	return null;
}
