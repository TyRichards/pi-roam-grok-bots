// The page: the bots' sidebar and foot in the coding app's place, and the look over every page. All of it is
// contributions, so turning the plugin off gives Pi Roam's own back.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, PiSettings, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { TitleBarView } from "@earendil-works/pi-roam/v1/web/chrome";
import {
	CodingRailActions,
	CodingScreenTitle,
	RailFootView,
	RailView,
	SessionStripView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { AnswerFoot, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { ActionsKind, CardKind, ProfileKind, RoutineKind, TasksKind } from "./contract.ts";
import { DOWNLOAD_CARD, DOWNLOAD_TOOL } from "./download.tsx";
import { DrawerPushHold } from "./drawer-push.ts";
import { Foot } from "./foot.tsx";
import { MarkdownBoxHold } from "./markdown-box.ts";
import { mentionsPage } from "./mentions-web.tsx";
import { MessageBoxHold } from "./message-box.ts";
import { messages } from "./messages.ts";
import { Bar, ScreenTitle, Views } from "./phone.tsx";
import { botsPlugin } from "./plugin.ts";
import { ProviderSwitches } from "./providers.tsx";
import { BotAnswerFoot, ReplyHold } from "./reply-actions.tsx";
import { Roster } from "./roster.tsx";
import { ClockIcon, RoutineMake } from "./routines.tsx";
import { sessionColorAction } from "./session-colors.tsx";
import { TasksIcon } from "./tasks.tsx";
import { ChatTextHold, chatTextView } from "./text-size.tsx";
import { LookHold } from "./theme.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(RailView, Roster, { replaces: true }),
		componentOf(RailFootView, Foot, { replaces: true }),
		componentOf(TitleBarView, Bar, { replaces: true }),
		componentOf(CodingScreenTitle, ScreenTitle, { replaces: true }),
		componentOf(SessionStripView, Views, { replaces: true }),
		componentOf(AnswerFoot, BotAnswerFoot, { replaces: true }),
	]);
	self.contribute(PiSettings, [
		{ slot: "things", part: botsPlugin.id("providers"), order: 10, component: ProviderSwitches },
	]);
	self.contribute(CodingRailActions, [sessionColorAction]);
	thingPage(self, TasksKind, { title: messages.message("tasks"), icon: TasksIcon, views: [] });
	thingPage(self, ActionsKind, { title: messages.message("actions"), icon: TasksIcon, views: [] });
	thingPage(self, CardKind, { title: messages.message("card"), icon: TasksIcon, views: [] });
	thingPage(self, ProfileKind, { title: messages.message("profile"), icon: TasksIcon, views: [] });
	thingPage(self, RoutineKind, {
		title: messages.message("routine"),
		icon: ClockIcon,
		views: [],
		make: { component: RoutineMake },
	});
	toolCard(self, DOWNLOAD_TOOL, DOWNLOAD_CARD);
	pageHold(self, LookHold);
	pageHold(self, ChatTextHold);
	pageHold(self, MarkdownBoxHold);
	pageHold(self, MessageBoxHold);
	pageHold(self, ReplyHold);
	pageHold(self, DrawerPushHold);
	preferenceView(self, chatTextView);
	mentionsPage(self);
	self.contribute(Translations, [
		...messages.translations,
		{ namespace: "pi.coding", locale: "en", override: true, messages: { app: "Xammis" } },
		{ namespace: "pi.home", locale: "en", override: true, messages: { coding: "Xammis" } },
	]);
});
