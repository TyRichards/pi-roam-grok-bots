// The whole page on a throwaway Pi: creates the bots through the sidebar's button and looks at them.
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
// A copy without node_modules: the Pi Roam running this test lies in there, and a plugin may not hold its own host.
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
				await testModelProvider(
					server,
					{ workspace: pi, by: me, script: ["It's alive and charging! The **battery** is at `47%`."] },
					ctx,
				);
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

const shot = async (name: string) => {
	await page.browser.evaluate("new Promise((done) => setTimeout(done, 500))");
	if (SHOTS !== undefined) await page.browser.screenshot(`${SHOTS}/${name}.png`);
};
const shows = (selector: string) => page.browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
const bots = (within: string) =>
	page.browser.evaluate<string[]>(
		`[...document.querySelectorAll(${JSON.stringify(`${within} [data-bot]`)})].map((bot) => bot.dataset.bot)`,
	);

/** A press of the right button at the middle of what `selector` matches. */
async function rightClick(selector: string): Promise<void> {
	await page.browser.evaluate(`(() => {
		const on = document.querySelector(${JSON.stringify(selector)});
		const { left, top, width, height } = on.getBoundingClientRect();
		const at = { bubbles: true, cancelable: true, button: 2, clientX: left + width / 2, clientY: top + height / 2 };
		on.dispatchEvent(new MouseEvent("contextmenu", at));
	})()`);
}

