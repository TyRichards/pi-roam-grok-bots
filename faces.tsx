// The shapes and colours to pick a bot's face from: in its editor, and behind the face in its panel.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { Avatar } from "./avatar.tsx";
import styles from "./bots.module.css";
import { COLORS, type Look, SHAPES } from "./contract.ts";
import { messages, NAMES } from "./messages.ts";
import { FILLS } from "./shapes.ts";

export function Faces({ look, onLook }: { readonly look: Look; readonly onLook: (look: Look) => void }) {
	const { t } = useMessages(messages);
	return (
		<>
			<fieldset className={styles.shapes}>
				<legend className={styles.hidden}>{t("shape")}</legend>
				{SHAPES.map((shape) => (
					<button
						aria-label={NAMES.shapes[shape]}
						aria-pressed={look.shape === shape}
						className={styles.choice}
						data-bot-shape={shape}
						key={shape}
						onClick={() => onLook({ ...look, shape })}
						type="button"
					>
						<Avatar look={{ shape, color: look.color }} size={40} />
					</button>
				))}
			</fieldset>
			<fieldset className={styles.colors}>
				<legend className={styles.hidden}>{t("color")}</legend>
				{COLORS.map((color) => (
					<button
						aria-label={NAMES.colors[color]}
						aria-pressed={look.color === color}
						className={styles.choice}
						data-bot-color={color}
						key={color}
						onClick={() => onLook({ ...look, color })}
						type="button"
					>
						<span className={styles.swatch} style={{ background: FILLS[color] }} />
					</button>
				))}
			</fieldset>
		</>
	);
}
