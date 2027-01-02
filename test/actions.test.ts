// A bot's sidebar quick-action buttons: set via agent tools, shown above Tasks in its panel, and clicking sends the prompt.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { ActionsKind } from "../contract.ts";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testHarness, testModelProvider, testServer } = testing;

it("lets a bot list and set its own sidebar quick actions", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	const t = await testServer({ plugins: [copy, TEST_MODEL_PROVIDER] }, context);
	try {
		const h = await testHarness(t, { plugins: [copy] }, context);
		try {
			const run = async (code: string): Promise<string> => {
				h.respond([
					fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
					fauxAssistantMessage([fauxText("Done.")]),
				]);
				assert.equal((await h.ask("Your quick actions.", context)).status, "done");
				return h.results().at(-1)!.text;
			};
			const read = (text: string) => JSON.parse(text.slice(text.indexOf("{")));
			const all = read(
				await run(`const t = tools; const p = "trr__bots__actions__";
				const before = await t[p + "list"]({});
				const created = await t[p + "set"]({
					title: "Quick Start",
					actions: [
						{ label: "New Note", prompt: "Start a new note." },
						{ label: "New Draft", prompt: "Start a new draft." },
					],
				});
				const updated = await t[p + "set"]({
					actions: [{ label: "Only One", prompt: "Run the single action." }],
				});
				const cleared = await t[p + "set"]({ actions: [] });
				return { before, created, updated, cleared, after: await t[p + "list"]({}) };`),
			);
			assert.deepEqual(all.before, { title: "", actions: [] });
			assert.equal(all.created.title, "Quick Start");
			assert.deepEqual(
				all.created.actions.map((each: { label: string; prompt: string }) => [each.label, each.prompt]),
				[
					["New Note", "Start a new note."],
					["New Draft", "Start a new draft."],
				],
			);
			assert.equal(all.updated.title, "Quick Start");
			assert.equal(all.updated.actions.length, 1);
			assert.equal(all.updated.actions[0].label, "Only One");
			assert.deepEqual(all.cleared.actions, []);
			assert.deepEqual(all.after, { title: "Quick Start", actions: [] });
		} finally {
			await h.close(context);
		}
	} finally {
		await t.close(context);
		await rm(top, { recursive: true, force: true });
	}
});

it("shows quick-action buttons above Tasks and sends their prompt on click", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	let me!: {
		readonly kind: "person";
		readonly person: Awaited<ReturnType<typeof owner>>["person"];
		readonly name: string;
	};
	let srv!: Awaited<ReturnType<typeof testServer>>;
	const page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it makes sessions with workers",
			as: async (server, ctx) => {
				srv = server;
				const { person } = await owner(server, ctx);
				me = { kind: "person", person, name: "User" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				await testModelProvider(server, { workspace: pi, by: me, script: ["Ready with your questions!"] }, ctx);
				return me;
			},
		},
		context,
	);
	try {
		const { browser } = page;
		const shows = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
		const gone = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`);
		await page.open("/?app=pi.coding.app");
		await shows("[data-bots-create]:not([disabled])");
		await browser.click("[data-bots-create]");
		await browser.wait(`document.querySelectorAll("[data-bot]").length === 7`);
		await gone("[data-bots-setup]");
		await browser.click('[data-bot="Chief"] a');
		await shows("[data-bot-pill]");

		// Find Chief's session workspace id from the URL and attach quick actions to it.
		const sessionId = (await browser.evaluate(`(() => {
			const url = new URL(location.href);
			return url.searchParams.get("workspace") ?? url.pathname.split("/").filter(Boolean).at(-1);
		})()`)) as string;
		assert.ok(sessionId);
		await srv.host.root(async (root) => {
			const { make } = await testing.thingsStore(srv.host, root);
			await make(
				{
					workspace: sessionId as Parameters<typeof make>[0]["workspace"],
					kind: ActionsKind.name,
					name: "Quick Start",
					by: { kind: "person", person: me.person },
					input: {
						title: "Quick Start",
						actions: [
							{ label: "New Note", prompt: "Start a new note." },
							{ label: "New Draft", prompt: "Start a new draft." },
						],
					},
				},
				root,
			);
			const list = await root.get(ThingsList, {
				workspace: sessionId as Parameters<typeof make>[0]["workspace"],
				kind: ActionsKind.name,
				from: "",
			});
			const watched = await list.list.watch(root);
			await watched.stop();
			assert.ok(watched.value.rows.some((row) => idOf(ActionsKind, row) !== undefined));
		}, context);

		await browser.click("[data-bot-pill]");
		await shows("[data-bot-actions]");
		assert.equal(
			await browser.evaluate(
				`[...document.querySelectorAll("[data-bot-panel] h3")].map((each) => each.textContent).join()`,
			),
			"About,Quick Start,Tasks,Routines",
		);
		await browser.click("[data-bot-actions] button");
		await browser.wait(`document.body.textContent.includes("Start a new note.")`);
		await browser.wait(`document.body.textContent.includes("Ready with your questions!")`);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
