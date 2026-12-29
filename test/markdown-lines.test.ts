import assert from "node:assert/strict";
import { it } from "node:test";
import { markOf, marksOf, nextMark } from "../markdown-lines.ts";

it("knows a line's mark once its space is typed", () => {
	assert.deepEqual(markOf("- a"), { kind: "bullet", length: 2, level: 0 });
	assert.deepEqual(markOf("  * a"), { kind: "bullet", length: 4, level: 1 });
	assert.deepEqual(markOf("12. a"), { kind: "number", length: 4, level: 0 });
	assert.deepEqual(markOf("> a"), { kind: "quote", length: 2, level: 0 });
	assert.deepEqual(markOf("## a"), { kind: "heading", length: 3, level: 2 });
	for (const plain of ["-", "-a", "1.", "3.5 km", "#tag", ">", "####### a", "a - b", ""])
		assert.equal(markOf(plain), undefined, plain);
});

it("leaves code alone", () => {
	const kinds = marksOf(["- a", "```", "# comment", "```", "# b"]).map((mark) => mark?.kind);
	assert.deepEqual(kinds, ["bullet", undefined, undefined, undefined, "heading"]);
});

it("goes on with a list or a quote", () => {
	assert.deepEqual(["- a", "  - a", "9. a", "2) a", "> a", "# a", "a"].map(nextMark), [
		"- ",
		"  - ",
		"10. ",
		"3) ",
		"> ",
		"",
		"",
	]);
});
