// Where the page turns into a phone. Pi Roam does it below 48rem, which half a tiled screen is too; this look keeps its
// sidebar beside the chat down to 30rem. Pi Roam has no setting for it, so the page's one question ("(width < 48rem)") is
// answered for 30rem here, in its scripts and its style sheets alike, until the returned function puts both back. A
// later Pi Roam asking another question simply gets its own answer again.
const STOCK = "(width < 48rem)";
const OURS = "(width < 30rem)";

export function movePhoneBreakpoint(): () => void {
	const scripts = moveInScripts();
	const sheets = moveInSheets();
	return () => {
		sheets();
		scripts();
	};
}

function moveInScripts(): () => void {
	const own = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches");
	const read = own?.get;
	if (own === undefined || read === undefined) return () => undefined;
	const ours = matchMedia(OURS);
	// Whoever listens has read the answer first, so the lists to tell of a change are the ones read.
	const asked = new Set<MediaQueryList>();
	const tell = () => {
		for (const list of asked) list.dispatchEvent(new Event("change"));
	};
	Object.defineProperty(MediaQueryList.prototype, "matches", {
		...own,
		get(this: MediaQueryList) {
			if (this.media !== STOCK) return read.call(this);
			asked.add(this);
			return read.call(ours);
		},
	});
	ours.addEventListener("change", tell);
	return () => {
		ours.removeEventListener("change", tell);
		Object.defineProperty(MediaQueryList.prototype, "matches", own);
		tell();
	};
}

function moveInSheets(): () => void {
	const moved = new Map<CSSMediaRule, string>();
	const seen = new WeakSet<CSSStyleSheet>();
	const visit = (rules: CSSRuleList) => {
		for (const rule of rules) {
			if (rule instanceof CSSMediaRule) {
				const { mediaText } = rule.media;
				const next = mediaText.replace(/(?<=width\s*(?:<|>=)\s*)48rem/g, "30rem");
				if (next !== mediaText) {
					moved.set(rule, mediaText);
					rule.media.mediaText = next;
				}
			}
			if ("cssRules" in rule) visit(rule.cssRules as CSSRuleList);
		}
	};
	const look = () => {
		for (const sheet of document.styleSheets) {
			if (seen.has(sheet)) continue;
			try {
				visit(sheet.cssRules);
				seen.add(sheet);
			} catch {
				// Another origin's sheet, or one still loading: the latter is met again once it has loaded.
			}
		}
	};
	look();
	// A plugin turned on or updated brings its sheets later.
	const loaded = (event: Event) => {
		if (event.target instanceof HTMLLinkElement) look();
	};
	document.addEventListener("load", loaded, true);
	return () => {
		document.removeEventListener("load", loaded, true);
		for (const [rule, text] of moved) rule.media.mediaText = text;
	};
}
