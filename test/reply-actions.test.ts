// Browser test: Grok-style hover actions to the right of bot bubbles (emoji picker, reply quote bar in the message
// box, and More dropdown with Copy, Copy request ID, Read aloud).
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as testing from "@earendil-works/pi-roam/v1/testing";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const { DESKTOP, openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } = testing;

const FIRST_ANSWER =
	"I can't get in yet: SSH from my computer is being refused right now, which could just mean it's still starting up.";

it(
	"reveals emoji, reply and more beside bot bubbles and quotes replies in the composer",
	{ timeout: 110_000 },
	async () => {
		const top = await mkdtemp(join(tmpdir(), "bots-reply-"));
		const copy = join(top, "grok-bots");
		await cp(HERE, copy, { recursive: true, filter: (path) => basename(path) !== "node_modules" });

		const page = await openPage(
			{
				plugins: [copy, TEST_MODEL_PROVIDER],
				viewport: DESKTOP,
				ownServer: "it replies to bot messages with quoted context",
				as: async (server, ctx) => {
					const { person } = await owner(server, ctx);
					const me = { kind: "person", person, name: "Alex" } as const;
					const { pi } = await testing.thingsStore(server.host, ctx);
					await testModelProvider(
						server,
						{ workspace: pi, by: me, script: [FIRST_ANSWER, "Checking again now."] },
						ctx,
					);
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
			await browser.wait(`document.querySelector('[data-bot="Mission"] a') !== null`);
			await browser.click('[data-bot="Mission"] a');
			await browser.wait(`document.querySelector("[data-composer-field]") !== null`);

			// Send initial message and wait for bot's finished answer bubble.
			await browser.click("[data-composer-field]");
			await browser.type("[data-composer-field]", "Is it back up?");
			await browser.click("[data-composer-send]");
			await browser.wait(
				`document.querySelector('[data-transcript-answer="final"] [data-bots-bubble-actions]') !== null`,
			);

			// Action bar stands to the right of the bot bubble.
			const toRight = await browser.evaluate<boolean>(`(() => {
			const bubble = document.querySelector('[data-transcript-answer="final"]').getBoundingClientRect();
			const bar = document.querySelector('[data-bots-bubble-actions]').getBoundingClientRect();
			return bar.left >= bubble.right - 1;
		})()`);
			assert.equal(toRight, true);

			// 1. Emoji dropdown with 6 quick reactions, and toggling a reaction pill.
			await browser.evaluate(`document.querySelector('[data-bots-action="emoji"]').click()`);
			await browser.wait(`document.querySelector("[data-bots-emoji-menu]") !== null`);
			assert.equal(await browser.evaluate<number>(`document.querySelectorAll("[data-bots-emoji]").length`), 6);
			await shot("ra-emoji");
			await browser.click('[data-bots-emoji="👍"]');
			await browser.wait(`document.querySelector('[data-bots-reaction="👍"]') !== null`);

			// 2. More (⋯) dropdown with Copy, Copy request ID, Read aloud.
			await browser.evaluate(`document.querySelector('[data-bots-action="more"]').click()`);
			await browser.wait(`document.querySelector("[data-bots-more-menu]") !== null`);
			const moreLabels = await browser.evaluate<string[]>(
				`[...document.querySelectorAll("[data-bots-more-item]")].map((el) => el.textContent.trim())`,
			);
			assert.deepEqual(moreLabels, ["Copy", "Copy request ID", "Read aloud"]);
			await shot("ra-more");
			await browser.click('[data-bots-more-item="copy"]');
			await browser.wait(`document.querySelector("[data-bots-more-menu]") === null`);

			// 3. Reply opens the quote bar inside the top of the message box.
			await browser.evaluate(`document.querySelector('[data-bots-action="reply"]').click()`);
			await browser.wait(`document.querySelector("[data-bots-reply-bar]") !== null`);
			const barText = await browser.evaluate<string>(`document.querySelector("[data-bots-reply-bar]").textContent`);
			assert.match(barText, /SSH from my computer/);
			assert.equal(
				await browser.evaluate<boolean>(
					`document.querySelector("[data-composer-field]").hasAttribute("data-bots-replying")`,
				),
				true,
			);
			await shot("ra-reply");

			// 4. Typing a reply and sending prepends the quote and clears the reply bar.
			await browser.type("[data-composer-field]", "Try again in two minutes.");
			await browser.click("[data-composer-send]");
			await browser.wait(`document.querySelector("[data-bots-reply-bar]") === null`);
			await browser.wait(`document.body.textContent.includes("Checking again now.")`);
			const userMessages = await browser.evaluate<string[]>(
				`[...document.querySelectorAll('[data-transcript-user="own"]')].map((el) => el.textContent)`,
			);
			const lastUser = userMessages.at(-1) ?? "";
			assert.match(lastUser, /SSH from my computer/);
			assert.match(lastUser, /Try again in two minutes/);
			await shot("ra-sent");

			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await rm(top, { recursive: true, force: true });
		}
	},
);
