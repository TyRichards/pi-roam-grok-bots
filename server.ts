// Serves the person's marks, the list of their bots (a bot is a session), and the bots' routines.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { serveActions } from "./actions-server.ts";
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
	ProfileAdopted,
	Profiles,
	SessionColor,
	Sessions,
} from "./contract.ts";
import { serveProfiles } from "./profile-server.ts";
import { serveRoutines } from "./routine-server.ts";
import { serveTasks } from "./tasks-server.ts";

export default defineFacet((host, self) => {
	serveMarks(host, [IsBot, BotAbout, BotLook, IsParking, Carried, SessionColor, ProfileAdopted]);
	serveSelections(host, [Bots, Cards, Sessions, Profiles]);
	serveRoutines(host);
	serveTasks(host);
	serveActions(host);
	serveCards(host);
	serveProfiles(host);
	self.contribute(Preferences, [ChatText]);
});
