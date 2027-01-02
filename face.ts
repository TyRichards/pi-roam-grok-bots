// A bot's face as a ball: two eyes painted on it, turned with the head and drawn as they are seen from the front, so an
// eye near the edge gets narrow and leans with the curve. `Face` moves it: at rest it holds its own tilt and looks up to
// the side; under the pointer it comes upright and looks at it; while its agent works it looks around, wide-eyed.
import type { Shape } from "./contract.ts";

/** A turn of the head (radians; `pitch` up, `yaw` to the right, `roll` clockwise), its eyes and where it stands. */
export type Pose = {
	readonly yaw: number;
	readonly pitch: number;
	readonly roll: number;
	/** Half the way between the eyes, and an eye's width and height, on a ball of radius 1. */
	readonly gap: number;
	readonly wide: number;
	readonly tall: number;
	/** 0: a stick with round ends; 1: an oval. */
	readonly oval: number;
	/** How far the body has turned upright (0 to 1), and its shift in the avatar's box of 100. */
	readonly upright: number;
	readonly x: number;
	readonly y: number;
};
const PARTS = ["yaw", "pitch", "roll", "gap", "wide", "tall", "oval", "upright", "x", "y"] as const;

/** The ball's radius in the avatar's box of 100. */
const RADIUS = 47;
const STILL = { oval: 0, upright: 0, x: 0, y: 0 };
/** The usual rest: ahead, a little up. */
const PLAIN: Pose = { ...STILL, yaw: 0.19, pitch: 0.155, roll: -0.365, gap: 0.21, wide: 0.205, tall: 0.49 };

/** How a shape carries its face: its rest, how far it leans then (degrees), and the middle of its body. */
type Carriage = { readonly rest: Pose; readonly lean: number; readonly at: readonly [number, number] };
const usual = (lean: number, rest: Partial<Pose> = {}): Carriage => ({
	rest: { ...PLAIN, ...rest },
	lean,
	at: [50, 50],
});
const CARRIAGE: Readonly<Record<Shape, Carriage>> = {
	circle: usual(0, { yaw: 0.407, pitch: 0.48, roll: -0.448, gap: 0.302, wide: 0.25, tall: 0.56 }),
	cloud: usual(-8, { pitch: 0.27, yaw: 0.24 }),
	square: usual(-24),
	star: usual(-5, { pitch: 0.17 }),
	quad: usual(-23),
	clover: usual(10),
	heart: usual(-20, { pitch: 0.22, yaw: 0.22 }),
	flower: usual(-12),
	drop: usual(-15, { pitch: 0.24, yaw: 0.3 }),
	pill: usual(-13, { pitch: 0.24, yaw: 0.2 }),
	triangle: {
		rest: { ...PLAIN, yaw: 0.25, pitch: 0.23, roll: -0.76, gap: 0.21, wide: 0.195, tall: 0.37 },
		lean: -26,
		at: [50, 57],
	},
	pentagon: usual(-16),
	splash: usual(-12),
	hexagon: usual(-16),
	snowflake: usual(-12),
};
/** Shapes with little room around the eyes. */
const THIN: ReadonlySet<Shape> = new Set(["star", "heart"]);
export const restOf = (shape: Shape): Pose => CARRIAGE[shape].rest;

const n = (value: number) => Math.round(value * 100) / 100;

/** The outline of one eye around 0,0: points going round it. */
function eyeAround(wide: number, tall: number, oval: number): readonly (readonly [number, number])[] {
	const [a, b] = [wide / 2, tall / 2];
	const end = Math.min(a, b);
	return Array.from({ length: 32 }, (_, i) => {
		const angle = (i / 32) * 2 * Math.PI;
		const [c, s] = [Math.cos(angle), Math.sin(angle)];
		const stick = [Math.sign(c) * (a - end) + c * end, Math.sign(s) * (b - end) + s * end] as const;
		return [stick[0] + (a * c - stick[0]) * oval, stick[1] + (b * s - stick[1]) * oval] as const;
	});
}

