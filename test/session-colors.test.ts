// Browser test: regular sessions (in Projects and Other chats) show color-coded rounded squares, can be colored
// from their ⋯ / right-click menu using the 11 Grok Bot colors, and stay accessible as colored squares when the
// sidebar is collapsed.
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
import { FILLS } from "../shapes.ts";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;

it(
	"colors regular sessions from their menu and keeps them accessible when collapsed",
	{ timeout: 110_000 },
	async () => {
		const top = await mkdtemp(join(tmpdir(), "bots-colors-"));
		const copy = join(top, "grok-bots");
		await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
		let workId!: WorkspaceId;
		let migrationId!: WorkspaceId;
		let noteId!: WorkspaceId;

		const page = await openPage(
			{
				plugins: [copy, TEST_MODEL_PROVIDER],
				viewport: DESKTOP,
				ownServer: "it colors sessions and opens them from the collapsed sidebar",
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
		const shot = async (name: string) => {
			if (process.env.BOTS_SHOTS) await browser.screenshot(`${process.env.BOTS_SHOTS}/${name}.png`);
		};
		try {
			await page.open("/?app=pi.coding.app");
			await browser.wait(`document.querySelector("[data-bots-create]:not([disabled])") !== null`);
			await browser.click("[data-bots-create]");
			await browser.wait(`document.querySelectorAll("[data-bot]").length === 7`);

			// Expand Work project so Site Migration is visible.
			await browser.wait(
				`document.querySelector('[data-bots-projects] [data-coding-item="${workId}"] button') !== null`,
			);
			await browser.click(`[data-bots-projects] [data-coding-item="${workId}"] button`);
			await browser.wait(`document.querySelector('[data-coding-row="${migrationId}"]') !== null`);
			await browser.wait(`document.querySelector('[data-coding-row="${noteId}"]') !== null`);

			// Open Site Migration's right-click menu, click "Color", pick orange.
			await browser.evaluate(
				`document.querySelector('[data-coding-row="${migrationId}"]').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 360 }))`,
			);
			await browser.wait(
				`[...document.querySelectorAll('[role="menuitem"]')].some((el) => el.textContent.trim() === "Color")`,
			);
			await browser.evaluate(
				`[...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "Color").click()`,
			);
			await browser.wait(`document.querySelector("[data-session-color-picker]") !== null`);
			assert.equal(await browser.evaluate<number>(`document.querySelectorAll("[data-color-swatch]").length`), 11);
			await shot("sc-picker");
			await browser.click('[data-color-swatch="orange"]');
			await browser.wait(`document.querySelector("[data-session-color-picker]") === null`);

			// Open Quick Note's right-click menu, click "Color", pick teal.
			await browser.evaluate(
				`document.querySelector('[data-coding-row="${noteId}"]').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 420 }))`,
			);
			await browser.wait(
				`[...document.querySelectorAll('[role="menuitem"]')].some((el) => el.textContent.trim() === "Color")`,
			);
			await browser.evaluate(
				`[...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "Color").click()`,
			);
			await browser.wait(`document.querySelector("[data-session-color-picker]") !== null`);
			await browser.click('[data-color-swatch="teal"]');
			await browser.wait(`document.querySelector("[data-session-color-picker]") === null`);

			// Verify expanded rows picked up the CSS custom properties.
			await browser.wait(
				`getComputedStyle(document.querySelector('[data-coding-row="${migrationId}"]')).getPropertyValue("--session-color").trim() === "${FILLS.orange}"`,
			);
			await browser.wait(
				`getComputedStyle(document.querySelector('[data-coding-row="${noteId}"]')).getPropertyValue("--session-color").trim() === "${FILLS.teal}"`,
			);
			await shot("sc-expanded");

			// Collapse the sidebar and verify both regular sessions are visible as colored rounded squares.
			await browser.click('button[aria-label="Collapse sidebar"]');
			await browser.wait(`document.querySelector("[data-coding-sidebar][data-collapsed]") !== null`);
			await browser.wait(
				`document.querySelector('[data-bots-session="${migrationId}"] [data-session-color="orange"]') !== null`,
			);
			await browser.wait(
				`document.querySelector('[data-bots-session="${noteId}"] [data-session-color="teal"]') !== null`,
			);
			assert.equal(
				await browser.evaluate<boolean>(
					`document.querySelector('[data-bots-session="${migrationId}"] a').getClientRects().length > 0`,
				),
				true,
			);

			// Click Site Migration's square in the collapsed sidebar to open it.
			await browser.click(`[data-bots-session="${migrationId}"] a`);
			await browser.wait(`location.href.includes(${JSON.stringify(migrationId)})`);
			await browser.wait(
				`document.querySelector('[data-bots-session="${migrationId}"] a[aria-current="page"]') !== null`,
			);
			await shot("sc-collapsed");

			// Alt+ArrowDown while collapsed moves to Quick Note.
			await browser.evaluate(
				`window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }))`,
			);
			await browser.wait(`location.href.includes(${JSON.stringify(noteId)})`);

			// Reload and verify colors persist.
			await page.open("/?app=pi.coding.app");
			await browser.wait(
				`document.querySelector('[data-bots-session="${migrationId}"] [data-session-color="orange"]') !== null`,
			);
			await browser.wait(
				`document.querySelector('[data-bots-session="${noteId}"] [data-session-color="teal"]') !== null`,
			);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await rm(top, { recursive: true, force: true });
		}
	},
);
