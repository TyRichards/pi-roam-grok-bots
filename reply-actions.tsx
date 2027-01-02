// Grok-style hover actions to the right of every bot bubble (emoji reaction, reply, more dropdown) and the reply
// quote bar inside the top of the message box.
import { Popover } from "@earendil-works/elanor-react";
import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { AnswerFootProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./bots.module.css";
import { messages } from "./messages.ts";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
const REACTIONS_KEY = "trr.bots.reactions";

type ActiveReply = {
	readonly key: string;
	readonly preview: string;
	readonly quote: (() => void) | null;
};

let activeReply: ActiveReply | null = null;
const replyListeners = new Set<() => void>();

function setActiveReply(next: ActiveReply | null): void {
	if (activeReply === next) return;
	activeReply = next;
	for (const listener of replyListeners) listener();
}

function subscribeReply(listener: () => void): () => void {
	replyListeners.add(listener);
	return () => replyListeners.delete(listener);
}

function getActiveReply(): ActiveReply | null {
	return activeReply;
}

type ReactionStore = Readonly<Record<string, readonly string[]>>;
const reactionListeners = new Set<() => void>();
let reactionCache: ReactionStore | undefined;

function readReactions(): ReactionStore {
	if (reactionCache !== undefined) return reactionCache;
	try {
		const raw = localStorage.getItem(REACTIONS_KEY);
		const parsed: unknown = raw === null ? {} : JSON.parse(raw);
		reactionCache = typeof parsed === "object" && parsed !== null ? (parsed as ReactionStore) : {};
	} catch {
		reactionCache = {};
	}
	return reactionCache;
}

function toggleReaction(key: string, emoji: string): void {
	const current = readReactions();
	const existing = current[key] ?? [];
	const nextList = existing.includes(emoji) ? existing.filter((item) => item !== emoji) : [...existing, emoji];
	const next: Record<string, readonly string[]> = { ...current };
	if (nextList.length === 0) delete next[key];
	else next[key] = nextList;
	reactionCache = next;
	try {
		localStorage.setItem(REACTIONS_KEY, JSON.stringify(next));
	} catch {
		// Ignore storage quota / private mode failures.
	}
	for (const listener of reactionListeners) listener();
}

function subscribeReactions(listener: () => void): () => void {
	reactionListeners.add(listener);
	return () => reactionListeners.delete(listener);
}

/** Strips Markdown syntax into a clean single-line snippet for the reply quote bar and Read aloud. */
function plainSnippet(markdown: string): string {
	return markdown
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
		.replace(/(\*\*|__|~~|\*|_)(.*?)\1/g, "$2")
		.replace(/\s+/g, " ")
		.trim();
}

function SmileyPlusIcon() {
	return (
		<svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
			<path
				d="M12 21a9 9 0 1 1 8.485-12M19 14v6m-3-3h6M8.5 14.5c.9 1.3 2.1 2 3.5 2 1.1 0 2.1-.4 2.9-1.2"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.75"
			/>
			<circle cx="9" cy="10" fill="currentColor" r="1.15" />
			<circle cx="15" cy="10" fill="currentColor" r="1.15" />
		</svg>
	);
}

function ReplyArrowIcon({ size = 16 }: { readonly size?: number }) {
	return (
		<svg aria-hidden="true" fill="none" height={size} viewBox="0 0 24 24" width={size}>
			<path
				d="M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.75"
			/>
		</svg>
	);
}

function MoreDotsIcon() {
	return (
		<svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 24 24" width="16">
			<circle cx="6" cy="12" r="1.6" />
			<circle cx="12" cy="12" r="1.6" />
			<circle cx="18" cy="12" r="1.6" />
		</svg>
	);
}

function CopyGlyph() {
	return (
		<svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
			<rect height="13" rx="2.5" stroke="currentColor" strokeWidth="1.75" width="13" x="8" y="8" />
			<path
				d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"
				stroke="currentColor"
				strokeLinecap="round"
				strokeWidth="1.75"
			/>
		</svg>
	);
}

function IdGlyph() {
	return (
		<svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
			<rect height="16" rx="3" stroke="currentColor" strokeWidth="1.75" width="18" x="3" y="4" />
			<path
				d="M8 9v6M12 9h2.5a2.5 2.5 0 0 1 0 5H12V9z"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.65"
			/>
		</svg>
	);
}

function SpeakerGlyph() {
	return (
		<svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.75"
			/>
		</svg>
	);
}

function CheckGlyph() {
	return (
		<svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M5 12.5l4.5 4.5L19 7.5"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
		</svg>
	);
}

/** Replaces Pi Roam's `AnswerFoot` with Grok-style hover actions to the right of the bubble (emoji, reply, more). */
export function BotAnswerFoot({ answer, quote }: AnswerFootProps) {
	const { t } = useMessages(messages);
	const allReactions = useSyncExternalStore(subscribeReactions, readReactions, readReactions);
	const reactions = allReactions[answer.key] ?? [];
	const [emojiOpen, setEmojiOpen] = useState(false);
	const [moreOpen, setMoreOpen] = useState(false);
	const [copiedWhat, setCopiedWhat] = useState<"text" | "id" | null>(null);
	const [speaking, setSpeaking] = useState(false);

	useEffect(() => {
		if (copiedWhat === null) return;
		const timer = setTimeout(() => setCopiedWhat(null), 1500);
		return () => clearTimeout(timer);
	}, [copiedWhat]);

	const copyValue = async (value: string, kind: "text" | "id") => {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			// Clipboard API may be unavailable in restricted contexts.
		}
		setCopiedWhat(kind);
		setMoreOpen(false);
	};

	const readAloud = () => {
		setMoreOpen(false);
		if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
		if (speaking) {
			window.speechSynthesis.cancel();
			setSpeaking(false);
			return;
		}
		window.speechSynthesis.cancel();
		const text = plainSnippet(answer.markdown);
		if (!text) return;
		const utterance = new SpeechSynthesisUtterance(text);
		utterance.onend = () => setSpeaking(false);
		utterance.onerror = () => setSpeaking(false);
		setSpeaking(true);
		window.speechSynthesis.speak(utterance);
	};

	const startReply = () => {
		const preview = plainSnippet(answer.markdown) || answer.markdown.trim();
		setActiveReply({ key: answer.key, preview, quote });
		const prompt = document.querySelector<HTMLElement>("[data-composer-field] [data-message]");
		prompt?.focus();
	};

	const menuOpen = emojiOpen || moreOpen;

	return (
		<>
			<div className={styles.bubbleActions} data-bots-bubble-actions="" data-open={menuOpen ? "" : undefined}>
				<Popover.Root onOpenChange={setEmojiOpen} open={emojiOpen}>
					<Popover.Trigger
						aria-label={t("addReaction")}
						className={styles.bubbleActionBtn}
						data-bots-action="emoji"
						title={t("addReaction")}
					>
						<SmileyPlusIcon />
					</Popover.Trigger>
					<Popover.Portal>
						<Popover.Positioner align="start" collisionPadding={8} side="bottom" sideOffset={6}>
							<Popover.Popup aria-label={t("addReaction")} className={styles.emojiBar} data-bots-emoji-menu="">
								{QUICK_EMOJIS.map((emoji) => {
									const active = reactions.includes(emoji);
									return (
										<button
											aria-pressed={active}
											className={styles.emojiBtn}
											data-bots-emoji={emoji}
											data-selected={active ? "" : undefined}
											key={emoji}
											onClick={() => {
												toggleReaction(answer.key, emoji);
												setEmojiOpen(false);
											}}
											type="button"
										>
											{emoji}
										</button>
									);
								})}
							</Popover.Popup>
						</Popover.Positioner>
					</Popover.Portal>
				</Popover.Root>

				{quote === null ? null : (
					<button
						aria-label={t("reply")}
						className={styles.bubbleActionBtn}
						data-bots-action="reply"
						onClick={startReply}
						title={t("reply")}
						type="button"
					>
						<ReplyArrowIcon />
					</button>
				)}

				<Popover.Root onOpenChange={setMoreOpen} open={moreOpen}>
					<Popover.Trigger
						aria-label={t("moreActions")}
						className={styles.bubbleActionBtn}
						data-bots-action="more"
						title={t("moreActions")}
					>
						<MoreDotsIcon />
					</Popover.Trigger>
					<Popover.Portal>
						<Popover.Positioner align="start" collisionPadding={8} side="bottom" sideOffset={6}>
							<Popover.Popup aria-label={t("moreActions")} className={styles.moreMenu} data-bots-more-menu="">
								<button
									className={styles.moreMenuItem}
									data-bots-more-item="copy"
									onClick={() => void copyValue(answer.markdown, "text")}
									type="button"
								>
									{copiedWhat === "text" ? <CheckGlyph /> : <CopyGlyph />}
									<span>{copiedWhat === "text" ? t("copied") : t("copyText")}</span>
								</button>
								<button
									className={styles.moreMenuItem}
									data-bots-more-item="copy-id"
									onClick={() => void copyValue(answer.key, "id")}
									type="button"
								>
									{copiedWhat === "id" ? <CheckGlyph /> : <IdGlyph />}
									<span>{copiedWhat === "id" ? t("copied") : t("copyRequestId")}</span>
								</button>
								<button
									className={styles.moreMenuItem}
									data-bots-more-item="read-aloud"
									onClick={readAloud}
									type="button"
								>
									<SpeakerGlyph />
									<span>{speaking ? t("stopReading") : t("readAloud")}</span>
								</button>
							</Popover.Popup>
						</Popover.Positioner>
					</Popover.Portal>
				</Popover.Root>
			</div>

			{reactions.length === 0 ? null : (
				<div className={styles.reactionRow} data-bots-reactions="">
					{reactions.map((emoji) => (
						<button
							aria-label={emoji}
							className={styles.reactionPill}
							data-bots-reaction={emoji}
							key={emoji}
							onClick={() => toggleReaction(answer.key, emoji)}
							type="button"
						>
							<span>{emoji}</span>
							<span className={styles.reactionCount}>1</span>
						</button>
					))}
				</div>
			)}
		</>
	);
}

