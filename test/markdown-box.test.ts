// Markdown drawn in the message box as it is typed, with real keys, on a throwaway Pi.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SHOTS = process.env.BOTS_SHOTS;
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;
let copy: string;
let page: Awaited<ReturnType<typeof openPage>>;

before(async () => {
	copy = join(await mkdtemp(join(tmpdir(), "bots-")), "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it makes sessions with workers",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Ty" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				await testModelProvider(server, { workspace: pi, by: me, script: ["Done."] }, ctx);
				return me;
			},
		},
		context,
	);
});
after(async () => {
	await page?.close(context);
	await rm(join(copy, ".."), { recursive: true, force: true });
});

const CODES: Record<string, number> = {
	Backspace: 8,
	Enter: 13,
	End: 35,
	Home: 36,
	ArrowLeft: 37,
	ArrowUp: 38,
	ArrowRight: 39,
	ArrowDown: 40,
	Delete: 46,
};
const [CTRL, SHIFT] = [2, 8];

it("draws bullets, numbers, quotes and headlines while the text stays Markdown", { timeout: 110_000 }, async () => {
	const { browser } = page;
	const press = async (key: string, modifiers = 0) => {
		const typed = key.length === 1 && modifiers !== CTRL;
		const text = key === "Enter" ? "\r" : typed ? key : undefined;
		const code = CODES[key] ?? (/\w/.test(key) ? key.toUpperCase().charCodeAt(0) : 0);
		const event = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, modifiers };
		const at = { ...event, windowsVirtualKeyCode: code };
		await browser.call("Input.dispatchKeyEvent", {
			type: text === undefined ? "rawKeyDown" : "keyDown",
			text,
			...at,
		});
		await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...at });
		await browser.evaluate("new Promise((done) => setTimeout(done, 25))");
	};
	const type = async (text: string) => {
		for (const key of text) await (key === "\n" ? press("Enter", SHIFT) : press(key));
	};
	const read = () => browser.evaluate<string>(`document.querySelector("[data-message]").textContent`);
	const kinds = () =>
		browser.evaluate<string[]>(
			`[...document.querySelectorAll("[data-message] [data-bots-line]")].map((line) => line.dataset.botsLine)`,
		);
	const clear = async () => {
		await press("a", CTRL);
		await press("Backspace");
		assert.equal(await read(), "");
	};
	const shot = async (name: string) => {
		if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/${name}.png`);
	};
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	await browser.click('[data-bot="Mission"] a');
	await browser.wait(`document.querySelector("[data-bot-pill]") && document.querySelector("[data-composer-send]")`);
	await browser.evaluate(`document.querySelector("[data-message]").focus()`);

	await type("- ");
	assert.deepEqual([await read(), await kinds()], ["- ", ["bullet"]], "a bullet at the space");
	await shot("k1-bullet");
	await type("a\nb\nc");
	assert.deepEqual([await read(), await kinds()], ["- a\n- b\n- c", ["bullet", "bullet", "bullet"]]);
	await type("\n\nthen");
	assert.equal(await read(), "- a\n- b\n- c\nthen", "a new line in an empty bullet ends the list");
	await type("\n1. one\ntwo\n\n> said\nmore\n\n## Head");
	const all = "- a\n- b\n- c\nthen\n1. one\n2. two\n> said\n> more\n## Head";
	assert.equal(await read(), all);
	assert.deepEqual(await kinds(), [
		...["bullet", "bullet", "bullet", "number", "number", "quote", "quote", "heading"],
	]);
	await type("\nplain");
	await shot("k2-all");
	// The text's place: the bullets' letters stand in a column, right of a plain line's.
	const lefts = await browser.evaluate<number[]>(
		`[...document.querySelectorAll('[data-bots-line="bullet"]')].map((line) => { const range = document.createRange(); range.setStart(line.firstChild, 2); range.setEnd(line.firstChild, 3); return Math.round(range.getBoundingClientRect().left - document.querySelector("[data-message]").getBoundingClientRect().left); })`,
	);
	assert.ok(
		lefts.every((left) => left === lefts[0] && left > 20),
		`${lefts}`,
	);

	// Edits at the lines' edges.
	await press("Home");
	await press("Backspace");
	assert.equal(await read(), `${all}plain`, "Backspace joins a plain line to the headline before");
	await type("!");
	assert.equal(await read(), `${all}!plain`, "the caret stayed between them");
	await press("Home");
	await type("X");
	assert.equal(await read(), `${all.replace("Head", "XHead")}!plain`, "Home stops after the mark");
	await press("ArrowLeft");
	await press("ArrowLeft");
	await type("Y");
	assert.ok((await read()).includes("> moreY\n## XHead"), "Left from the text's start goes to the line before");
	await press("Home");
	await press("Backspace");
	assert.ok((await read()).includes("> said\nmoreY\n## XHead"), "Backspace at the start takes the whole mark");
	for (const _ of [1, 2, 3]) await press("ArrowUp");
	await type("Z");
	assert.match(await read(), /1\. .*Z.*\n2\. two/, "Up moves by lines");
	await press("End");
	await press("Delete");
	assert.match(await read(), /1\. \w*2\. two/, "Delete joins the next line");
	for (let undo = 0; undo < 40 && (await read()) !== ""; undo++) await press("z", CTRL);
	assert.equal(await read(), "", "undone to nothing");
	for (let redo = 0; redo < 40; redo++) await press("z", CTRL | SHIFT);
	assert.match(await read(), /1\. \w*2\. two/, "and redone");

	await clear();
	assert.deepEqual(await kinds(), []);
	// Up and Down between plain and marked lines.
	await type("top\n- a\nb\n\nend");
	for (const [key, text] of [
		["ArrowUp", "b"],
		["ArrowUp", "a"],
		["ArrowUp", "top"],
		["ArrowDown", "a"],
		["ArrowDown", "b"],
		["ArrowDown", "end"],
	] as const) {
		await press(key);
		const line = await browser.evaluate<string>(`getSelection().anchorNode.textContent`);
		assert.equal(line.replace("- ", "").trim(), text, key);
	}
	await clear();
	// A paste is drawn too, code in it is not.
	await browser.call("Input.insertText", { text: "- one" });
	assert.deepEqual(await kinds(), ["bullet"]);
	await clear();
	// A mention's chip in a bullet: the text around it keeps its places, and Select all takes it.
	await type("- a\n@Mone");
	await browser.wait(`document.querySelector('[role="option"][data-highlighted]') !== null`);
	await shot("k5-mention");
	await press("Enter");
	await browser.wait(`document.querySelector("[data-message] [data-chip-id]") !== null`);
	await type(" yes\nlast");
	await shot("k6-chip");
	const words = () =>
		browser.evaluate<string>(
			`(() => { const copy = document.querySelector("[data-message]").cloneNode(true); for (const chip of copy.querySelectorAll("[data-chip-id]")) chip.replaceWith("@"); return copy.textContent.replaceAll("\\u200b", "").replace(/ +/g, " "); })()`,
		);
	assert.deepEqual([await words(), await kinds()], ["- a\n- @ yes\n- last", ["bullet", "bullet", "bullet"]]);
	await press("ArrowUp");
	await press("End");
	await type("!");
	await press("Home");
	await type("?");
	assert.equal(await words(), "- a\n- ?@ yes!\n- last");
	await clear();
	const long = "words that go on and on past the end of the row so that this bullet needs a second line at any width ";
	await browser.call("Input.insertText", { text: `- ${long}${long}` });
	await shot("k3-wrapped");
	await clear();
	// Sent as typed.
	await type("- a\nb");
	await press("Enter");
	await browser.wait(`document.querySelector('[data-transcript-answer="final"]') !== null`);
	assert.deepEqual([await read(), await kinds()], ["", []]);
	assert.ok(
		await browser.evaluate(`document.querySelector("[data-transcript-scroller]").textContent.includes("- a\\n- b")`),
	);
	await shot("k4-sent");
	assert.deepEqual(browser.errors, []);
});
