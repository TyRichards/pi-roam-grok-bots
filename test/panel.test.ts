// A bot's panel on a throwaway Pi: its avatar, what it is for, and routines, one of them run by the timer itself.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
/** Types into a field React keeps, as a person's typing ends up in it. */
const fill = (selector: string, value: string) =>
	page.browser.evaluate(`(() => {
		const field = document.querySelector(${JSON.stringify(selector)});
		const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value");
		set.call(field, ${JSON.stringify(value)});
		field.dispatchEvent(new Event("input", { bubbles: true }));
	})()`);
const gone = (selector: string) => page.browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`);
const has = (selector: string, text: string) =>
	page.browser.wait(
		`document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`,
	);

it("shows a bot's panel: avatar, about, routines", { timeout: 170_000 }, async () => {
	const { browser } = page;
	await page.open("/?app=pi.coding.app");
	await shows("[data-bots-create]:not([disabled])");
	await browser.click("[data-bots-create]");
	await browser.wait(`document.querySelectorAll("[data-bot]").length === 7`);
	await gone("[data-bots-setup]");
	await browser.click('[data-bot="Chief"] a');
	await shows("[data-bot-pill]");
	await shows("[data-message]");
	await browser.click("[data-bot-pill]");
	await shows('[data-bot-panel="beside"]');
	await has("[data-bot-routines]", "on a schedule");
	await shot("p1-empty");
	// The chat ends where the panel begins.
	assert.equal(
		await browser.evaluate(
			`document.querySelector("[data-composer-field]").getBoundingClientRect().right <= document.querySelector("[data-bot-panel]").getBoundingClientRect().left`,
		),
		true,
	);

	await browser.click("[data-bot-face]");
	await shows("[data-bot-faces] [data-bot-shape]");
	await browser.click('[data-bot-faces] [data-bot-shape="clover"]');
	await browser.click('[data-bot-faces] [data-bot-color="violet"]');
	await shows('[data-bot="Chief"] [data-bot-avatar="clover"]');
	await shot("p2-avatar");
	await browser.click("[data-bot-face-reset]");
	await shows('[data-bot="Chief"] [data-bot-avatar="circle"]');
	await browser.click('[data-bot-faces] [data-bot-shape="clover"]');
	await shows('[data-bot="Chief"] [data-bot-avatar="clover"]');
	await browser.click("[data-composer-field]");
	await gone("[data-bot-faces]");

	await browser.click("[data-bot-about]");
	await browser.type("[data-bot-about-field]", "A teammate that takes real work off your plate.");
	await shot("p3-about");
	await browser.evaluate(`document.querySelector("[data-bot-about-field]").blur()`);
	await has("[data-bot-about]", "takes real work");

	// A routine due at the next minute with at least five seconds to go: the timer runs it, nobody presses anything.
	await browser.click("[data-routine-new]");
	await shows("[data-routine-form]");
	await browser.type("[data-routine-name]", "Chief Strety Headline Copy");
	await browser.type("[data-routine-prompt]", "Copy the headlines over.");
	await shot("p4-form");
	for (const day of [0, 6]) await browser.click(`[data-routine-day="${day}"]`);
	const due = await browser.evaluate<string>(`(() => {
		const at = new Date(Date.now() + 65_000);
		return String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0");
	})()`);
	await fill("[data-routine-time]", due);
	await browser.click("[data-routine-save]");
	await gone("[data-routine-form]");
	const row = '[data-routine="Chief Strety Headline Copy"]';
	await has(row, "Every day at");
	await shot("p5-routine");
	// A wait of the browser's gives up sooner than a minute.
	await browser.evaluate("new Promise((done) => setTimeout(done, 25_000))");
	await browser.evaluate("new Promise((done) => setTimeout(done, 25_000))");
	await browser.wait(
		`[...document.querySelectorAll("[data-transcript-scroller]")].some((chat) => chat.textContent.includes("Copy the headlines over."))`,
	);
	await shows('[data-transcript-answer="final"]');
	await shot("p6-ran");
	const sent = () =>
		browser.evaluate<number>(
			`document.querySelector("[data-transcript-scroller]").textContent.split("Copy the headlines over.").length - 1`,
		);
	assert.equal(await sent(), 1);

	// Off, changed, run by hand.
	await browser.click(`${row} [data-routine-switch]`);
	await shows(`${row} [data-routine-switch][aria-checked="false"]:not([data-disabled])`);
	await browser.click(`${row} button`);
	await shows("[data-routine-form]");
	await browser.click('[data-routine-repeats="hourly"]');
	await fill("[data-routine-past]", "20");
	await browser.click("[data-routine-save]");
	await gone("[data-routine-form]");
	await has(row, "Every hour at :20");
	await browser.click(`${row} button`);
	await browser.click("[data-routine-run]");
	await browser.wait(
		`document.querySelector("[data-transcript-scroller]").textContent.split("Copy the headlines over.").length === 3`,
	);
	await shot("p7-edit");
	await browser.back();
	await gone("[data-routine-form]");

	// Kept over a reload; over the chat in a small window, a sheet on a phone.
	await page.open("/?app=pi.coding.app");
	await browser.click('[data-bot="Chief"] a');
	await has("[data-bot-about]", "takes real work");
	await shows(`${row} [data-routine-switch][aria-checked="false"]`);
	await browser.size({ ...DESKTOP, width: 800, height: 900 });
	await shows('[data-bot-panel="over"]');
	await shot("p8-over");
	await browser.click("[data-bot-panel-close]");
	await gone("[data-bot-panel]");
	await browser.size(testing.PHONE);
	await shows("[data-bots-chat-name]");
	await browser.click("[data-bots-chat-name]");
	await shows('[data-bot-panel="sheet"]');
	await shot("p9-phone");
	await browser.back();
	await gone("[data-bot-panel]");
	await browser.size(DESKTOP);

	// With room again it is back by itself, as it was left. Deleted, a routine is gone.
	await shows(row);
	await browser.click(`${row} button`);
	await browser.click("[data-routine-delete]");
	await browser.wait(
		`[...document.querySelectorAll("button")].filter((each) => each.textContent === "Delete").length > 1`,
	);
	await browser.evaluate(
		`[...document.querySelectorAll("button")].filter((each) => each.textContent === "Delete").at(-1).click()`,
	);
	await gone(row);
	await browser.click("[data-bot-panel-close]");

	// A project is a folder of its chats in a group of its own; its chat isn't among the others.
	await has("[data-bots-projects]", "belong together");
	const { person } = await owner(page.server, context);
	const by = { kind: "person", person } as const;
	const { pi } = await testing.thingsStore(page.server.host, context);
	const inside = await page.server.host.root(async (root) => {
		const things = await root.get(Things, {});
		const input = { folder: "/tmp", model: null };
		const project = await makeWorkspace(things, Project, { workspace: pi, name: "Webshop", input, by }, root);
		for (const [workspace, name] of [
			[project.workspace, "Checkout page"],
			[pi, "Loose chat"],
		] as const)
			await makeWorkspace(things, SessionWorkspace, { workspace, name, input: {}, by }, root);
		return project;
	}, context);
	await has("[data-bots-projects]", "Webshop");
	const seen = (group: string) => browser.evaluate<string>(`document.querySelector("[data-bots-${group}]").innerText`);
	await browser.click(`[data-bots-projects] [data-coding-item="${inside.workspace}"] button`);
	await has(`[data-bots-projects] [data-coding-item="${inside.workspace}"]`, "Checkout page");
	await shot("p10-projects");
	assert.equal((await seen("projects")).includes("Loose chat"), false);
	assert.equal((await seen("others")).includes("Loose chat"), true);
	assert.equal((await seen("others")).includes("Webshop"), false);
	await browser.click('[data-bots-projects] button[aria-label="New project"]');
	await shows("[data-coding-project-make]");
	await shot("p11-new-project");
	assert.deepEqual(browser.errors, []);
});
