// An agent makes its session a bot with a look, and changes one thing of it later, in the open sidebar of a throwaway Pi.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import * as testing from "@earendil-works/pi-roam/v1/testing";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { callAnswer, DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;
const look = (args: string) => callAnswer("codemode", { code: `return await tools.trr__bots__card__look(${args});` });

it("makes a session a bot as its agent asks, and keeps the rest when asked again", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	const page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it makes sessions with workers",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Ty" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				const provider = await testModelProvider(
					server,
					{
						workspace: pi,
						by: me,
						script: [
							look(`{ shape: "square", color: "violet", section: "Workers", about: "Tries things out." }`),
							"First done.",
							look(`{ color: "red" }`),
							"Second done.",
						],
					},
					ctx,
				);
				await server.host.root(async (root) => {
					const things = await root.get(Things, {});
					const model = { provider, model: "faux-1" as never, thinking: "off" as const };
					await makeWorkspace(
						things,
						SessionWorkspace,
						{ workspace: pi, name: "Try", input: { model }, by: { kind: "person", person } },
						root,
					);
				}, ctx);
				return me;
			},
		},
		context,
	);
	const { browser } = page;
	const bot = `document.querySelector('[data-bots-section="Workers"] [data-bot="Try"]')`;
	const fill = () => browser.evaluate<string>(`${bot}.querySelector("[data-bot-avatar] path").getAttribute("fill")`);
	const shape = () => browser.evaluate<string>(`${bot}.querySelector("[data-bot-avatar]").dataset.botAvatar`);
	try {
		await page.open("/?app=pi.coding.app");
		await browser.wait(`[...document.querySelectorAll("nav a")].some((each) => each.textContent.includes("Try"))`);
		assert.equal(await browser.evaluate(`document.querySelector('[data-bot="Try"]') === null`), true);
		await browser.evaluate(
			`[...document.querySelectorAll("nav a")].find((each) => each.textContent.includes("Try")).click()`,
		);
		const say = async (text: string) => {
			await browser.wait(`document.querySelector("[data-composer-send]") !== null`);
			await browser.click("[data-composer-field]");
			await browser.type("[data-composer-field]", text);
			await browser.click("[data-composer-send]");
		};
		await say("Be a bot.");
		await browser.wait(`${bot} !== null`);
		await browser.wait(`document.body.textContent.includes("First done.")`);
		assert.equal(await shape(), "square");
		const violet = await fill();
		if (process.env.BOTS_SHOTS) await browser.screenshot(`${process.env.BOTS_SHOTS}/card.png`);
		await say("Be red.");
		await browser.wait(`${bot}.querySelector("[data-bot-avatar] path").getAttribute("fill") !== "${violet}"`);
		assert.equal(await shape(), "square");
		const red = await fill();
		// Kept over a reload, and its note is there.
		await page.open("/?app=pi.coding.app");
		await browser.wait(`${bot} !== null`);
		assert.deepEqual([await shape(), await fill()], ["square", red]);
		await browser.click('[data-bot="Try"] a');
		await browser.wait(`document.querySelector("[data-bot-pill]") !== null`);
		await browser.click("[data-bot-pill]");
		await browser.wait(`document.querySelector("[data-bot-panel]")?.textContent.includes("Tries things out.")`);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
