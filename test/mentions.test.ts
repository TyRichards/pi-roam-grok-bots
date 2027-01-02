// End-to-end test: mentioning bots to other bots and mentioning project sessions by name (e.g. "@Site Migration")
// from a bot, and mentioning a bot from inside a project session, in a real browser on a throwaway Pi.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import * as testing from "@earendil-works/pi-roam/v1/testing";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;

it("mentions bots and cross-project sessions with @ and opens them on click", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-mentions-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	let migrationId!: WorkspaceId;

	const page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it expands bot and cross-project session mentions on workers",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Alex" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				const provider = await testModelProvider(
					server,
					{ workspace: pi, by: me, script: ["Got both mentions."] },
					ctx,
				);
				const model = { provider, model: "faux-1" as never, thinking: "off" as const };
				await server.host.root(async (root) => {
					const things = await root.get(Things, {});
					const by = { kind: "person", person } as const;
					const work = (
						await makeWorkspace(
							things,
							Project,
							{ workspace: pi, name: "Work", input: { folder: "/tmp" }, by },
							root,
						)
					).workspace;
					migrationId = (
						await makeWorkspace(
							things,
							SessionWorkspace,
							{ workspace: work, name: "Site Migration", input: { model }, by },
							root,
						)
					).workspace;
				}, ctx);
				return me;
			},
		},
		context,
	);
	const { browser } = page;
	try {
		await page.open("/?app=pi.coding.app");
		await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
		await browser.click("[data-bots-create]");
		await browser.wait(`document.querySelector('[data-bot="Chief"] a') !== null`);
		await browser.wait(`document.querySelector('[data-bot="Tremolo"] a') !== null`);
		await browser.click('[data-bot="Chief"] a');
		await browser.wait(`document.querySelector("[data-composer-field]") !== null`);

		// 1. Mention another bot (@Tremolo) from Chief: appears in the Bots group with its avatar.
		await browser.click("[data-composer-field]");
		await browser.type("[data-composer-field]", "@Trem");
		await browser.wait(
			`[...document.querySelectorAll('[data-suggestion="Tremolo"]')].some((el) => el.querySelector("[data-bot-avatar]") !== null)`,
		);
		await browser.evaluate(
			`[...document.querySelectorAll('[data-suggestion="Tremolo"]')].find((el) => el.querySelector("[data-bot-avatar]") !== null).click()`,
		);
		await browser.wait(`document.querySelector('[data-composer-field] [data-mention-type="trr.bots.bot"]') !== null`);

		// 2. Mention a session inside a Project (@Site Migration) from Chief: appears once with hint "Work".
		await browser.type("[data-composer-field]", "check @Site Mig");
		await browser.wait(`document.querySelector('[data-suggestion="Site Migration"]') !== null`);
		const migCount = await browser.evaluate<number>(
			`document.querySelectorAll('[data-suggestion="Site Migration"]').length`,
		);
		assert.equal(migCount, 1);
		const migText = await browser.evaluate<string>(
			`document.querySelector('[data-suggestion="Site Migration"]').textContent`,
		);
		assert.match(migText, /Work/);
		await browser.click('[data-suggestion="Site Migration"]');
		await browser.wait(
			`document.querySelector('[data-composer-field] [data-mention-type="trr.bots.session"]') !== null`,
		);

		if (process.env.BOTS_SHOTS) await browser.screenshot(`${process.env.BOTS_SHOTS}/mentions-composer.png`);

		// 3. Send and verify both chips render in the transcript and the worker expands them cleanly.
		await browser.click("[data-composer-send]");
		await browser.wait(`document.body.textContent.includes("Got both mentions.")`);
		assert.equal(
			await browser.evaluate(`document.querySelector('[data-mention-open="trr.bots.bot"]') !== null`),
			true,
		);
		assert.equal(
			await browser.evaluate(`document.querySelector('[data-mention-open="trr.bots.session"]') !== null`),
			true,
		);

		if (process.env.BOTS_SHOTS) await browser.screenshot(`${process.env.BOTS_SHOTS}/mentions-sent.png`);

		// 4. Clicking the sent @Site Migration chip navigates into that project session.
		await browser.click('[data-mention-open="trr.bots.session"]');
		await browser.wait(`location.href.includes(${JSON.stringify(migrationId)})`);
		await browser.wait(`document.querySelector("[data-composer-field]") !== null`);

		// 5. Inside the project session, @Chief finds the bot (even though Chief lives in Global) with no duplicates.
		await browser.click("[data-composer-field]");
		await browser.type("[data-composer-field]", "@Chi");
		await browser.wait(`document.querySelector('[data-suggestion="Chief"] [data-bot-avatar]') !== null`);
		assert.equal(await browser.evaluate<number>(`document.querySelectorAll('[data-suggestion="Chief"]').length`), 1);
		await browser.click('[data-suggestion="Chief"]');
		await browser.wait(`document.querySelector('[data-composer-field] [data-mention-type="trr.bots.bot"]') !== null`);

		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
