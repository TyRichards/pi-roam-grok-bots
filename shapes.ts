// The avatars' outlines in a 100 by 100 box, drawn from numbers so every shape has the same soft corners.
import type { Color, Shape } from "./contract.ts";

type Point = readonly [number, number];
const n = (value: number) => Math.round(value * 100) / 100;

/** A smooth closed curve through `points` (Catmull-Rom as cubic Béziers). */
function smooth(points: readonly Point[]): string {
	const at = (index: number) => points[(index + points.length) % points.length]!;
	let path = `M${n(at(0)[0])} ${n(at(0)[1])}`;
	for (let i = 0; i < points.length; i++) {
		const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		path += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (d[0] - b[0]) / 6)} ${n(c[1] - (d[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
	}
	return `${path}Z`;
}

/** A shape with `lobes` arms: its radius swings by `depth` around `radius`, turned by `turn` degrees. */
function lobed(lobes: number, radius: number, depth: number, turn: number): string {
	const points: Point[] = [];
	for (let i = 0; i < 72; i++) {
		const angle = (i / 72) * 2 * Math.PI;
		const r = radius + depth * Math.cos(lobes * angle);
		const turned = angle + (turn * Math.PI) / 180;
		points.push([50 + r * Math.cos(turned), 50 + r * Math.sin(turned)]);
	}
	return smooth(points);
}

/** Overlapping discs: `count` around the middle, `far` from it, `size` their radius, turned by `turn` degrees. */
function petals(count: number, far: number, size: number, turn: number): string {
	const disc = (x: number, y: number, r: number) =>
		`M${n(x - r)} ${n(y)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
	let path = disc(50, 50, far);
	for (let i = 0; i < count; i++) {
		const angle = ((i * 360) / count + turn) * (Math.PI / 180);
		path += disc(50 + far * Math.cos(angle), 50 + far * Math.sin(angle), size);
	}
	return path;
}

/** A polygon with rounded corners, `round` the distance each corner gives up on both its sides. */
function rounded(corners: readonly Point[], round: number): string {
	let path = "";
	corners.forEach((corner, i) => {
		const toward = (other: Point): Point => {
			const length = Math.hypot(other[0] - corner[0], other[1] - corner[1]);
			return [
				corner[0] + ((other[0] - corner[0]) * round) / length,
				corner[1] + ((other[1] - corner[1]) * round) / length,
			];
		};
		const from = toward(corners[(i + corners.length - 1) % corners.length]!);
		const to = toward(corners[(i + 1) % corners.length]!);
		path += `${i === 0 ? "M" : "L"}${n(from[0])} ${n(from[1])}Q${n(corner[0])} ${n(corner[1])} ${n(to[0])} ${n(to[1])}`;
	});
	return `${path}Z`;
}

function regular(sides: number, radius: number, turn: number, round: number): string {
	return rounded(
		Array.from({ length: sides }, (_, i): Point => {
			const angle = ((i * 360) / sides + turn) * (Math.PI / 180);
			return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
		}),
		round,
	);
}

/**
 * A soft corner of radius `round` in each direction of `turns` (degrees), `far` from the middle, the sides between them
 * a little bulged: the curve whose edge in every direction is as far out as the corners there reach together.
 */
function soft(turns: readonly number[], far: number, round: number, middle: Point): string {
	const reach = (angle: number) =>
		round +
		far * turns.reduce((sum, turn) => sum + Math.max(0, Math.cos(angle - (turn * Math.PI) / 180)) ** 4, 0) ** (1 / 4);
	const step = 0.001;
	return smooth(
		Array.from({ length: 90 }, (_, i): Point => {
			const angle = (i / 90) * 2 * Math.PI;
			const [out, along] = [reach(angle), (reach(angle + step) - reach(angle - step)) / (2 * step)];
			return [
				middle[0] + out * Math.cos(angle) - along * Math.sin(angle),
				middle[1] + out * Math.sin(angle) + along * Math.cos(angle),
			];
		}),
	);
}

export const OUTLINES: Readonly<Record<Exclude<Shape, "snowflake">, string>> = {
	circle: "M50 3A47 47 0 1 1 50 97A47 47 0 1 1 50 3Z",
	cloud: "M10 53a19 19 0 1 1 38 0a19 19 0 1 1 -38 0ZM12 30a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM36 26a21 21 0 1 1 42 0a21 21 0 1 1 -42 0ZM56 44a21 21 0 1 1 42 0a21 21 0 1 1 -42 0ZM47 66a19 19 0 1 1 38 0a19 19 0 1 1 -38 0ZM4 68a21 21 0 1 1 42 0a21 21 0 1 1 -42 0ZM24 70a18 18 0 1 1 36 0a18 18 0 1 1 -36 0ZM24 50a26 26 0 1 1 52 0a26 26 0 1 1 -52 0Z",
	square: regular(4, 58, 21, 17),
	star: lobed(4, 40, 9.5, -95),
	quad: petals(4, 24, 25, 22),
	clover: petals(5, 25, 22, -80),
	heart: "M49 24C57 7 81 4 91 20C100 35 91 49 84 62C79 73 77 86 66 89C54 91 43 80 31 73C17 66 2 58 3 41C4 25 27 15 49 24Z",
	flower: petals(6, 29, 18, -72),
	drop: "M33 10C38 1 49 3 57 9C74 19 94 38 93 61C92 82 76 97 55 97C33 97 14 82 14 60C14 43 24 28 33 10Z",
	pill: "M27 21L64 12C82 8 96 19 98 36C100 55 91 69 75 73L36 82C18 86 4 76 2 58C0 40 10 25 27 21Z",
	triangle: soft([-116, 4, 124], 29, 17, [50, 57]),
	pentagon: regular(5, 53, -106, 17),
	splash: lobed(6, 41, 7, -102),
	hexagon: regular(6, 52, 14, 15),
};

/** The colours of Grok's picker, as it shows them. */
export const FILLS: Readonly<Record<Color, string>> = {
	white: "#ffffff",
	brown: "#a56f3b",
	red: "#ff3340",
	orange: "#ff6a10",
	amber: "#f99a13",
	green: "#14c56d",
	teal: "#15baa7",
	blue: "#1f87ff",
	violet: "#955cff",
	pink: "#ff3399",
	gray: "#777777",
};
