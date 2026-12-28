// Serves the person's marks and the list of their bots. No tables and no worker code: a bot is a session.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { BotLook, Bots, IsBot, IsParking } from "./contract.ts";

export default defineFacet((host) => {
	serveMarks(host, [IsBot, BotLook, IsParking]);
	serveSelections(host, [Bots]);
});
