// Serves the person's marks, the list of their bots (a bot is a session), and the bots' routines.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { serveCards } from "./card-server.ts";
import {
	BotAbout,
	BotLook,
	Bots,
	Cards,
	Carried,
	ChatText,
	IsBot,
	IsParking,
	SessionColor,
	Sessions,
} from "./contract.ts";
import { serveProfiles } from "./profile-server.ts";
import { serveRoutines } from "./routine-server.ts";
import { serveTasks } from "./tasks-server.ts";

export default defineFacet((host, self) => {
	serveMarks(host, [IsBot, BotAbout, BotLook, IsParking, Carried, SessionColor]);
	serveSelections(host, [Bots, Cards, Sessions]);
	serveRoutines(host);
	serveTasks(host);
	serveCards(host);
	serveProfiles(host);
	self.contribute(Preferences, [ChatText]);
});
