// Serves the person's marks and the list of their bots. No tables and no worker code: a bot is a session.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { BotLook, Bots, ChatText, IsBot, IsParking } from "./contract.ts";

export default defineFacet((host, self) => {
	serveMarks(host, [IsBot, BotLook, IsParking]);
	serveSelections(host, [Bots]);
	self.contribute(Preferences, [ChatText]);
});