/** Moves the DOM selection to offset 0 inside `prompt` so Pi Roam's native quote inserts before the user's text. */
function placeCaretAtStart(prompt: HTMLElement): void {
	const selection = document.getSelection();
	if (selection === null) return;
	const range = document.createRange();
	range.setStart(prompt, 0);
	range.collapse(true);
	selection.removeAllRanges();
	selection.addRange(range);
}

/** Page hold: portals the reply quote bar into the active composer and prepends the quote on send. */
export function ReplyHold() {
	const { t } = useMessages(messages);
	const reply = useSyncExternalStore(subscribeReply, getActiveReply, getActiveReply);
	const [field, setField] = useState<HTMLElement | null>(null);

	useEffect(() => {
		if (reply === null) {
			setField(null);
			return;
		}
		const find = () => {
			const next = document.querySelector<HTMLElement>("[data-composer-field]");
			setField((prev) => {
				if (prev !== null && prev !== next) setActiveReply(null);
				return next;
			});
		};
		find();
		const observer = new MutationObserver(find);
		observer.observe(document.body, { childList: true, subtree: true });
		return () => observer.disconnect();
	}, [reply]);

	useEffect(() => {
		if (field === null || reply === null) return;
		field.setAttribute("data-bots-replying", "");
		field.style.setProperty("--bots-reply-asks", JSON.stringify(t("replyPlaceholder")));
		return () => {
			field.removeAttribute("data-bots-replying");
			field.style.removeProperty("--bots-reply-asks");
		};
	}, [field, reply, t]);

	useEffect(() => {
		if (field === null || reply === null) return;
		const prependQuote = () => {
			const prompt = field.querySelector<HTMLElement>("[data-message]");
			if (prompt === null || prompt.hasAttribute("data-empty")) return;
			const current = getActiveReply();
			if (current === null) return;
			placeCaretAtStart(prompt);
			current.quote?.();
			setActiveReply(null);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				if (document.querySelector('[role="listbox"], [role="menu"]') !== null) return;
				setActiveReply(null);
				return;
			}
			if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
			if (!(event.target instanceof Node) || !field.contains(event.target)) return;
			if (document.querySelector('[role="listbox"]') !== null) return;
			prependQuote();
		};
		const onClick = (event: MouseEvent) => {
			if (!(event.target instanceof Element)) return;
			if (event.target.closest("[data-composer-send]") === null) return;
			if (!field.contains(event.target)) return;
			prependQuote();
		};
		window.addEventListener("keydown", onKeyDown, true);
		window.addEventListener("click", onClick, true);
		return () => {
			window.removeEventListener("keydown", onKeyDown, true);
			window.removeEventListener("click", onClick, true);
		};
	}, [field, reply]);

	if (reply === null || field === null) return null;
	return createPortal(
		<div className={styles.replyBar} data-bots-reply-bar="">
			<span className={styles.replyBarIcon}>
				<ReplyArrowIcon size={14} />
			</span>
			<span className={styles.replyBarText}>{`"${reply.preview}"`}</span>
			<button
				aria-label={t("cancelReply")}
				className={styles.replyBarClose}
				data-bots-reply-cancel=""
				onClick={() => setActiveReply(null)}
				type="button"
			>
				<CloseIcon />
			</button>
		</div>,
		field,
	);
}
