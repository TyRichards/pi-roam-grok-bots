// Alt+ArrowUp / Alt+ArrowDown steps through every visible bot and chat session in the sidebar.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import * as testing from "@earendil-works/pi-roam/v1/testing";
import { nextRailIndex } from "../rail-keys.ts";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;

describe("nextRailIndex", () => {
	it("steps up and down and wraps around", () => {
		assert.equal(nextRailIndex(0, 0, 1), -1);
		assert.equal(nextRailIndex(-1, 4, 1), 0);
		assert.equal(nextRailIndex(-1, 4, -1), 3);
		assert.equal(nextRailIndex(0, 4, 1), 1);
		assert.equal(nextRailIndex(3, 4, 1), 0);
		assert.equal(nextRailIndex(0, 4, -1), 3);
		assert.equal(nextRailIndex(2, 4, -1), 1);
	});
});

it("navigates bots, project sessions and other chats with Alt+ArrowUp/Down", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-keys-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	let workId!: WorkspaceId;
	let migrationId!: WorkspaceId;
	let noteId!: WorkspaceId;

	const page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it navigates between sessions",
			as: async (server, ctx) => {
				const { person } = await owner(server, ctx);
				const me = { kind: "person", person, name: "Alex" } as const;
				const { pi } = await testing.thingsStore(server.host, ctx);
				const provider = await testModelProvider(server, { workspace: pi, by: me }, ctx);
				const model = { provider, model: "faux-1" as never, thinking: "off" as const };
				await server.host.root(async (root) => {
					const things = await root.get(Things, {});
					const by = { kind: "person", person } as const;
					workId = (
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
							{ workspace: workId, name: "Site Migration", input: { model }, by },
							root,
						)
					).workspace;
					noteId = (
						await makeWorkspace(
							things,
							SessionWorkspace,
							{ workspace: pi, name: "Quick Note", input: { model }, by },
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
	const press = (key: "ArrowUp" | "ArrowDown") =>
		browser.evaluate(
			`window.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(key)}, altKey: true, bubbles: true, cancelable: true }))`,
		);
	try {
		await page.open("/?app=pi.coding.app");
		await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
		await browser.click("[data-bots-create]");
		await browser.wait(`document.querySelectorAll("[data-bot]").length === 7`);

		// Expand the Work project so Site Migration is visible in the sidebar.
		await browser.wait(
			`document.querySelector('[data-bots-projects] [data-coding-item="${workId}"] button') !== null`,
		);
		await browser.click(`[data-bots-projects] [data-coding-item="${workId}"] button`);
		await browser.wait(
			`[...document.querySelectorAll("[data-bots-projects] a")].some((a) => a.textContent.includes("Site Migration"))`,
		);

		// Start on Chief, focused in the composer field.
		await browser.click('[data-bot="Chief"] a');
		await browser.wait(`document.querySelector('[data-bot="Chief"] a[aria-current="page"]') !== null`);
		await browser.wait(`document.querySelector("[data-composer-field]") !== null`);
		await browser.click("[data-composer-field]");

		// Alt+ArrowDown moves to Tremolo.
		await press("ArrowDown");
		await browser.wait(`document.querySelector('[data-bot="Tremolo"] a[aria-current="page"]') !== null`);

		// Alt+ArrowUp moves back to Chief.
		await press("ArrowUp");
		await browser.wait(`document.querySelector('[data-bot="Chief"] a[aria-current="page"]') !== null`);

		// Alt+ArrowUp from the first bot wraps to the last visible chat (Quick Note in Other chats).
		await press("ArrowUp");
		await browser.wait(`location.href.includes(${JSON.stringify(noteId)})`);

		// Alt+ArrowUp again steps into Site Migration inside the Work project.
		await press("ArrowUp");
		await browser.wait(`location.href.includes(${JSON.stringify(migrationId)})`);

		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
