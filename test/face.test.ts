// A bot's face: turned as a ball, still at rest, upright under the pointer, looking about while its agent works.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";
import { SHAPES } from "../contract.ts";
import { eyesPath, lookingAt, poses, restOf } from "../face.ts";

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
	if (SHOTS !== undefined) await page.browser.screenshot(`${SHOTS}/${name}.png`);
};

it("draws every shape's eyes inside its box, narrower toward the edge", () => {
	const points = (path: string) =>
		path
			.split("M")
			.slice(1)
			.map((eye) => [...eye.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const));
	const width = (eye: readonly (readonly [number, number])[]) =>
		Math.max(...eye.map(([x]) => x)) - Math.min(...eye.map(([x]) => x));
	for (const shape of SHAPES)
		for (const pose of [restOf(shape), lookingAt(shape, 0, 0), lookingAt(shape, 9, -9), ...poses(shape)]) {
			const eyes = points(eyesPath(shape, pose));
			assert.equal(eyes.length, 2);
			for (const [x, y] of eyes.flat()) assert.ok(x > 0 && x < 100 && y > 0 && y < 100, `${shape} ${x} ${y}`);
		}
	const [near, far] = points(eyesPath("circle", { ...lookingAt("circle", 0, 0), yaw: 0.7 }));
	assert.ok(width(near!) > width(far!) * 1.15);
	const height = (open: number) => {
		const ys = points(eyesPath("quad", restOf("quad"), open))
			.flat()
			.map(([, y]) => y);
		return Math.max(...ys) - Math.min(...ys);
	};
	assert.ok(height(0) < height(1) * 0.7, "a blink closes them");
});

it("moves only when there is something to do", { timeout: 110_000 }, async () => {
	const { browser } = page;
	const pause = (ms: number) => browser.evaluate(`new Promise((done) => setTimeout(done, ${ms}))`);
	const eyes = (bot: string) =>
		browser.evaluate<string>(
			`document.querySelector('[data-bot="${bot}"] [data-bot-avatar] > g > path').getAttribute("d")`,
		);
	await page.open("/?app=pi.coding.app");
	await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
	await browser.click("[data-bots-create]");
	await browser.wait(
		`document.querySelectorAll("[data-bot]").length === 7 && !document.querySelector("[data-bots-setup]")`,
	);
	const pointer = (type: string, bot: string, x: number, y: number) =>
		browser.evaluate(`(() => {
			const row = document.querySelector('[data-bot="${bot}"] a');
			const { left, top, width, height } = row.querySelector("svg").getBoundingClientRect();
			row.dispatchEvent(new PointerEvent("${type}", { bubbles: true, pointerType: "mouse", clientX: left + width * ${x}, clientY: top + height * ${y} }));
		})()`);
	const rest = await eyes("Money");
	await pause(600);
	assert.equal(await eyes("Money"), rest, "still at rest");
	await pointer("pointermove", "Money", 0, 1);
	await pause(700);
	const left = await eyes("Money");
	await shot("f1-hover");
	await pointer("pointermove", "Money", 3, 0.5);
	await pause(700);
	const right = await eyes("Money");
	assert.ok(rest !== left && left !== right, "it follows the pointer");
	await pointer("pointerleave", "Money", 3, 0.5);
	await pause(900);
	assert.equal(await eyes("Money"), rest, "and goes back");
	// While its agent works it looks about, and rests again after.
	await browser.click('[data-bot="Paradox"] a');
	await browser.wait(`document.querySelector("[data-bot-pill]")?.textContent === "Paradox"`);
	await pointer("pointerleave", "Paradox", 3, 0.5);
	await browser.evaluate(`(() => {
		const path = document.querySelector('[data-bot="Paradox"] [data-bot-avatar] > g > path');
		window.seen = new Set();
		new MutationObserver(() => window.seen.add(path.getAttribute("d"))).observe(path, { attributes: true });
	})()`);
	await browser.type("[data-message]", "run");
	await browser.click("[data-composer-send]");
	await browser.wait(`document.querySelector('[data-bot="Paradox"] [data-working]') !== null || window.seen.size > 5`);
	await shot("f2-working");
	await browser.wait("window.seen.size > 5");
	await browser.wait(`document.querySelector('[data-transcript-answer="final"]') !== null`);
	await browser.wait(`document.querySelector('[data-bot="Paradox"] [data-working]') === null`);
	await pause(1200);
	const after = await eyes("Paradox");
	await pause(500);
	assert.equal(await eyes("Paradox"), after, "still again");
	assert.equal(after, await eyes("Mission"));
	assert.deepEqual(browser.errors, []);
});
