// The sidebar at every width of the window, on a throwaway Pi: open, narrowed, folded to faces, a phone's drawer.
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
				const script = [
					"**It rebooted cleanly** (`up 0 min`), and the session is live.\n\nOpen it and check the tab.\n\n- The first thing\n- The second thing\n\nWant me to ask IT?",
				];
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

type Form = "open" | "faces" | "drawer";

it("keeps the sidebar beside the chat in a small window", { timeout: 110_000 }, async () => {
	const { browser } = page;
	const pressCollapse = () =>
		browser.evaluate(`document.querySelector("[data-bots-foot] > button:last-child").click()`);
	const is = (form: Form) =>
		browser.wait(`(() => {
			const sidebar = document.querySelector("[data-coding-sidebar]");
			const form = sidebar === null ? "drawer" : sidebar.hasAttribute("data-collapsed") ? "faces" : "open";
			return form === "${form}";
		})()`);
	const at = async (width: number, form: Form) => {
		await browser.size({ ...DESKTOP, width, height: 900 });
		await is(form);
		await browser.evaluate("new Promise((done) => setTimeout(done, 500))");
		if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/w-${width}-${form}.png`);
		assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), true, `${width}`);
	};
	const sidebarWidth = () =>
		browser.evaluate<number>(`document.querySelector("[data-coding-sidebar]").getBoundingClientRect().width`);
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	await browser.click('[data-bot="Money"] a');
	await browser.wait(`document.querySelector("[data-bot-pill]") && document.querySelector("[data-composer-send]")`);
	await browser.type("[data-message]", "did it reboot? or not?");
	await browser.click("[data-composer-send]");
	await browser.wait(`document.querySelector('[data-transcript-answer="final"]') !== null`);

	// The chat's text: Grok's size at first, then the one picked in the person's settings.
	const text = () =>
		browser.evaluate<string[]>(
			`["[data-transcript-answer] strong", "[data-transcript-answer] code", "[data-transcript-user] > :first-child", "[data-message]"].map((on) => { const { fontSize, lineHeight } = getComputedStyle(document.querySelector(on)); return fontSize + "/" + lineHeight; })`,
		);
	await browser.wait(
		`document.fonts.check('15px "Bots Geist"') && [...document.fonts].some((font) => font.family.includes("Bots Geist") && font.status === "loaded")`,
	);
	/** The gap below each block of the answer. */
	const gaps = await browser.evaluate<number[]>(`(() => {
		const blocks = [...document.querySelector("[data-transcript-answer] p").parentElement.children].map((on) => on.getBoundingClientRect());
		return blocks.slice(1).map((block, at) => Math.round(block.top - blocks[at].bottom));
	})()`);
	assert.deepEqual(gaps, [10, 10, 10]);
	assert.deepEqual(await text(), ["15px/22px", "15px/22px", "15px/22px", "15px/22px"]);
	await browser.click("[data-bots-foot] > a");
	await browser.click('[href*="pi.chrome.me/preferences"]');
	await browser.click("[data-bots-text-choice]");
	await browser.evaluate("new Promise((done) => setTimeout(done, 500))");
	if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/t-setting.png`);
	await browser.click('[data-pick-option="18"]');
	await browser.wait(`document.documentElement.dataset.botsText === "18"`);
	await browser.wait(`getComputedStyle(document.querySelector("[data-message]")).fontSize === "18px"`);
	await browser.click("[data-bots-text-choice]");
	await browser.click('[data-pick-option="15"]');
	await browser.wait(`document.documentElement.dataset.botsText === "15"`);
	await browser.back();
	await browser.wait(`!document.querySelector("[data-bots-text-choice]")`);

	await at(1200, "open");
	const full = await sidebarWidth();
	await at(700, "open");
	const narrowed = await sidebarWidth();
	assert.ok(narrowed < full && narrowed >= 240, `${full} narrows to ${narrowed}`);
	await at(640, "open");
	await at(600, "faces");
	await at(480, "faces");
	await at(479, "drawer");
	await at(600, "faces");
	// A page loaded small starts folded, and still opens with room.
	await page.open("/?app=pi.coding.app");
	await is("faces");
	await at(700, "open");
	await at(479, "drawer");
	await at(700, "open");
	// Folded by the person, it stays so; opened by them in a small window, too.
	await pressCollapse();
	await is("faces");
	await at(600, "faces");
	await at(1200, "faces");
	await at(600, "faces");
	await pressCollapse();
	await is("open");
	await at(560, "open");
	await at(1200, "open");
	assert.deepEqual(browser.errors, []);
	// Turned off, the page is a phone where Pi Roam says so.
	await at(700, "open");
	await rm(copy, { recursive: true });
	await page.server.apply(context);
	await is("drawer");
});
