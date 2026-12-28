// A bot's own tools for its tasks, called by a real agent on a throwaway Pi.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const HERE = fileURLToPath(new URL("..", import.meta.url));

it("lets a bot list, add, update and complete its own tasks", { timeout: 110_000 }, async () => {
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
				assert.equal((await h.ask("Your tasks.", context)).status, "done");
				return h.results().at(-1)!.text;
			};
			const read = (text: string) => JSON.parse(text.slice(text.indexOf("{")));
			const all = read(
				await run(`const t = tools; const p = "trr__bots__tasks__";
				const before = await t[p + "list"]({});
				const home = await t[p + "add"]({ title: "Test the kettle" });
				const front = await t[p + "add"]({ title: "Paint the fence (42)", progress: { done: 4, of: 42 }, opens: "https://example.com" });
				const more = await t[p + "update"]({ task: front.task.task, progress: { done: 5, of: 42 } });
				const done = await t[p + "complete"]({ task: home.task.task });
				return { before, more, done, after: await t[p + "list"]({}), tools: Object.keys(t).filter((each) => each.startsWith(p)).sort() };`),
			);
			assert.deepEqual(all.before, { tasks: [] });
			assert.deepEqual(all.more.task.progress, { done: 5, of: 42 });
			assert.deepEqual(all.more.task.link, { kind: "web", url: "https://example.com" });
			assert.deepEqual([all.done.task.done, all.done.left], [true, 1]);
			assert.deepEqual(
				all.after.tasks.map(({ title, done }: { title: string; done: boolean }) => [title, done]),
				[
					["Test the kettle", true],
					["Paint the fence (42)", false],
				],
			);
			const refused = await run(`return await tools.trr__bots__tasks__update({ task: "nope", done: true });`);
			assert.match(refused, /no task nope in your list/);
			const tooFar = await run(
				`return await tools.trr__bots__tasks__add({ title: "x", progress: { done: 3, of: 2 } });`,
			);
			assert.match(tooFar, /at most/);
			for (const verb of ["remove", "move"])
				assert.match(await run(`return await tools.trr__bots__tasks__${verb}({ task: "x" });`), /rror/);
		} finally {
			await h.close(context);
		}
	} finally {
		await t.close(context);
		await rm(top, { recursive: true, force: true });
	}
});
