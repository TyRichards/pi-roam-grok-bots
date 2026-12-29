// Which lines of a message are bullets, numbers, quotes or headlines, and what a new line after one starts with.

export type LineKind = "bullet" | "number" | "quote" | "heading";
export type LineMark = {
	readonly kind: LineKind;
	/** The characters at the line's start that make it one, the space after them included. */
	readonly length: number;
	/** A headline's level, else how deep a list's line is indented (0: not). */
	readonly level: number;
};

const MARK = /^(?:( {0,12})(?:([-*+])|(\d{1,9})[.)]) |(> )|(#{1,6}) )/;
const FENCE = /^ {0,3}(?:```|~~~)/;

/** The mark `line` starts with. */
export function markOf(line: string): LineMark | undefined {
	const found = MARK.exec(line);
	if (found === null) return undefined;
	const [{ length }, spaces = "", bullet, , quote, hashes] = found;
	if (hashes !== undefined) return { kind: "heading", length, level: hashes.length };
	if (quote !== undefined) return { kind: "quote", length, level: 0 };
	return { kind: bullet === undefined ? "number" : "bullet", length, level: Math.floor(spaces.length / 2) };
}

/** The mark of each of `lines`; none inside a code fence. */
export function marksOf(lines: readonly string[]): (LineMark | undefined)[] {
	let code = false;
	return lines.map((line) => {
		if (FENCE.test(line)) {
			code = !code;
			return undefined;
		}
		return code ? undefined : markOf(line);
	});
}

/** What the line after `line` starts with: the next bullet, number or quote; nothing after a headline. */
export function nextMark(line: string): string {
	const mark = markOf(line);
	if (mark === undefined || mark.kind === "heading") return "";
	const text = line.slice(0, mark.length);
	return mark.kind === "number" ? text.replace(/\d+/, (count) => String(Number(count) + 1)) : text;
}
