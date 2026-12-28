import assert from "node:assert/strict";
import { it } from "node:test";
import { STARTERS } from "../contract.ts";
import { type Bot, following, lookFrom, placed, placedSection, sectionsOf } from "../marks.ts";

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

it("moves sections, and never by moving a bot", () => {
	const apply = (list: readonly Bot[], changed: readonly Bot[]) => {
		const by = new Map(changed.map((bot) => [bot.row.name, bot]));
		return list.map((bot) => by.get(bot.row.name) ?? bot).sort((a, b) => a.look.order - b.look.order);
	};
	const order = (list: readonly Bot[]) => [...sectionsOf(list)].map(([name, inside]) => [name, names(inside)]);
	// Interleaved, as moves of an older version left them.
	const mixed = bots.map((bot) =>
		["Money", "Mission"].includes(bot.row.name) ? { ...bot, look: { ...bot.look, section: "Workers" } } : bot,
	);
	const managers = ["Tremolo", "Paradox", "Ebay", "Family"];
	const workers = ["Money", "Mission"];
	const swapped = apply(mixed, placedSection(mixed, "Workers", "Managers"));
	assert.deepEqual(order(swapped), [
		["Workers", workers],
		["Managers", managers],
	]);
	assert.deepEqual(names(swapped.filter(({ look }) => look.pinned)), ["Chief"]);
	assert.deepEqual(order(apply(swapped, placedSection(swapped, "Workers", undefined))), [
		["Managers", managers],
		["Workers", workers],
	]);
	assert.deepEqual(placedSection(mixed, "Workers", "Workers"), []);
	// The first bot of the first section goes last in it: the sections stay.
	const last = apply(mixed, placed(mixed, "Tremolo" as never, { pinned: false, section: "Managers" }));
	assert.deepEqual(order(last), [
		["Managers", ["Paradox", "Ebay", "Family", "Tremolo"]],
		["Workers", workers],
	]);
	const paradox = mixed.find(({ row }) => row.name === "Paradox")!;
	assert.equal(following(mixed, paradox, "Tremolo" as never), "Ebay");
	assert.equal(following(mixed, paradox, "Ebay" as never), "Family");
	assert.equal(following(mixed, mixed.find(({ row }) => row.name === "Family")!, "Ebay" as never), undefined);
});