it("creates the seven bots, opens one, chats, edits it", { timeout: 110_000 }, async () => {
	const { browser } = page;
	await page.open("/?app=pi.coding.app");
	await shows("[data-bots-create]:not([disabled])");
	await shot("1-setup");
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	assert.deepEqual(await bots('[data-bots-section="Managers"]'), [
		"Tremolo",
		"Money",
		"Paradox",
		"Mission",
		"Ebay",
		"Family",
	]);
	await browser.wait(
		`[...document.querySelectorAll("[data-bots-others] [data-coding-row]")].every((row) => !row.checkVisibility())`,
	);
	await shot("2-roster");
	await browser.click('[data-bot="Money"] a');
	await shows("[data-bot-pill]");
	await shows("[data-message]");
	await browser.type("[data-message]", "run the test!");
	await browser.click("[data-composer-send]");
	await shows('[data-transcript-answer="final"]');
	await shot("3-chat");
	await browser.click("[data-bot-pill]");
	await shows("[data-bot-panel-settings]");
	await browser.click("[data-bot-panel-settings]");
	await shows("[data-bot-shape]");
	await browser.click('[data-bot-shape="star"]');
	await browser.click("[data-bot-pin]");
	await shot("4-editor");
	await browser.click("[data-bot-save]");
	await browser.wait(`document.querySelector("[data-bot-save]") === null`);
	await browser.wait(`document.querySelectorAll('[data-bots-section] [data-bot]').length === 5`);
	await shot("5-pinned");
	// The right-click menu unpins it back into its section.
	await rightClick('[data-bot="Money"] a');
	await shows("[data-bot-menu-pin]");
	await shot("6-menu");
	await browser.click("[data-bot-menu-pin]");
	await browser.wait(`document.querySelectorAll('[data-bots-section="Managers"] [data-bot]').length === 6`);
	// A section is made by naming it; a drag moves another bot in.
	await rightClick('[data-bot="Ebay"] a');
	await browser.click("[data-bot-menu-edit]");
	await shows("[data-bot-section]");
	await browser.type("[data-bot-section]", "Side work");
	await browser.click("[data-bot-save]");
	await shows('[data-bots-section="Side work"]');
	await browser.wait(`document.querySelector("[data-bot-save]") === null`);
	// The page's own drag events: a browser's native drag can't be driven through its mouse.
	await browser.evaluate(`(() => {
		const data = new DataTransfer();
		const fire = (type, on) => on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
		const bot = document.querySelector('[data-bot="Tremolo"] a');
		fire("dragstart", bot);
		return new Promise((done) => setTimeout(done, 100)).then(() => {
			const to = document.querySelector('[data-bots-section="Side work"]');
			fire("dragover", to);
			fire("drop", to);
			fire("dragend", bot);
		});
	})()`);
	await browser.wait(`document.querySelectorAll('[data-bots-section="Side work"] [data-bot]').length === 2`);
	assert.deepEqual(await bots('[data-bots-section="Side work"]'), ["Ebay", "Tremolo"]);
	/** Drags `from` over the upper or lower part of `to`, looks, and drops it there. */
	const drag = async (from: string, to: string, part: "upper" | "lower", name: string) => {
		const fire = (type: string, on: string) =>
			browser.evaluate(`(() => {
				const on = document.querySelector(${JSON.stringify(on)});
				const { left, top, width, height } = on.getBoundingClientRect();
				const clientY = top + height * ${part === "upper" ? 0.2 : 0.8};
				const init = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: left + width / 2, clientY };
				on.dispatchEvent(new DragEvent(${JSON.stringify(type)}, init));
				return new Promise((done) => setTimeout(done, 100));
			})()`);
		await fire("dragstart", from);
		await fire("dragover", to);
		await shows(`[data-aim="${part === "upper" ? "before" : "after"}"]`);
		await shot(name);
		await fire("drop", to);
		await fire("dragend", from);
		await browser.wait(`document.querySelector("[data-aim], [data-dragged]") === null`);
	};
	const sections = () =>
		browser.evaluate<string[]>(
			`[...document.querySelectorAll("[data-bots-section]")].map((each) => each.dataset.botsSection)`,
		);
	assert.deepEqual(await sections(), ["Managers", "Side work"]);
	// One down, onto the next one's lower half; then the whole section up.
	await drag('[data-bot="Money"] a', '[data-bot="Paradox"]', "lower", "7a-bot-drag");
	assert.deepEqual((await bots('[data-bots-section="Managers"]')).slice(0, 2), ["Paradox", "Money"]);
	// Dropped on itself it stays.
	await browser.evaluate(`(() => {
		const bot = document.querySelector('[data-bot="Mission"] a');
		const { left, bottom } = bot.getBoundingClientRect();
		const fire = (type) => bot.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: left + 9, clientY: bottom - 3 }));
		const wait = () => new Promise((done) => setTimeout(done, 100));
		fire("dragstart");
		return wait().then(() => { fire("dragover"); fire("drop"); fire("dragend"); return wait(); });
	})()`);
	assert.deepEqual((await bots('[data-bots-section="Managers"]')).slice(0, 3), ["Paradox", "Money", "Mission"]);
	await drag('[data-bots-section="Side work"] h3', '[data-bots-section="Managers"]', "upper", "7b-section-drag");
	assert.deepEqual(await sections(), ["Side work", "Managers"]);
	assert.deepEqual(await bots('[data-bots-section="Side work"]'), ["Ebay", "Tremolo"]);
	await shot("7-sections");
	await browser.evaluate(`document.querySelector("[data-bots-foot] > button:last-child").click()`);
	await shows("[data-coding-sidebar][data-collapsed] [data-bot]");
	await browser.wait(
		`[...document.querySelectorAll("[data-bot] a")].filter((bot) => bot.checkVisibility({ contentVisibilityAuto: true })).length === 7`,
	);
	await browser.click('[data-bot="Chief"] a');
	await browser.wait(`document.querySelector("[data-bot-pill]")?.textContent === "Chief"`);
	await shot("10-collapsed");
	await browser.click("[data-bots-new-compact]");
	await shows("[data-bot-make]");
	await browser.back();
	await browser.wait(`document.querySelector("[data-bot-make]") === null`);
	await browser.evaluate(`document.querySelector("[data-bots-foot] > button:last-child").click()`);
	await browser.wait(`document.querySelector("[data-coding-sidebar][data-collapsed]") === null`);
	await shot("11-expanded");
	await page.browser.size(DESKTOP);
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelectorAll('[data-bots-section="Side work"] [data-bot]').length === 2`);
	// Kept over a reload.
	assert.deepEqual(await sections(), ["Side work", "Managers"]);
	assert.deepEqual((await bots('[data-bots-section="Managers"]')).slice(0, 2), ["Paradox", "Money"]);
	assert.deepEqual(browser.errors, []);
	// Turned off, the page is Pi Roam's own and the bots are plain sessions in its sidebar.
	await rm(copy, { recursive: true });
	await page.server.apply(context);
	await browser.wait(
		`document.documentElement.dataset.botsLook === undefined && document.querySelector("[data-bots-rail]") === null`,
	);
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelectorAll("[data-coding-rail] [data-coding-row]").length >= 7`);
	await shot("9-off");
});
