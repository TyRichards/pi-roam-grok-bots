import assert from "node:assert/strict";
import { it } from "node:test";
import { STARTERS } from "../contract.ts";
import { type Bot, lookFrom, placed, sectionsOf } from "../marks.ts";

// Cast: only a row's id and name are read here.
const bots = STARTERS.map(({ name, look }) => ({ row: { row: name, name }, look }) as unknown as Bot);
const after = (moved: string, spot: Parameters<typeof placed>[2]) => {
	const changed = new Map(placed(bots, moved as never, spot).map((bot) => [bot.row.name, bot]));
	return bots.map((bot) => changed.get(bot.row.name) ?? bot).sort((a, b) => a.look.order - b.look.order);
};
const names = (list: readonly Bot[]) => list.map(({ row }) => row.name);

it("reads back a look, and a broken one as the plain look", () => {
	assert.deepEqual(lookFrom(JSON.stringify(STARTERS[0]!.look)), STARTERS[0]!.look);
	assert.equal(lookFrom("{").color, "gray");
	assert.equal(lookFrom('{"shape":"blob","color":"red"}').shape, "circle");
});

it("starts with Chief pinned and the rest under Managers", () => {
	assert.deepEqual(names(bots.filter(({ look }) => look.pinned)), ["Chief"]);
	assert.deepEqual(names(sectionsOf(bots).get("Managers")!), [
		"Tremolo",
		"Money",
		"Paradox",
		"Mission",
		"Ebay",
		"Family",
	]);
});

it("pins, unpins back into its section, moves to a new section and reorders", () => {
	const pinned = after("Money", { pinned: true });
	assert.deepEqual(names(pinned.filter(({ look }) => look.pinned)), ["Chief", "Money"]);
	assert.equal(pinned.find(({ row }) => row.name === "Money")!.look.section, "Managers");
	assert.deepEqual([...sectionsOf(after("Ebay", { pinned: false, section: "Shops" })).keys()], ["Managers", "Shops"]);
	assert.deepEqual(
		names(
			sectionsOf(after("Family", { pinned: false, section: "Managers", before: "Tremolo" as never })).get(
				"Managers",
			)!,
		),
		["Family", "Tremolo", "Money", "Paradox", "Mission", "Ebay"],
	);
	assert.deepEqual(placed(bots, "Family" as never, { pinned: false, before: "Family" as never }), []);
});
