// A bot's face: its shape in its colour with two eyes, cut out in the page's own dark. How it moves is face.ts's; where
// the person asked for less motion it holds still.
import { useEffect, useRef } from "react";
import styles from "./bots.module.css";
import type { Look } from "./contract.ts";
import { bodyTurn, eyesPath, Face, restOf } from "./face.ts";
import { FILLS, OUTLINES } from "./shapes.ts";

/** A snowflake's arm: a stem with one pair of twigs. */
const ARM = "M50 50V8M50 27L37 14M50 27L63 14";

export function Avatar({
	look: { shape, color },
	size,
	working = false,
}: {
	readonly look: Pick<Look, "shape" | "color">;
	readonly size: number;
	readonly working?: boolean;
}) {
	const fill = FILLS[color];
	const svg = useRef<SVGSVGElement>(null);
	const all = useRef<SVGGElement>(null);
	const body = useRef<SVGGElement>(null);
	const eyes = useRef<SVGPathElement>(null);
	const face = useRef<Face>(undefined);
	const now = useRef({ shape, working });
	useEffect(() => {
		now.current = { shape, working };
		face.current?.shape(shape);
		face.current?.work(working);
	}, [shape, working]);
	useEffect(() => {
		const less = matchMedia("(prefers-reduced-motion: reduce)");
		if (svg.current === null || all.current === null || body.current === null || eyes.current === null) return;
		const drawn = { eyes: eyes.current, body: body.current, all: all.current };
		const picture = svg.current;
		// The whole row, tile or button it stands in is what the pointer visits.
		const host: Element = picture.closest("a, button") ?? picture;
		const visit = (event: Event) => {
			if (!(event instanceof PointerEvent) || event.pointerType === "touch") return;
			const { left, top, width, height } = picture.getBoundingClientRect();
			face.current?.look([(event.clientX - left) / width - 0.5, (event.clientY - top) / height - 0.5]);
		};
		const leave = () => face.current?.look(undefined);
		const start = () => {
			face.current?.stop();
			face.current = less.matches ? undefined : new Face(drawn, now.current.shape);
			face.current?.work(now.current.working);
		};
		start();
		less.addEventListener("change", start);
		host.addEventListener("pointermove", visit);
		host.addEventListener("pointerleave", leave);
		return () => {
			less.removeEventListener("change", start);
			host.removeEventListener("pointermove", visit);
			host.removeEventListener("pointerleave", leave);
			face.current?.stop();
			face.current = undefined;
		};
	}, []);
	const rest = restOf(shape);
	return (
		<svg
			aria-hidden="true"
			className={styles.avatar}
			data-bot-avatar={shape}
			data-working={working ? "" : undefined}
			height={size}
			ref={svg}
			viewBox="0 0 100 100"
			width={size}
		>
			<g ref={all}>
				<g ref={body} transform={bodyTurn(shape, rest)}>
					{shape === "snowflake" ? (
						<g fill="none" stroke={fill} strokeLinecap="round" strokeWidth="10">
							{[0, 60, 120, 180, 240, 300].map((turn) => (
								<path d={ARM} key={turn} transform={`rotate(${turn + 12} 50 50)`} />
							))}
						</g>
					) : (
						<path d={OUTLINES[shape]} fill={fill} />
					)}
				</g>
				<path className={styles.eyes} d={eyesPath(shape, rest)} ref={eyes} />
			</g>
		</svg>
	);
}
