// The message box empty, with one line and with more, on a throwaway Pi.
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
const ANSWER =
	"**It rebooted** (`up 0 min`), see [the log](https://example.com).\n\n> Quoted\n\n| Host | Up |\n| --- | --- |\n| web | yes |\n\n```ts\nconst up = true; // fine\n```\n\n- First\n- Second";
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
				const script = [ANSWER];
				await testModelProvider(server, { workspace: pi, by: me, script }, ctx);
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

it("is one slim row until the text needs a second line", { timeout: 110_000 }, async () => {
	const { browser } = page;
	const shot = async (name: string) => {
		await browser.evaluate("new Promise((done) => setTimeout(done, 400))");
		if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/${name}.png`);
	};
	type Box = { left: number; right: number; top: number; bottom: number; height: number };
	const box = (selector: string) =>
		browser.evaluate<Box>(
			`(() => { const { left, right, top, bottom, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { left, right, top, bottom, height }; })()`,
		);
	const [FIELD, TEXT, PLUS, SEND] = [
		"[data-composer-field]",
		"[data-message]",
		"[data-composer-attach]",
		"[data-composer-send]",
	];
	const type = (text: string) =>
		browser.evaluate(
			`(() => { document.querySelector("[data-message]").focus(); document.execCommand("insertText", false, ${JSON.stringify(text)}); })()`,
		);
	const clear = () =>
		browser.evaluate(
			`(() => { document.querySelector("[data-message]").focus(); document.execCommand("selectAll"); document.execCommand("delete"); })()`,
		);
	const slim = async (what: string) => {
		const [field, text, plus, send] = [await box(FIELD), await box(TEXT), await box(PLUS), await box(SEND)];
		assert.equal(field.height, 44, what);
		assert.ok(plus.right <= text.left && text.right <= send.left, `${what}: the text between the buttons`);
		assert.deepEqual([plus.left - field.left, field.right - send.right, plus.top - field.top], [8, 8, 8], what);
		assert.deepEqual([plus.height, send.height], [28, 28], what);
	};
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	await browser.click('[data-bot="Mission"] a');
	await browser.wait(`document.querySelector("[data-bot-pill]") && document.querySelector("[data-composer-send]")`);
	await shot("m1-empty");
	await slim("empty");
	assert.equal(
		await browser.evaluate(`getComputedStyle(document.querySelector("[data-message]"), "::before").content`),
		'"Message Mission"',
	);
	await type("Here is a one line message, look at the placeholder too");
	await shot("m2-one");
	await slim("one line");
	// A line longer than the row between the buttons.
	await type(" and on it goes with more words than the row between the two buttons has any room for at all");
	await browser.wait(`document.querySelector("[data-bots-tall]") !== null`);
	await shot("m3-wrapped");
	const [field, text, plus, send] = [await box(FIELD), await box(TEXT), await box(PLUS), await box(SEND)];
	assert.ok(text.bottom <= plus.top && plus.top === send.top, "the buttons in a row below the text");
	assert.deepEqual([plus.left - field.left, field.right - send.right, field.bottom - send.bottom], [8, 8, 8]);
	assert.ok(text.right > send.left, "the text at full width");
	await clear();
	await browser.wait(`document.querySelector("[data-bots-tall]") === null`);
	await slim("cleared");
	await browser.evaluate(`document.querySelector("[data-message]").focus()`);
	await type("First");
	/** What Shift+Enter tells the box. */
	const newLine = () =>
		browser.evaluate(
			`document.querySelector("[data-message]").dispatchEvent(new InputEvent("beforeinput", { inputType: "insertLineBreak", bubbles: true, cancelable: true }))`,
		);
	await newLine();
	await browser.wait(`document.querySelector("[data-bots-tall]") !== null`);
	await type("Second");
	await shot("m4-lines");
	const two = (await box(FIELD)).height;
	await newLine();
	await type("Third");
	const line = await browser.evaluate<number>(
		`Number.parseFloat(getComputedStyle(document.querySelector("[data-message]")).lineHeight)`,
	);
	assert.ok(Math.abs((await box(FIELD)).height - two - line) < 1, "one more line, one line taller");
	await clear();
	await browser.wait(`document.querySelector("[data-bots-tall]") === null`);
	// Sending leaves the slim row.
	await type("did it reboot?");
	await browser.click(SEND);
	await browser.wait(`document.querySelector('[data-transcript-answer="final"]') !== null`);
	await shot("m5-sent");
	await slim("sent");
	await browser.size(testing.PHONE);
	await browser.wait(`document.querySelector("[data-bots-chat-name]") !== null`);
	await shot("m6-phone");
	await browser.size(DESKTOP);
	await browser.evaluate(`document.querySelector("[data-bots-others] button[aria-label='New chat']").click()`);
	await browser.wait(`document.querySelector("[data-coding-start] [data-composer-send]") !== null`);
	await shot("m7-start");
	await slim("a new chat");
	assert.deepEqual(browser.errors, []);
});