/** Both eyes of `shape` in `pose` as one path; `open` 0 to 1: how far the lids are. */
export function eyesPath(shape: Shape, pose: Pose, open = 1): string {
	const { at } = CARRIAGE[shape];
	const [cr, sr] = [Math.cos(pose.roll), Math.sin(pose.roll)];
	const [cp, sp] = [Math.cos(pose.pitch), Math.sin(pose.pitch)];
	const [cy, sy] = [Math.cos(pose.yaw), Math.sin(pose.yaw)];
	const seen = (u: number, v: number): string => {
		const [x0, y0, z0] = [Math.sin(u) * Math.cos(v), Math.sin(v), Math.cos(u) * Math.cos(v)];
		const [x1, y1] = [x0 * cr - y0 * sr, x0 * sr + y0 * cr];
		const [y2, z2] = [y1 * cp - z0 * sp, y1 * sp + z0 * cp];
		const [x3, z3] = [x1 * cy + z2 * sy, z2 * cy - x1 * sy];
		// Behind the edge it would show through: it stays on it.
		const edge = z3 < 0 ? Math.hypot(x3, y2) : 1;
		return `${n(at[0] + (x3 / edge) * RADIUS)} ${n(at[1] + (y2 / edge) * RADIUS)}`;
	};
	const tall = pose.tall * Math.max(open, 0.16);
	return [-pose.gap, pose.gap]
		.map(
			(middle) =>
				`M${eyeAround(pose.wide, tall, pose.oval)
					.map(([u, v]) => seen(middle + u, v))
					.join("L")}Z`,
		)
		.join("");
}

/** Turns `shape`'s body, drawn leaning, as upright as `pose` says. */
export function bodyTurn(shape: Shape, { upright }: Pose): string {
	const { lean, at } = CARRIAGE[shape];
	return `rotate(${n(-lean * upright)} ${at[0]} ${at[1]})`;
}

/** Looking at the pointer, which is `dx`, `dy` of the avatar's own sizes from its middle. */
export function lookingAt(shape: Shape, dx: number, dy: number): Pose {
	const pull = (by: number) => by / Math.hypot(1, by * 1.6);
	const low = shape === "triangle" ? 0.06 : 0.03;
	const far = shape === "circle" ? 1 : THIN.has(shape) ? 0.32 : shape === "triangle" ? 0.4 : 0.7;
	return {
		yaw: pull(dx) * 0.85 * far,
		pitch: -pull(dy) * 0.6 * far - low,
		roll: shape === "triangle" ? -pull(dx) * 0.07 : 0,
		gap: shape === "triangle" ? 0.22 : 0.265,
		wide: shape === "triangle" ? 0.205 : 0.215,
		tall: shape === "triangle" ? 0.51 : 0.53,
		oval: 0,
		upright: 1,
		x: 0,
		y: 0,
	};
}

type Glance = { readonly hold: number; readonly pose: Pose; readonly blink?: boolean };
/** What a face does while its agent works, again and again: looks about with round eyes, then stares with tall ones. */
const GLANCES: readonly Glance[] = (() => {
	const round = (hold: number, yaw: number, pitch: number, x = 0, y = 0): Glance => ({
		hold,
		pose: { yaw, pitch, roll: yaw * pitch * -0.9, gap: 0.35, wide: 0.56, tall: 0.46, oval: 1, upright: 0.5, x, y },
	});
	const stare = (hold: number, yaw: number, pitch: number, x = 0, y = 0, blink = false): Glance => ({
		hold,
		blink,
		pose: { yaw, pitch, roll: yaw * -0.6, gap: 0.34, wide: 0.4, tall: 0.84, oval: 0, upright: 1, x, y },
	});
	return [
		round(0.45, -0.42, 0.02),
		round(0.75, -0.4, -0.38),
		round(0.35, -0.42, 0.05),
		round(0.8, -0.4, 0.32),
		round(0.6, 0.32, 0.42, 5, -4),
		round(0.65, -0.4, -0.05),
		round(0.6, -0.02, -0.12),
		round(0.8, 0.42, -0.08),
		round(0.45, -0.38, -0.05),
		stare(0.9, 0, 0),
		stare(0.7, -0.36, 0.14, -5, -1),
		stare(0.8, -0.38, 0.16, -5, -1, true),
		stare(0.9, 0.3, 0.16, 3, -1),
	];
})();

/** A glance as `shape` has the room for: a ball's goes to its edge, the others' stay on the face, a triangle's low. */
export function within(shape: Shape, pose: Pose): Pose {
	if (shape === "circle") return pose;
	const narrow = shape === "triangle";
	const [far, size] = narrow ? [0.35, 0.72] : THIN.has(shape) ? [0.3, 0.7] : [0.55, 0.82];
	return {
		...pose,
		yaw: pose.yaw * far,
		pitch: pose.pitch * far - (narrow ? 0.04 : 0),
		gap: pose.gap * size,
		wide: pose.wide * size,
		tall: pose.tall * size,
	};
}
export const poses = (shape: Shape): readonly Pose[] => GLANCES.map(({ pose }) => within(shape, pose));

