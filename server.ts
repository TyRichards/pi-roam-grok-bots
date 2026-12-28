// Serves the person's marks, the list of their bots (a bot is a session), and the bots' routines.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { BotAbout, BotLook, Bots, ChatText, IsBot, IsParking } from "./contract.ts";
import { serveRoutines } from "./routine-server.ts";
import { serveTasks } from "./tasks-server.ts";

export default defineFacet((host, self) => {
	serveMarks(host, [IsBot, BotAbout, BotLook, IsParking]);
	serveSelections(host, [Bots]);
	serveRoutines(host);
	serveTasks(host);
	self.contribute(Preferences, [ChatText]);
});
