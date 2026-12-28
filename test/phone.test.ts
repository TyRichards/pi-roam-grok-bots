// A phone's chat and drawer on a throwaway Pi, in a browser of its own and under a host's bar (as Radius draws one).
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SHOTS = process.env.BOTS_SHOTS;
const { DESKTOP, openPage, owner, PHONE, TEST_MODEL_PROVIDER, testModelProvider } = testing;
const ANSWER =
	"Maybe skip a slice of work today and go cut vocals on **Dot Matrix Game**. The mic chain notes are there.";
let top: string;
let page: Awaited<ReturnType<typeof openPage>> | undefined;

/** A plugin standing in for a host with a phone bar of its own: a slot 48 px in for the page's menu button. */
async function fakeHost(folder: string): Promise<string> {
	const host = join(folder, "fake-host");
	await mkdir(host, { recursive: true });
	const manifest = {
		name: "trr.fake-host",
		version: "0.1.0",
		title: "Host",
		description: "Host",
		requires: ["pi.chrome"],
	};
	await writeFile(join(host, "plugin.json"), JSON.stringify(manifest));
	await writeFile(join(host, "package.json"), JSON.stringify({ name: "fake-host", type: "module" }));
	await writeFile(
		join(host, "web.tsx"),
		`import { defineFacet } from "@earendil-works/pi-roam/v1";
import { HostPhoneRail } from "@earendil-works/pi-roam/v1/web/chrome";
export default defineFacet((_host, self) => { self.contribute(HostPhoneRail, 48); });`,
	);
	return host;
}

before(async () => {
	top = await mkdtemp(join(tmpdir(), "bots-"));
	await cp(HERE, join(top, "grok-bots"), { recursive: true, filter: (path) => basename(path) !== "node_modules" });
});
after(async () => {
	await page?.close(context);
	await rm(top, { recursive: true, force: true });
});

