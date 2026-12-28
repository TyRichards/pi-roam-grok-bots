// A bot's tasks on a throwaway Pi: added, checked, changed, put in order and deleted in its panel.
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

it("keeps a bot's tasks in its panel", { timeout: 110_000 }, async () => {
	const { browser } = page;
	await page.open("/?app=pi.coding.app");
	await shows("[data-bots-create]:not([disabled])");
	await browser.click("[data-bots-create]");
	await browser.wait(`document.querySelectorAll("[data-bot]").length === 7`);
	await gone("[data-bots-setup]");
	await browser.click('[data-bot="Chief"] a');
	await shows("[data-bot-pill]");
	await browser.click("[data-bot-pill]");
	await has("[data-bot-tasks]", "big things");
	assert.equal(
		await browser.evaluate(
			`[...document.querySelectorAll("[data-bot-panel] h3")].map((each) => each.textContent).join()`,
		),
		"About,Tasks,Routines",
	);
	await shot("t1-empty");
	const titles = () =>
		browser.evaluate<string[]>(`[...document.querySelectorAll("[data-task]")].map((each) => each.dataset.task)`);
	const add = async (title: string) => {
		await shows("[data-task-add]");
		await browser.type("[data-task-add]", title);
		await browser.enter();
		await shows(`[data-task="${title}"]`);
		await browser.wait(`document.querySelector("[data-task-add]").value === ""`);
	};
	const names = ["Test the kettle", "Paint the fence (42)", "Sort the books (48)", "Water the plants (47)"];
	for (const name of names) await add(name);
	assert.deepEqual(await titles(), names);
	const front = '[data-task="Paint the fence (42)"]';
	await browser.click(`${front} [data-task-edit]`);
	await shows("[data-task-form]");
	await browser.type("[data-task-done]", "50");
	await browser.type("[data-task-of]", "42");
	await browser.wait(`document.querySelector("[data-task-save]").disabled`);
	await fill("[data-task-done]", "5");
	await fill("[data-task-link]", "https://example.com/fence");
	await shot("t2-edit");
	await browser.click("[data-task-save]");
	await gone("[data-task-form]");
	await has(front, "5 / 42");
	assert.equal(
		await browser.evaluate(`document.querySelector('${front} [data-task-open]').href`),
		"https://example.com/fence",
	);
	// A drag past the last one, dropped on its lower half.
	await browser.evaluate(`(() => {
		const at = (name) => document.querySelector('[data-task="' + name + '"]');
		const [from, to] = [at("Test the kettle"), at("Sort the books (48)")];
		const { left, bottom } = to.getBoundingClientRect();
		const fire = (type, on) => {
			on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: left + 9, clientY: bottom - 3 }));
			return new Promise((done) => setTimeout(done, 100));
		};
		return fire("dragstart", from).then(() => fire("dragover", to)).then(() => fire("drop", to)).then(() => fire("dragend", from));
	})()`);
	const moved = ["Paint the fence (42)", "Sort the books (48)", "Test the kettle", "Water the plants (47)"];
	await browser.wait(
		`[...document.querySelectorAll("[data-task]")].map((each) => each.dataset.task).join("|") === ${JSON.stringify(moved.join("|"))}`,
	);
	await browser.click('[data-task="Sort the books (48)"] [data-task-edit]');
	await browser.click("[data-task-up]");
	await browser.wait(`document.querySelector("[data-task]").dataset.task === "Sort the books (48)"`);
	await browser.back();
	await gone("[data-task-form]");
	// Done, it folds away; opened again from there.
	await browser.click('[data-task="Test the kettle"] [data-task-check]');
	await has("[data-tasks-done]", "Done (1)");
	await gone('[data-task="Test the kettle"]');
	await shot("t3-done");
	await browser.click("[data-tasks-done]");
	await shows('[data-task="Test the kettle"][data-done]');
	await shot("t4-open");
	await browser.click('[data-task="Test the kettle"] [data-task-check]');
	await gone("[data-tasks-done]");
	await browser.click('[data-task="Water the plants (47)"] [data-task-edit]');
	await browser.click("[data-task-delete]");
	await gone('[data-task="Water the plants (47)"]');
	await gone("[data-task-form]");
	// Another bot has its own.
	await browser.click('[data-bot="Money"] a');
	await has("[data-bot-tasks]", "big things");
	await page.open("/?app=pi.coding.app");
	await browser.click('[data-bot="Chief"] a');
	await shows(front);
	assert.deepEqual(await titles(), ["Sort the books (48)", "Paint the fence (42)", "Test the kettle"]);
	assert.deepEqual(browser.errors, []);
});