/** How fast a face follows: it is there in about a quarter of a second, without swinging past. */
const PULL = 17;
const BLINK = 0.17;

/** Every face on the move, all drawn by one timer that stops when the last one stands still. */
const moving = new Set<Face>();
let frame = 0;
let last = 0;
function tick(now: number): void {
	const passed = Math.min((now - last) / 1000, 0.05);
	last = now;
	for (const face of moving) if (!face.step(passed)) moving.delete(face);
	frame = moving.size === 0 ? 0 : requestAnimationFrame(tick);
}
function wake(face: Face): void {
	moving.add(face);
	if (frame !== 0) return;
	last = performance.now();
	frame = requestAnimationFrame(tick);
}

/** What draws a face: its eyes' path, its body's turn and the shift of both. */
export type Drawn = { readonly eyes: Element; readonly body: Element; readonly all: Element };

export class Face {
	readonly #drawn: Drawn;
	#shape: Shape;
	#now: Record<(typeof PARTS)[number], number>;
	#speed = Object.fromEntries(PARTS.map((part) => [part, 0])) as Record<(typeof PARTS)[number], number>;
	#pointer: readonly [number, number] | undefined;
	#working = false;
	/** Where in `GLANCES` it is, and how much longer. */
	#glance = 0;
	#left = 0;
	/** Seconds into a blink; past its end: none. */
	#blink = BLINK;

	constructor(drawn: Drawn, shape: Shape) {
		this.#drawn = drawn;
		this.#shape = shape;
		this.#now = { ...restOf(shape) };
	}

	/** Another shape was picked: it stands in it at once. */
	shape(shape: Shape): void {
		if (shape === this.#shape) return;
		this.#shape = shape;
		this.#now = { ...this.#goal() };
		this.#draw();
	}
	/** The pointer is here, in the avatar's own sizes from its middle; `undefined`: it left. */
	look(at: readonly [number, number] | undefined): void {
		if (at === undefined && this.#pointer === undefined) return;
		this.#pointer = at;
		wake(this);
	}
	work(working: boolean): void {
		if (working === this.#working) return;
		this.#working = working;
		// Two at work don't look about in step.
		this.#glance = Math.floor(Math.random() * GLANCES.length);
		this.#left = GLANCES[this.#glance]!.hold;
		wake(this);
	}
	/** Moves on by `passed` seconds; `false` once it stands still. */
	step(passed: number): boolean {
		if (this.#working) {
			this.#left -= passed;
			if (this.#left <= 0) {
				this.#glance = (this.#glance + 1) % GLANCES.length;
				const next = GLANCES[this.#glance]!;
				this.#left = next.hold;
				if (next.blink === true) this.#blink = 0;
			}
		}
		this.#blink = Math.min(this.#blink + passed, BLINK);
		const goal = this.#goal();
		let still = !this.#working && this.#blink >= BLINK;
		for (const part of PARTS) {
			// A critically damped spring, exact for any step.
			const [off, speed] = [this.#now[part] - goal[part], this.#speed[part]];
			const fade = Math.exp(-PULL * passed);
			const drift = speed + PULL * off;
			this.#now[part] = goal[part] + (off + drift * passed) * fade;
			this.#speed[part] = (speed - PULL * drift * passed) * fade;
			if (Math.abs(this.#now[part] - goal[part]) > 0.002 || Math.abs(this.#speed[part]) > 0.01) still = false;
		}
		if (still) this.#now = { ...goal };
		this.#draw();
		return !still;
	}
	/** Back to its rest at once, and no more frames. */
	stop(): void {
		moving.delete(this);
		this.#pointer = undefined;
		this.#working = false;
		this.#blink = BLINK;
		this.#now = { ...restOf(this.#shape) };
		for (const part of PARTS) this.#speed[part] = 0;
		this.#draw();
	}

	#goal(): Pose {
		if (this.#pointer !== undefined) return lookingAt(this.#shape, ...this.#pointer);
		return this.#working ? within(this.#shape, GLANCES[this.#glance]!.pose) : restOf(this.#shape);
	}
	#draw(): void {
		const open = Math.abs(1 - (2 * this.#blink) / BLINK);
		this.#drawn.eyes.setAttribute("d", eyesPath(this.#shape, this.#now, open));
		this.#drawn.body.setAttribute("transform", bodyTurn(this.#shape, this.#now));
		this.#drawn.all.setAttribute("transform", `translate(${n(this.#now.x)} ${n(this.#now.y)})`);
	}
}