async function open(plugins: readonly string[]) {
	page = await openPage(
		{
			plugins: [join(top, "grok-bots"), TEST_MODEL_PROVIDER, ...plugins],
			viewport: DESKTOP,
			ownServer: "it makes sessions with workers",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Ty" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				await testModelProvider(server, { workspace: pi, by: me, script: [ANSWER] }, ctx);
				return me;
			},
		},
		context,
	);
	const { browser } = page;
	const kit = {
		browser,
		shows: (selector: string) =>
			browser.wait(`document.querySelector(${JSON.stringify(selector)})?.checkVisibility() === true`),
		gone: (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`),
		pause: (ms: number) => browser.evaluate(`new Promise((done) => setTimeout(done, ${ms}))`),
		shot: async (name: string) => {
			await browser.evaluate("new Promise((done) => setTimeout(done, 600))");
			if (SHOTS !== undefined) await browser.screenshot(`${SHOTS}/${name}.png`);
		},
	};
	await page.open("/?app=pi.coding.app");
	await kit.shows("[data-bots-create]:not([disabled])");
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	for (const [bot, times] of [
		["Money", 1],
		["Chief", 5],
	] as const) {
		await browser.click(`[data-bot="${bot}"] a`);
		await browser.wait(`document.querySelector("[data-bot-pill]")?.textContent === "${bot}"`);
		for (let n = 1; n <= times; n++) {
			await kit.shows("[data-composer-send]");
			await browser.type("[data-message]", "What should I do next?");
			await browser.click("[data-composer-send]");
			await browser.wait(`document.querySelectorAll('[data-transcript-answer="final"]').length === ${n}`);
		}
		await kit.pause(500);
	}
	await browser.size(PHONE);
	await kit.shows("[data-bots-chat-name]");
	return kit;
}

it(
	"floats the menu, the bot and Invite over the chat, and lists the bots in the drawer",
	{ timeout: 100_000 },
	async () => {
		const { browser, shows, gone, shot } = await open([]);
		assert.equal(await browser.evaluate(`document.querySelector("[data-bots-chat-name]").textContent`), "Chief");
		await shows("[data-bots-bar] [data-coding-rail-open]");
		await shows("[data-bots-bar] [data-bots-invite]");
		await browser.evaluate(`document.documentElement.toggleAttribute("data-bots-unread", true)`);
		await shot("p-chat");
		await browser.click("[data-bots-invite]");
		await shows("[data-sheet-frame]");
		await shot("p-invite");
		await browser.back();
		await gone("[data-sheet-frame]");
		await browser.click("[data-bots-views]");
		await shows("[data-bots-open-view]");
		await shot("p-views");
		await browser.click("[data-bots-open-view]");
		await shows("[data-bots-view-close]");
		await shot("p-view");
		await browser.click("[data-bots-view-close]");
		await shows("[data-bots-views]");
		await browser.click("[data-bots-chat-name]");
		await shows("[data-bot-panel-settings]");
		await shot("p-panel");
		await browser.click("[data-bot-panel-settings]");
		await shows("[data-bot-shape]");
		await shot("p-edit");
		await browser.back();
		await gone("[data-bot-shape]");
		await browser.evaluate("new Promise((done) => setTimeout(done, 400))");
		if (await browser.evaluate(`document.querySelector("[data-bot-panel]") !== null`)) await browser.back();
		await gone("[data-bot-panel]");
		await browser.click("[data-coding-rail-open]");
		await shows("[data-coding-drawer] [data-bot]");
		// The chat stands beside the drawer, pushed, and nothing scrolls sideways.
		const beside = `(() => {
			const drawer = document.querySelector("[data-coding-drawer]").getBoundingClientRect();
			const page = document.querySelector("[data-bots-pushed]")?.getBoundingClientRect();
			return page !== undefined && Math.abs(page.left - drawer.right) < 1 && drawer.left === 0 && document.documentElement.scrollWidth <= innerWidth;
		})()`;
		await browser.wait(beside);
		await shot("p-drawer");
		await browser.click('[data-coding-drawer] [data-bot="Ebay"] a');
		await browser.wait(
			`document.querySelector("[data-bots-chat-name]")?.textContent === "Ebay" && !document.querySelector("[data-coding-drawer]")`,
		);
		await gone("[data-bots-pushed]");
		// A finger opens it too, the chat with it.
		await browser.swipe(120, 400, 330, 405);
		await shows("[data-coding-drawer] [data-bot]");
		await browser.wait(beside);
		await browser.back();
		await gone("[data-bots-pushed]");
		await browser.evaluate(`document.querySelector("[data-coding-rail-open]").click()`);
		await shows("[data-coding-drawer] [data-bots-new]");
		await browser.evaluate(`document.querySelector("[data-coding-drawer] button[aria-label='New chat']").click()`);
		await shows("[data-coding-start]");
		await shot("p-start");
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(page?.server.errors, []);
		await page?.close(context);
		page = undefined;
	},
);

it("floats the bot and Invite below a host's own bar", { timeout: 100_000 }, async () => {
	const { browser, shows, shot } = await open([await fakeHost(top)]);
	await browser.evaluate(`(() => {
		const { style } = document.documentElement;
		for (const [name, value] of [["x", "96px"], ["y", "0px"], ["width", "294px"], ["height", "48px"]]) style.setProperty("--titlebar-area-" + name, value);
		style.setProperty("--safe-area-inset-top", "48px");
	})()`);
	await shows("[data-bots-floating] [data-bots-chat-name]");
	await shows("[data-bots-floating] [data-bots-invite]");
	await browser.evaluate(`document.documentElement.toggleAttribute("data-bots-unread", true)`);
	await shot("h-chat");
	// The menu stands beside the name, not in the host's bar.
	assert.deepEqual(
		await browser.evaluate(`(() => {
			const [menu, name] = ["[data-bots-menu]", "[data-bots-chat-name]"].map((on) => document.querySelector(on).getBoundingClientRect());
			return [menu.top === name.top, Math.round(name.left - menu.right), document.querySelector("[data-shared-phone-bar] [data-coding-rail-open]").checkVisibility()];
		})()`),
		[true, 9, false],
	);
	await browser.click("[data-bots-views]");
	await browser.click("[data-bots-open-view]");
	await shows("[data-bots-view-close]");
	await shot("h-view");
	await browser.click("[data-bots-view-close]");
	await shows("[data-bots-views]");
	await browser.click("[data-bots-menu]");
	await shows("[data-coding-drawer] [data-bot]");
	await browser.wait(`document.querySelector("[data-coding-drawer]").getBoundingClientRect().height > 600`);
	await browser.wait(
		`Math.abs(document.querySelector("[data-bots-pushed]")?.getBoundingClientRect().left - document.querySelector("[data-coding-drawer]").getBoundingClientRect().right) < 1`,
	);
	await shot("h-drawer");
	assert.deepEqual(browser.errors, []);
	await page?.close(context);
	page = undefined;
});

it("keeps the sidebar in a small window under a host's bar", { timeout: 100_000 }, async () => {
	const { browser, shows, gone, shot } = await open([await fakeHost(top)]);
	// Radius at these widths: a gap for the page's button and its machine switcher at the left, its logo at the right.
	await browser.evaluate(`(() => {
		const { style } = document.documentElement;
		for (const [name, value] of [["x", "112px"], ["y", "0px"], ["width", "calc(100vw - 156px)"], ["height", "48px"]]) style.setProperty("--titlebar-area-" + name, value);
		style.setProperty("--safe-area-inset-top", "48px");
		for (const side of ["left: 48px; width: 56px", "right: 8px; width: 28px"]) {
			const control = document.createElement("div");
			control.dataset.hostControl = "";
			control.style.cssText = "position: fixed; top: 10px; height: 28px; z-index: 99; background: #a50; " + side;
			document.body.append(control);
		}
	})()`);
	/** What of the page lies under the host's controls. */
	const covered = () =>
		browser.evaluate<string[]>(`(() => {
			const host = [...document.querySelectorAll("[data-host-control]")].map((control) => control.getBoundingClientRect());
			return [...document.querySelectorAll("button, a")]
				// The chat scrolls by under the row's fade: what is out of its view is not in the way.
				.filter((on) => on.closest("[data-transcript-scroller]") === null)
				.filter((on) => on.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }))
				.filter((on) => {
					const at = on.getBoundingClientRect();
					return at.width > 0 && host.some((by) => at.left < by.right && at.right > by.left && at.top < by.bottom && at.bottom > by.top);
				})
				.map((on) => on.outerHTML.slice(0, 120));
		})()`);
	// A pending plugin change puts its badge in the row too.
	await writeFile(join(top, "fake-host", "more.ts"), "export const more = 1;");
	await shows("[data-plugins-link]");
	const clearOfBadge = () =>
		browser.evaluate<boolean>(`(() => {
			const [pill, badge] = ["[data-bot-pill]", "[data-plugins-link]"].map((on) => document.querySelector(on).getBoundingClientRect());
			return pill.right <= badge.left;
		})()`);
	await browser.size({ ...DESKTOP, width: 700, height: 900 });
	await shows("[data-coding-sidebar]:not([data-collapsed]) [data-bot]");
	await shows("[data-bot-pill]");
	await shot("h-700");
	assert.equal(await clearOfBadge(), true);
	assert.deepEqual(await covered(), []);
	await browser.size({ ...DESKTOP, width: 600, height: 900 });
	await shows("[data-coding-sidebar][data-collapsed] [data-bot]");
	await shot("h-600");
	assert.equal(await clearOfBadge(), true);
	assert.deepEqual(await covered(), []);
	await browser.size(PHONE);
	await gone("[data-coding-sidebar]");
	await shows("[data-bots-floating] [data-bots-chat-name]");
	assert.deepEqual(browser.errors, []);
	await page?.close(context);
	page = undefined;
});
