// Server-enforced and UI-enforced bot ownership: name, avatar, description and instructions (AGENTS.md) are
// controlled by the bot's creator unless the creator turns on "Allow others to edit".
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, MyMarks, type PersonId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import * as testing from "@earendil-works/pi-roam/v1/testing";
import { BotLook, IsBot, PLAIN, type ProfileId, ProfileKind } from "../contract.ts";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, person, refused, TEST_MODEL_PROVIDER, testModelProvider } = testing;

it("locks bot profile edits to the creator until they allow others to edit", { timeout: 110_000 }, async () => {
	const top = await mkdtemp(join(tmpdir(), "bots-owner-"));
	const copy = join(top, "grok-bots");
	await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	let botId!: WorkspaceId;
	let profileId!: ProfileId;
	let creatorPrincipal!: { readonly kind: "person"; readonly person: PersonId; readonly name: string };
	let collabPrincipal!: { readonly kind: "person"; readonly person: PersonId; readonly name: string };

	const page = await openPage(
		{
			plugins: [copy, TEST_MODEL_PROVIDER],
			viewport: DESKTOP,
			ownServer: "it enforces bot creator ownership across two people",
			as: async (server, ctx) => {
				const creator = await owner(server, ctx);
				const { pi } = await testing.thingsStore(server.host, ctx);
				const collab = await person(server, { name: "Jordan", in: [pi], role: "editor" }, ctx);
				creatorPrincipal = { kind: "person", person: creator.person, name: "Alex" };
				collabPrincipal = { kind: "person", person: collab.person, name: "Jordan" };
				const provider = await testModelProvider(server, { workspace: pi, by: creatorPrincipal }, ctx);
				const model = { provider, model: "faux-1" as never, thinking: "off" as const };
				await server.host.root(async (root) => {
					const things = await root.get(Things, {});
					const by = { kind: "person", person: creator.person } as const;
					botId = (
						await makeWorkspace(
							things,
							SessionWorkspace,
							{ workspace: pi, name: "Scout", input: { model }, by },
							root,
						)
					).workspace;
					profileId = (
						await makeThing(
							things,
							ProfileKind,
							{
								workspace: botId,
								name: "Bot profile",
								input: { shape: "square", color: "violet", about: "Owned by Alex." },
								by,
							},
							root,
						)
					).thing;
					await makeThing(
						things,
						InstructionsKind,
						{ workspace: botId, name: "Scout instructions", input: { text: "Stay focused." }, by },
						root,
					);
				}, ctx);
				// Mark Scout as a bot in Jordan's sidebar.
				await server.host.root(
					async (asCollab) => {
						const marks = await asCollab.get(MyMarks, {});
						await marks.set({ workspace: botId, row: botId, mark: IsBot.name, value: true }, asCollab);
						await marks.set(
							{
								workspace: botId,
								row: botId,
								mark: BotLook.name,
								value: JSON.stringify({ ...PLAIN, shape: "square", color: "violet", order: 0 }),
							},
							asCollab,
						);
					},
					ctx,
					{ principal: collabPrincipal },
				);
				// 1. Server-side enforcement: Jordan cannot edit profile or toggle openEdit while openEdit is false.
				await server.host.root(
					async (asCollab) => {
						const held = await asCollab.get(ProfileKind.contract, { workspace: botId, thing: profileId });
						await refused(held.update!({ color: "red" }, asCollab), "forbidden");
						await refused(held.setOpenEdit!({ open: true }, asCollab), "forbidden");
					},
					ctx,
					{ principal: collabPrincipal },
				);
				return collabPrincipal;
			},
		},
		context,
	);
	const { browser } = page;
	try {
		await page.open("/?app=pi.coding.app");
		await browser.wait(`document.querySelector('[data-bot="Scout"] a') !== null`);
		await browser.click('[data-bot="Scout"] a');
		await browser.wait(`document.querySelector("[data-bot-pill]") !== null`);
		await browser.click("[data-bot-pill]");

		// 2. Collaborator sees read-only avatar and description in panel.
		await browser.wait(`document.querySelector("[data-bot-face-readonly]") !== null`);
		await browser.wait(`document.querySelector("[data-bot-about-readonly]")?.textContent.includes("Owned by Alex.")`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-bot-face]") === null`), true);
		assert.equal(await browser.evaluate(`document.querySelector("[data-bot-about]") === null`), true);

		// 3. Collaborator opens Bot settings: name is disabled, Edit instructions & Allow others switch hidden.
		await browser.click("[data-bot-panel-settings]");
		await browser.wait(`document.querySelector("[data-bot-owner-only]") !== null`);
		assert.equal(await browser.evaluate<boolean>(`document.querySelector('input[data-bot-name]').disabled`), true);
		assert.equal(await browser.evaluate(`document.querySelector("[data-bot-instructions]") === null`), true);
		assert.equal(await browser.evaluate(`document.querySelector("[data-bot-open-edit]") === null`), true);

		// 4. Creator turns on "Allow others to edit".
		await page.server.host.root(
			async (asCreator) => {
				const held = await asCreator.get(ProfileKind.contract, { workspace: botId, thing: profileId });
				const updated = await held.setOpenEdit!({ open: true }, asCreator);
				assert.equal(updated.openEdit, true);
			},
			context,
			{ principal: creatorPrincipal },
		);

		// 5. Collaborator's UI unlocks live: name enabled, Edit instructions visible, and server accepts collaborator edit.
		await browser.wait(`document.querySelector("[data-bot-instructions]") !== null`);
		assert.equal(await browser.evaluate<boolean>(`document.querySelector('input[data-bot-name]').disabled`), false);
		await page.server.host.root(
			async (asCollab) => {
				const held = await asCollab.get(ProfileKind.contract, { workspace: botId, thing: profileId });
				const updated = await held.update!({ color: "blue", about: "Updated by Jordan." }, asCollab);
				assert.equal(updated.color, "blue");
				assert.equal(updated.about, "Updated by Jordan.");
			},
			context,
			{ principal: collabPrincipal },
		);

		// 6. Creator turns "Allow others to edit" back off -> collaborator is blocked again.
		await page.server.host.root(
			async (asCreator) => {
				const held = await asCreator.get(ProfileKind.contract, { workspace: botId, thing: profileId });
				await held.setOpenEdit!({ open: false }, asCreator);
			},
			context,
			{ principal: creatorPrincipal },
		);
		await page.server.host.root(
			async (asCollab) => {
				const held = await asCollab.get(ProfileKind.contract, { workspace: botId, thing: profileId });
				await refused(held.update!({ color: "red" }, asCollab), "forbidden");
			},
			context,
			{ principal: collabPrincipal },
		);

		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
