export const GAUGE_MAX_ROLLS = 6;
export const GAUGE_OK = '#C2CCD9';
export const GAUGE_LOW = '#F59E0B';

export function gaugeFraction(rolls: number, max = GAUGE_MAX_ROLLS) {
	if (!Number.isFinite(rolls) || rolls <= 0) return 0;
	if (!Number.isFinite(max) || max <= 0) return 0;
	return Math.min(rolls / max, 1);
}

export function gaugeStroke(low: boolean) {
	return low ? GAUGE_LOW : GAUGE_OK;
}

export function squarePath(a: number, b: number, r: number) {
	return (
		`M50 ${a} H${b - r} A${r} ${r} 0 0 1 ${b} ${a + r} V${b - r} A${r} ${r} 0 0 1 ${b - r} ${b}` +
		` H${a + r} A${r} ${r} 0 0 1 ${a} ${b - r} V${a + r} A${r} ${r} 0 0 1 ${a + r} ${a} H50 Z`
	);
}

export function squarePerimeter(a: number, b: number, r: number) {
	const side = b - a;
	return 4 * (side - 2 * r) + 2 * Math.PI * r;
}

export function squarePoint(t: number, a: number, b: number, r: number): [number, number, number, number] {
	const side = b - a;
	const arc = (Math.PI * r) / 2;
	const perimeter = squarePerimeter(a, b, r);
	let d = Math.min(Math.max(t, 0), 1) * perimeter;
	const first = side / 2 - r;
	const straight = side - 2 * r;
	if (d <= first) return [50 + d, a, 0, -1];
	d -= first;
	if (d <= arc) {
		const th = -Math.PI / 2 + d / r;
		return [b - r + r * Math.cos(th), a + r + r * Math.sin(th), Math.cos(th), Math.sin(th)];
	}
	d -= arc;
	if (d <= straight) return [b, a + r + d, 1, 0];
	d -= straight;
	if (d <= arc) {
		const th = d / r;
		return [b - r + r * Math.cos(th), b - r + r * Math.sin(th), Math.cos(th), Math.sin(th)];
	}
	d -= arc;
	if (d <= straight) return [b - r - d, b, 0, 1];
	d -= straight;
	if (d <= arc) {
		const th = Math.PI / 2 + d / r;
		return [a + r + r * Math.cos(th), b - r + r * Math.sin(th), Math.cos(th), Math.sin(th)];
	}
	d -= arc;
	if (d <= straight) return [a, b - r - d, -1, 0];
	d -= straight;
	if (d <= arc) {
		const th = Math.PI + d / r;
		return [a + r + r * Math.cos(th), a + r + r * Math.sin(th), Math.cos(th), Math.sin(th)];
	}
	d -= arc;
	return [a + r + d, a, 0, -1];
}

export function rectPath(x0: number, y0: number, x1: number, y1: number, r: number) {
	const cx = (x0 + x1) / 2;
	return (
		`M${cx} ${y0} H${x1 - r} A${r} ${r} 0 0 1 ${x1} ${y0 + r} V${y1 - r} A${r} ${r} 0 0 1 ${x1 - r} ${y1}` +
		` H${x0 + r} A${r} ${r} 0 0 1 ${x0} ${y1 - r} V${y0 + r} A${r} ${r} 0 0 1 ${x0 + r} ${y0} H${cx} Z`
	);
}

export function rectPerimeter(x0: number, y0: number, x1: number, y1: number, r: number) {
	const w = x1 - x0;
	const h = y1 - y0;
	return 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
}

export function rectPoint(
	t: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	r: number
): [number, number, number, number] {
	const w = x1 - x0;
	const h = y1 - y0;
	const arc = (Math.PI * r) / 2;
	const top = w / 2 - r;
	const side = h - 2 * r;
	const full = w - 2 * r;
	const perimeter = rectPerimeter(x0, y0, x1, y1, r);
	let d = Math.min(Math.max(t, 0), 1) * perimeter;
	if (d <= top) return [x0 + w / 2 + d, y0, 0, -1];
	d -= top;
	if (d <= arc) {
		const a = -Math.PI / 2 + d / r;
		return [x1 - r + r * Math.cos(a), y0 + r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
	}
	d -= arc;
	if (d <= side) return [x1, y0 + r + d, 1, 0];
	d -= side;
	if (d <= arc) {
		const a = d / r;
		return [x1 - r + r * Math.cos(a), y1 - r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
	}
	d -= arc;
	if (d <= full) return [x1 - r - d, y1, 0, 1];
	d -= full;
	if (d <= arc) {
		const a = Math.PI / 2 + d / r;
		return [x0 + r + r * Math.cos(a), y1 - r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
	}
	d -= arc;
	if (d <= side) return [x0, y1 - r - d, -1, 0];
	d -= side;
	if (d <= arc) {
		const a = Math.PI + d / r;
		return [x0 + r + r * Math.cos(a), y0 + r + r * Math.sin(a), Math.cos(a), Math.sin(a)];
	}
	d -= arc;
	return [x0 + r + d, y0, 0, -1];
}
