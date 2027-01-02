// A bot offers a file in the chat; its button saves the file's bytes in the reader's browser, again after a reload.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

it("saves a file a bot offers in the chat", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-"));
	const [copy, saved, file] = [join(top, "grok-bots"), join(top, "saved"), join(top, "note.md")];
	await mkdir(saved);
	await writeFile(file, "# Hello, ünïcode\n");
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
				const code = `return await tools.trr__bots__card__download({ path: ${JSON.stringify(file)} });`;
				const script = [callAnswer("codemode", { code }), "There it is."];
				const provider = await testModelProvider(server, { workspace: pi, by: me, script }, ctx);
				await server.host.root(async (root) => {
					const model = { provider, model: "faux-1" as never, thinking: "off" as const };
					await makeWorkspace(
						await root.get(Things, {}),
						SessionWorkspace,
						{ workspace: pi, name: "Files", input: { model }, by: { kind: "person", person } },
						root,
					);
				}, ctx);
				return me;
			},
		},
		context,
	);
	const { browser } = page;
	const chat = `[...document.querySelectorAll("nav a")].find((each) => each.textContent.includes("Files"))`;
	const save = async () => {
		await browser.wait(`document.querySelector('[data-bot-download="ready"]') !== null`);
		if (process.env.BOTS_SHOTS) await browser.screenshot(`${process.env.BOTS_SHOTS}/download.png`);
		await browser.click("[data-bot-download]");
		for (let i = 0; i < 50 && !(await readdir(saved)).includes("note.md"); i++)
			await new Promise((done) => setTimeout(done, 100));
		assert.equal(await readFile(join(saved, "note.md"), "utf8"), "# Hello, ünïcode\n");
		await rm(join(saved, "note.md"));
	};
	try {
		await browser.callBrowser("Browser.setDownloadBehavior", {
			behavior: "allow",
			downloadPath: saved,
			browserContextId: browser.context,
		});
		await page.open("/?app=pi.coding.app");
		await browser.wait(`${chat} !== undefined`);
		await browser.evaluate(`${chat}.click()`);
		await browser.wait(`document.querySelector("[data-composer-send]") !== null`);
		await browser.click("[data-composer-field]");
		await browser.type("[data-composer-field]", "The note, please.");
		await browser.click("[data-composer-send]");
		await browser.wait(`document.body.textContent.includes("There it is.")`);
		await save();
		await browser.reload();
		await save();
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
