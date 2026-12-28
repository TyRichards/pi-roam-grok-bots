// The provider switches on a throwaway Pi: off takes a provider's models out of new chats, on brings the same one back.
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
			ownServer: "it moves the Pi's providers",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Ty" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				await testModelProvider(server, { workspace: pi, by: me, name: "Alpha" }, ctx);
				await testModelProvider(server, { workspace: pi, by: me, name: "Beta" }, ctx);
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

const START = "/?app=pi.coding.app";
const shot = async (name: string) => {
	await page.browser.evaluate("new Promise((done) => setTimeout(done, 400))");
	if (SHOTS !== undefined) await page.browser.screenshot(`${SHOTS}/${name}.png`);
};
const turned = (name: string, on: boolean) =>
	page.browser.wait(
		`(() => { const on = document.querySelector('[data-provider-switch="${name}"]'); return on?.getAttribute("aria-checked") === "${on}" && !on.hasAttribute("data-disabled"); })()`,
	);
const offers = (name: string) =>
	page.browser.wait(`document.querySelector("[data-coding-start]")?.textContent.includes("(${name})")`);
const settings = async () => {
	await page.open(START);
	await page.browser.click('[data-bots-foot] [aria-label="Settings"]');
	await page.browser.wait(`document.querySelectorAll("[data-provider-switch]").length === 2`);
};

it("switches a provider off and on again", { timeout: 100_000 }, async () => {
	const { browser } = page;
	await page.open(START);
	await offers("Beta");
	await settings();
	await turned("Beta", true);
	await shot("p1-on");
	await browser.click('[data-provider-switch="Beta"]');
	await turned("Beta", false);
	await turned("Alpha", true);
	await shot("p2-off");
	// Kept off after a reload; a new chat is offered the other one.
	await page.open(START);
	await offers("Alpha");
	await browser.evaluate("new Promise((done) => setTimeout(done, 500))");
	assert.equal(
		await browser.evaluate(
			`[...document.querySelectorAll("[data-coding-row]")].some((row) => row.checkVisibility() && row.textContent.includes("Switched-off"))`,
		),
		false,
		"the parking project stays out of the sidebar",
	);
	await settings();
	await turned("Beta", false);
	// A second one goes into the same project; both come back.
	await browser.click('[data-provider-switch="Alpha"]');
	await turned("Alpha", false);
	await browser.click('[data-provider-switch="Beta"]');
	await turned("Beta", true);
	await browser.click('[data-provider-switch="Alpha"]');
	await turned("Alpha", true);
	await page.open(START);
	await offers("Beta");
	assert.deepEqual(browser.errors, []);
	assert.deepEqual(page.server.errors, []);
});
