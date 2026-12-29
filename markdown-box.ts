// Markdown in the message box as it is typed: "- " a bullet, "1. " a number, "> " a quote, "# " a headline. The message
// stays the text typed, so what is sent, drafts, undo and copies are Pi Roam's own; only its lines are drawn.
//
// Elanor's editor owns the box's DOM: a flat row of text nodes and chips it writes again after every edit. After each,
// before the page paints, a line with a mark is put in a block of its own (`data-bots-line`, look.module.css), its mark
// hanging out of the text and hidden by a highlight. Before a key that edits, the row is flat again, so the browser
// edits what the editor expects. The editor finds places by `childNodes`, which leaves the blocks out here.
import { useLayoutEffect } from "react";
import { type LineMark, marksOf, nextMark } from "./markdown-lines.ts";

const LINE = "data-bots-line";
const BOX = "[data-composer-field] [data-message]";
const HIGHLIGHT = "bots-mark";
/** What the editor puts beside a chip; no character of the message. */
const NO_WIDTH = /\u200b/g;

/** The box's nodes as the editor made them, a line's block replaced by what is in it. */
function flatNodes(box: Element): ChildNode[] {
	return [...box.children].some(isLine)
		? realNodes(box).flatMap((node) => (isLine(node) ? realNodes(node) : [node]))
		: realNodes(box);
}

/** An element's children, read past the box's own `childNodes`. */
function realNodes(parent: Element): ChildNode[] {
	const nodes: ChildNode[] = [];
	for (let node = parent.firstChild; node !== null; node = node.nextSibling) nodes.push(node);
	return nodes;
}

function isLine(node: Node): node is HTMLElement {
	return node instanceof HTMLElement && node.hasAttribute(LINE);
}

type Point = readonly [Node, number];

/** Runs `change`, which moves the box's text between nodes, and puts the selection back at the same characters. */
function keepingSelection(box: HTMLElement, change: () => void) {
	const selection = document.getSelection();
	const { anchorNode, focusNode } = selection ?? {};
	if (!selection || !anchorNode || !focusNode || !box.contains(anchorNode) || !box.contains(focusNode))
		return change();
	const anchor = placeOf(box, anchorNode, selection.anchorOffset);
	const focus = placeOf(box, focusNode, selection.focusOffset);
	change();
	const [from, to] = [pointOf(box, anchor), pointOf(box, focus)];
	selection.setBaseAndExtent(from[0], from[1], to[0], to[1]);
}

/** Characters before a point, every node that is no text one; a chip's inside is the chip's start. */
function placeOf(box: Element, node: Node, offset: number): number {
	let place = 0;
	const nodes = flatNodes(box);
	const child = node instanceof Text ? undefined : realNodes(node as Element)[offset];
	for (const each of nodes) {
		if (each === node) return place + (node instanceof Text ? offset : 0);
		if (each.contains(node) && each !== node) return place;
		if (child !== undefined && (child === each || child.contains(each))) return place;
		// The end of a line's block: the next line's start.
		if (
			child === undefined &&
			isLine(node) &&
			node.compareDocumentPosition(each) === Node.DOCUMENT_POSITION_FOLLOWING
		)
			return place;
		place += each instanceof Text ? each.length : 1;
	}
	return place;
}

/** The point `place` characters in: where one node ends and the next starts, the later one after a new line. */
function pointOf(box: Element, place: number): Point {
	let left = place;
	const nodes = flatNodes(box);
	for (const [index, node] of nodes.entries()) {
		const length = node instanceof Text ? node.length : 1;
		if (node instanceof Text) {
			const next = nodes[index + 1];
			const lineEnd = left === length && node.data.endsWith("\n") && next !== undefined;
			// The empty last line under a block is the editor's `<br>`: in the block the caret would stand a line higher.
			if (lineEnd && next instanceof HTMLBRElement) return node.parentNode === box ? [node, left] : [next, 0];
			if (left <= length && !(lineEnd && next instanceof Text)) return [node, left];
		} else if (left < length) return [node.parentNode as Node, realNodes(node.parentNode as Element).indexOf(node)];
		left -= length;
	}
	return [box, realNodes(box).length];
}

/** The box's row flat again, as the editor made it: one text node between two chips. */
function flatten(box: HTMLElement) {
	if (![...box.children].some(isLine)) return;
	keepingSelection(box, () => {
		for (const node of realNodes(box)) if (isLine(node)) node.replaceWith(...realNodes(node));
		joinTexts(box);
	});
}

function joinTexts(box: Element) {
	for (const node of realNodes(box)) {
		const before = node.previousSibling;
		if (!(node instanceof Text) || !(before instanceof Text)) continue;
		before.appendData(node.data);
		node.remove();
	}
}

/**
 * The new line that ends `node` in a text of its own: at a block's end it takes no room, and Chromium's Up passes over
 * a text whose last place isn't one for the caret.
 */
