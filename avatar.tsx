// A bot's face: its shape in its colour with two slanted eyes, cut out in the page's own dark. It blinks now and then,
// looks around while its agent works, and holds still where the person asked for less motion.

import styles from "./bots.module.css";
import type { Look } from "./contract.ts";
import { FILLS, OUTLINES } from "./shapes.ts";

/** A snowflake's arm: a stem with one pair of twigs. */
const ARM = "M50 50V8M50 27L37 14M50 27L63 14";

export function Avatar({
	look,
	size,
	working = false,
}: {
	readonly look: Pick<Look, "shape" | "color">;
	readonly size: number;
	readonly working?: boolean;
}) {
	const fill = FILLS[look.color];
	// A round face looks up and to the right, its far eye narrowed by the curve; the others look ahead.
	const ball = look.shape === "circle";
	return (
		<svg
			aria-hidden="true"
			className={styles.avatar}
			data-bot-avatar={look.shape}
			data-working={working ? "" : undefined}
			height={size}
			viewBox="0 0 100 100"
			width={size}
		>
			{look.shape === "snowflake" ? (
				<g fill="none" stroke={fill} strokeLinecap="round" strokeWidth="10">
					{[0, 60, 120, 180, 240, 300].map((turn) => (
						<path d={ARM} key={turn} transform={`rotate(${turn + 12} 50 50)`} />
					))}
				</g>
			) : (
				<path d={OUTLINES[look.shape]} fill={fill} />
			)}
			<g className={styles.eyes}>
				{ball ? (
					<>
						<rect height="27" rx="6.2" transform="rotate(-34 55 33)" width="12.4" x="48.8" y="19.5" />
						<rect height="26" rx="4.4" transform="rotate(-36 77 24.5)" width="8.8" x="72.6" y="11.5" />
					</>
				) : (
					<>
						<rect height="23" rx="4.8" transform="rotate(-24 49 45)" width="9.6" x="44.2" y="33.5" />
						<rect height="23" rx="4.8" transform="rotate(-24 68 41)" width="9.6" x="63.2" y="29.5" />
					</>
				)}
			</g>
		</svg>
	);
}
