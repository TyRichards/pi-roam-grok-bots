// A bot's answers in its avatar's colour and the composer's round icons, on a throwaway Pi.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";
import { bubbleOf, contrast, LIGHT, READS } from "../bubbles.ts";
import { COLORS, type Color } from "../contract.ts";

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

const rgb = (color: Color) =>
	`rgb(${[1, 3, 5].map((at) => Number.parseInt(bubbleOf(color).slice(at, at + 2), 16)).join(", ")})`;

it("reads on every colour", () => {
	for (const color of COLORS) assert.ok(contrast(bubbleOf(color), LIGHT) >= READS, color);
});

it("colours a bot's answers, not another chat's", { timeout: 110_000 }, async () => {
	const { browser } = page;
	const shot = async (name: string) => {
		await browser.evaluate("new Promise((done) => setTimeout(done, 500))");
		if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/${name}.png`);
	};
	const style = (selector: string, name: string, pseudo = "") =>
		browser.evaluate<string>(
			`getComputedStyle(document.querySelector(${JSON.stringify(selector)}), ${JSON.stringify(pseudo)}).getPropertyValue("${name}")`,
		);
	const say = async () => {
		await browser.wait(`document.querySelector("[data-composer-send]") !== null`);
		await browser.type("[data-message]", "did it reboot?");
		await browser.wait(`document.querySelector("[data-composer-send]:not([data-disabled])") !== null`);
	};
	const send = async () => {
		await browser.click("[data-composer-send]");
		await browser.wait(`document.querySelector('[data-transcript-answer="final"] pre') !== null`);
	};
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	for (const [bot, fill] of [
		["Mission", rgb("violet")],
		["Tremolo", rgb("amber")],
		["Chief", rgb("white")],
	] as const) {
		await browser.click(`[data-bot="${bot}"] a`);
		await browser.wait(`document.querySelector("[data-bot-pill]")?.textContent === "${bot}"`);
		await browser.wait(`document.querySelector("[data-transcript-answer]") === null`);
		await say();
		await shot(`b-${bot}-typing`);
		await send();
		await shot(`b-${bot}`);
		assert.equal(await style("[data-transcript-answer]", "background-color"), fill);
		assert.equal(await style("[data-transcript-answer] strong", "color"), "rgb(242, 242, 242)");
		assert.equal(await style("[data-transcript-user] > :first-child", "box-shadow"), "none");
		assert.equal(await style("[data-transcript-user] > :first-child", "border-top-width"), "0px");
	}
	// Another colour picked, the bubbles follow.
	await browser.click("[data-bot-pill]");
	await browser.click("[data-bot-face]");
	await browser.click('[data-bot-faces] [data-bot-color="teal"]');
	await browser.wait(
		`getComputedStyle(document.querySelector("[data-transcript-answer]")).backgroundColor === "${rgb("teal")}"`,
	);
	await browser.evaluate(`document.querySelector("[data-bots-others] button[aria-label='New chat']").click()`);
	await browser.wait(`document.querySelector("[data-coding-start]") !== null`);
	await say();
	await shot("b-start");
	await send();
	await shot("b-other");
	assert.equal(await style("[data-transcript-answer]", "background-color"), "rgb(28, 28, 28)");
	assert.equal(await style("[data-transcript-answer]", "box-shadow"), "none");
	assert.equal(await style("[data-transcript-user] > :first-child", "box-shadow"), "none");
	assert.deepEqual(browser.errors, []);
});