function splitEnd(node: ChildNode | null) {
	if (node instanceof Text && node.length > 1 && node.data.endsWith("\n")) node.splitText(node.length - 1);
}

type Line = { readonly nodes: ChildNode[]; text: string };

/** The box's lines, its text nodes cut after each new line that a marked line starts or ends at. */
function linesOf(box: Element): Line[] {
	const lines: Line[] = [{ nodes: [], text: "" }];
	for (const node of realNodes(box)) {
		let rest: ChildNode | undefined = node;
		while (rest instanceof Text) {
			const end: number = rest.data.indexOf("\n") + 1;
			const next: Text | undefined = end > 0 && end < rest.length ? rest.splitText(end) : undefined;
			const line = lines.at(-1) as Line;
			line.nodes.push(rest);
			line.text += rest.data.replace(NO_WIDTH, "");
			if (end > 0) lines.push({ nodes: [], text: "" });
			rest = next;
		}
		if (rest !== undefined) {
			const line = lines.at(-1) as Line;
			line.nodes.push(rest);
			if (rest instanceof HTMLElement && rest.localName !== "br") line.text += "\ufffc";
		}
	}
	return lines;
}

/** The box's text, a chip one character. */
function textOf(box: Element): string {
	return flatNodes(box)
		.map((node) => (node instanceof Text ? node.data.replace(NO_WIDTH, "") : node.nodeName === "BR" ? "" : "\ufffc"))
		.join("");
}

/** Puts each marked line of `box` in its block; answers the ranges of the marks to hide. */
function draw(box: HTMLElement): Range[] {
	if (!marksOf(textOf(box).split("\n")).some(Boolean)) return [];
	const drawn: { readonly block: HTMLElement; readonly mark: LineMark; readonly range: Range }[] = [];
	keepingSelection(box, () => {
		const lines = linesOf(box);
		const marks = marksOf(lines.map(({ text }) => text.replace(/\n$/, "")));
		for (const [index, { nodes, text }] of lines.entries()) {
			const mark = marks[index];
			const first = nodes[0];
			if (mark === undefined || !(first instanceof Text)) continue;
			const block = document.createElement("span");
			block.setAttribute(LINE, mark.kind);
			block.dataset.botsLevel = String(mark.level);
			block.style.setProperty("--bots-level", String(mark.level));
			// The editor's `<br>` after a chip that ends the text would be a line of its own under a block.
			if (!text.endsWith("\n")) block.dataset.botsLast = "";
			first.before(block);
			block.append(...nodes.filter((node) => !(node instanceof HTMLBRElement)));
			const range = document.createRange();
			range.setStart(first, 0);
			range.setEnd(first, mark.length);
			drawn.push({ block, mark, range });
		}
		// The plain lines between two blocks are one text again.
		joinTexts(box);
		for (const { block } of drawn) for (const end of [block.lastChild, block.previousSibling]) splitEnd(end);
	});
	// Read together, then written: one layout for all lines.
	const widths = drawn.map(({ range }) => range.getBoundingClientRect().width);
	for (const [index, { block }] of drawn.entries())
		block.style.setProperty("--bots-mark-width", `${widths[index] ?? 0}px`);
	return drawn.filter(({ mark }) => mark.kind !== "number").map(({ range }) => range);
}

/** The line the caret is in: its text, the caret's place in it, and its block's first text when it has a mark. */
function caretLine(box: HTMLElement) {
	const selection = document.getSelection();
	const node = selection?.isCollapsed ? selection.anchorNode : null;
	if (!selection || !node || !box.contains(node)) return undefined;
	const nodes = flatNodes(box);
	let before = "";
	const place = placeOf(box, node, selection.anchorOffset);
	let left = place;
	for (const each of nodes) {
		if (left <= 0) break;
		before += each instanceof Text ? each.data.slice(0, left) : "\ufffc";
		left -= each instanceof Text ? each.length : 1;
	}
	const start = before.lastIndexOf("\n") + 1;
	const number = before.split("\n").length - 1;
	const lines = textOf(box).split("\n");
	return {
		place,
		start,
		at: before.slice(start).replace(NO_WIDTH, "").length,
		text: lines[number] ?? "",
		mark: marksOf(lines)[number],
	};
}

/** Selects from `from` to `to`, places as `placeOf` counts them. */
function select(box: HTMLElement, from: number, to: number) {
	const [start, end] = [pointOf(box, from), pointOf(box, to)];
	document.getSelection()?.setBaseAndExtent(start[0], start[1], end[0], end[1]);
}

/** Draws the Markdown of one box until stopped. `hide` takes the ranges of its marks after each change. */
function drawMarkdown(box: HTMLElement, hide: (ranges: readonly Range[]) => void): () => void {
	const stop = new AbortController();
	const { signal } = stop;
	let frame = 0;
	let caret: number | undefined;
	Object.defineProperty(box, "childNodes", { configurable: true, get: () => flatNodes(box) });
	const composing = () => box.hasAttribute("data-composing");
	const redraw = () => {
		cancelAnimationFrame(frame);
		frame = 0;
		// An input method's text is its own until it is done.
		if (!composing()) {
			flatten(box);
			hide(draw(box));
		}
		// What this changed is no news.
		changes.takeRecords();
	};
	const changes = new MutationObserver(() => {
		if (frame === 0) redraw();
	});
	const watch = () => changes.observe(box, { childList: true, characterData: true, subtree: true });
	/** Flat until the next edit is done, or the next frame when none comes. */
	const flat = () => {
		if (composing() || frame !== 0) return;
		flatten(box);
		changes.takeRecords();
		frame = requestAnimationFrame(redraw);
	};
	box.addEventListener(
		"keydown",
		(event) => {
			if (event.isComposing || event.defaultPrevented) return;
			const edits =
				event.key.length === 1 ? !event.ctrlKey && !event.metaKey : /^(Backspace|Delete)$/.test(event.key);
			if (edits) flat();
		},
		{ signal },
	);
	// After the editor's own: its value and its flat row are up to date.
	box.addEventListener("input", redraw, { signal });
	box.addEventListener("compositionend", () => queueMicrotask(redraw), { signal });
	box.addEventListener(
		"beforeinput",
		(event) => {
			if (composing() || !event.cancelable) return;
			const line = caretLine(box);
			if (line?.mark === undefined) return;
			const { mark, text } = line;
			const { inputType } = event;
			const newLine = inputType === "insertLineBreak" || inputType === "insertParagraph";
			const empty = text.length === mark.length;
			const { length } = mark;
			// A new line in an empty bullet ends the list; Backspace at a line's start takes its whole mark.
			if (
				(newLine && empty && mark.kind !== "heading") ||
				(/^deleteContentBackward$/.test(inputType) && line.at === length)
			) {
				event.preventDefault();
				event.stopImmediatePropagation();
				queueMicrotask(() => {
					flatten(box);
					select(box, line.place - length, line.place);
					document.execCommand("delete");
				});
				return;
			}
			const next = newLine && line.at >= length ? nextMark(text) : "";
			if (next === "") return;
			// Once the editor, listening on the box, has put the new line in.
			document.addEventListener("beforeinput", () => document.execCommand("insertText", false, next), {
				signal,
				once: true,
			});
		},
		{ signal, capture: true },
	);
	// A point beside a node, as Select all can leave it, as one in the text: the editor counts the flat row's nodes.
	window.addEventListener(
		"selectionchange",
		() => {
			const { anchorNode, focusNode } = document.getSelection() ?? {};
			if ([anchorNode, focusNode].some((node) => node === box || (node && box.contains(node) && isLine(node))))
				if ([...box.children].some(isLine)) keepingSelection(box, () => {});
		},
		{ signal, capture: true },
	);
	// The caret never stands in a hidden mark: Home goes to the text's start, Left from there to the line before.
	document.addEventListener(
		"selectionchange",
		() => {
			if (frame !== 0 || composing() || document.activeElement !== box) return;
			const line = caretLine(box);
			const last = caret;
			caret = line?.place;
			if (line?.mark === undefined || line.at >= line.mark.length) return;
			const text = line.place - line.at + line.mark.length;
			caret = last === text && line.at === line.mark.length - 1 && line.start > 0 ? line.start - 1 : text;
			select(box, caret, caret);
		},
		{ signal },
	);
	watch();
	redraw();
	return () => {
		stop.abort();
		changes.disconnect();
		cancelAnimationFrame(frame);
		flatten(box);
		Reflect.deleteProperty(box, "childNodes");
		hide([]);
	};
}

export function MarkdownBoxHold() {
	useLayoutEffect(() => {
		// Older browsers can't hide a mark without taking it out of the text: they keep it as typed.
		if (typeof Highlight === "undefined" || CSS.highlights === undefined) return;
		const highlight = new Highlight();
		CSS.highlights.set(HIGHLIGHT, highlight);
		const boxes = new Map<HTMLElement, () => void>();
		const look = () => {
			for (const [box, stop] of boxes)
				if (!box.isConnected) {
					stop();
					boxes.delete(box);
				}
			for (const box of document.querySelectorAll<HTMLElement>(BOX)) {
				if (boxes.has(box)) continue;
				let own: readonly Range[] = [];
				const stop = drawMarkdown(box, (ranges) => {
					for (const range of own) highlight.delete(range);
					for (const range of ranges) highlight.add(range);
					own = ranges;
				});
				boxes.set(box, stop);
			}
		};
		look();
		const changes = new MutationObserver(look);
		changes.observe(document.body, { childList: true, subtree: true });
		return () => {
			changes.disconnect();
			for (const stop of boxes.values()) stop();
			CSS.highlights.delete(HIGHLIGHT);
		};
	}, []);
	return null;
}
