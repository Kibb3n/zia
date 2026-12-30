// How shapes and lines are drawn: points in, SVG paths out. Nothing here knows of the page.
export const WIDTHS = { thin: 1.5, medium: 2.5, bold: 4.5, extra: 7 };
export const LINES = new Set(["arrow", "line"]);
export const SOLIDS = new Set(["rectangle", "ellipse", "diamond"]);

const at = ([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const between = (a, b, part) => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];

export function smooth(points) {
  if (points.length < 3) {
    return `M${at(points[0])}L${at(points.at(-1))}`;
  }
  let path = `M${at(points[0])}`;
  for (let i = 1; i < points.length - 1; i++) {
    path += `Q${at(points[i])} ${at(between(points[i], points[i + 1], 0.5))}`;
  }
  return `${path}L${at(points.at(-1))}`;
}

// a point turned about another, in degrees, clockwise as it's seen
export function spun([x, y], [cx, cy], degrees) {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
}
export const middleOf = ({ x, y, w, h }) => [x + w / 2, y + h / 2];
// the upright box round a thing, turned as it is (its own x, y, w and h are as if it weren't)
export function boundsOf(box) {
  if (!box.turn) {
    return { x: box.x, y: box.y, w: box.w, h: box.h };
  }
  const { x, y, w, h } = box;
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((point) => spun(point, middleOf(box), box.turn));
  const [xs, ys] = [corners.map((point) => point[0]), corners.map((point) => point[1])];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}

// ---------- Lines that stick: an end keeps to a spot on a thing, { id, u, v }, by how far across
// and down it that is, and stops at the thing's edge, short of it by a hair
const holds = ({ type, w, h }, [x, y], out = 0) => {
  const [across, down] = [Math.abs(x - w / 2) / (w / 2 + out), Math.abs(y - h / 2) / (h / 2 + out)];
  return type === "ellipse" ? across * across + down * down <= 1 : type === "diamond" ? across + down <= 1 : across <= 1 && down <= 1;
};
const inside = (box, point) => {
  const [x, y] = box.turn ? spun(point, middleOf(box), -box.turn) : point;
  return [x - box.x, y - box.y];
};
export function tieTo(box, point, near) {
  let spot = inside(box, point);
  if (!holds(box, spot, near)) {
    return null;
  }
  const middle = [box.w / 2, box.h / 2];
  // (by the middle, the middle itself; from just outside, in over the edge)
  if (Math.abs(spot[0] - middle[0]) < box.w * 0.15 && Math.abs(spot[1] - middle[1]) < box.h * 0.15) {
    spot = middle;
  }
  for (let i = 0; i < 40 && !holds(box, spot); i++) {
    spot = between(spot, middle, 0.08);
  }
  return { id: box.id, u: +(spot[0] / box.w).toFixed(3), v: +(spot[1] / box.h).toFixed(3) };
}
export function spotOf(box, { u, v }) {
  const point = [box.x + u * box.w, box.y + v * box.h];
  return box.turn ? spun(point, middleOf(box), box.turn) : point;
}
// from a point towards one in the box, as far as its edge
export function edgeOf(box, from, to, gap) {
  if (holds(box, inside(box, from))) {
    return to;
  }
  let [out, into] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const part = (out + into) / 2;
    if (holds(box, inside(box, between(from, to, part)))) {
      into = part;
    } else {
      out = part;
    }
  }
  return between(from, to, Math.max(0, out - gap / (far(from, to) || 1)));
}
// where a line's ends come to, given where each would be (a spot in a box, or free)
export function endsOf(route, [a, b], [boxA, boxB], gap) {
  const across = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const middle = between(a, b, 0.5);
  // (an elbow comes in level or upright, from its bend)
  const towards = (end, other) => (route === "elbow" ? (across ? [middle[0], end[1]] : [end[0], middle[1]]) : other);
  return [boxA ? edgeOf(boxA, towards(a, b), a, gap) : a, boxB ? edgeOf(boxB, towards(b, a), b, gap) : b];
}

// ---------- Whether an upright box dragged out on the canvas touches a thing, by what's drawn of it:
// a line's or a drawing's own way, a shape's edge, and what's within that unless it's hollow
const crosses = (box, a, b) => {
  let [from, to] = [0, 1];
  for (const [start, end, low, high] of [[a[0], b[0], box.x, box.x + box.w], [a[1], b[1], box.y, box.y + box.h]]) {
    const by = end - start;
    if (!by) {
      if (start < low || start > high) {
        return false;
      }
      continue;
    }
    const cuts = [(low - start) / by, (high - start) / by];
    from = Math.max(from, Math.min(...cuts));
    to = Math.min(to, Math.max(...cuts));
  }
  return from <= to;
};
export function touches(box, item) {
  const { type, x, y, w, h } = item;
  const drawn = LINES.has(type) || type === "freehand";
  const edge = type === "ellipse" ? round(w, h, 48) : type === "diamond" ? [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]] : [[0, 0], [w, 0], [w, h], [0, h]];
  const ways = LINES.has(type) ? [wayOf(item)] : drawn ? item.paths : [[...edge, edge[0]]];
  const placed = (point) => {
    const there = [point[0] + x, point[1] + y];
    return item.turn ? spun(there, middleOf(item), item.turn) : there;
  };
  if (ways.some((way) => way.map(placed).some((point, i, all) => crosses(box, all[Math.max(0, i - 1)], point)))) {
    return true;
  }
  // (none of its edge: then the box is all within it, or all outside)
  return !drawn && !(SOLIDS.has(type) && item.fill === "none") && holds(item, inside(item, [box.x, box.y]));
}

// lines on the canvas as a box, and their points from that box's corner
export function boxed(paths) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of paths.flat()) {
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  }
  return {
    x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top),
    paths: paths.map((points) => points.map(([x, y]) => [+(x - left).toFixed(1), +(y - top).toFixed(1)])),
  };
}

// The same wobble each time an item is drawn: chance, from its id
function chanceOf(id) {
  let seed = 7;
  for (const letter of id || "") {
    seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) | 0;
  }
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// straight sides, their corners rounded off
function cornered(points, radius, closed) {
  const count = points.length;
  let path = "";
  for (let i = 0; i < count; i++) {
    const here = points[i];
    const before = points[(i - 1 + count) % count];
    const after = points[(i + 1) % count];
    if (!radius || (!closed && (i === 0 || i === count - 1))) {
      path += `${path ? "L" : "M"}${at(here)}`;
      continue;
    }
    const cut = (other) => between(here, other, Math.min(0.5, radius / (far(here, other) || 1)));
    path += `${path ? "L" : "M"}${at(cut(before))}Q${at(here)} ${at(cut(after))}`;
  }
  return closed ? `${path}Z` : path;
}

// by hand: every side twice, each a little off and a little bowed
function sketched(points, rough, chance, closed) {
  const sides = closed ? [...points, points[0]] : points;
  let path = "";
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < sides.length; i++) {
      const [a, b] = [sides[i - 1], sides[i]];
      const length = far(a, b) || 1;
      const off = Math.min(rough * 1.7, length * 0.08);
      const stray = ([x, y]) => [x + (chance() * 2 - 1) * off, y + (chance() * 2 - 1) * off];
      const bow = (chance() * 2 - 1) * Math.min(length * 0.02, 5) * rough;
      const middle = between(a, b, 0.4 + chance() * 0.2);
      path += `M${at(stray(a))}Q${at([middle[0] - ((b[1] - a[1]) / length) * bow * 2, middle[1] + ((b[0] - a[0]) / length) * bow * 2])} ${at(stray(b))}`;
    }
  }
  return path;
}

function round(w, h, count, stray = () => 0, turn = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = turn + (i / count) * Math.PI * 2;
    return [w / 2 + (w / 2 + stray()) * Math.cos(angle), h / 2 + (h / 2 + stray()) * Math.sin(angle)];
  });
}
function sketchedRound(w, h, rough, chance) {
  const off = Math.min(rough * 2, Math.min(w, h) * 0.06);
  let path = "";
  for (let pass = 0; pass < 2; pass++) {
    const points = round(w, h, 18, () => (chance() * 2 - 1) * off, chance() * Math.PI * 2);
    // (on past where it began, as a hand does)
    path += smooth([...points, ...points.slice(0, 2)]);
  }
  return path;
}

// Hatching: lines across a shape, a gap apart
const MOST_LINES = 300;
function hatched(points, gap, angle, rough, chance) {
  const turned = (by) => {
    const [cos, sin] = [Math.cos(by), Math.sin(by)];
    return ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
  };
  const flat = points.map(turned(-angle));
  const back = turned(angle);
  const top = Math.min(...flat.map((point) => point[1]));
  const bottom = Math.max(...flat.map((point) => point[1]));
  const every = Math.max(gap, (bottom - top) / MOST_LINES);
  const off = () => (chance() * 2 - 1) * rough * 0.8;
  let path = "";
  for (let y = top + every / 2; y < bottom; y += every) {
    const cuts = [];
    flat.forEach((a, i) => {
      const b = flat[(i + 1) % flat.length];
      if (a[1] <= y !== b[1] <= y) {
        cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    });
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      path += `M${at(back([cuts[i] + off(), y + off()]))}L${at(back([cuts[i + 1] + off(), y + off()]))}`;
    }
  }
  return path;
}

// ---------- A rectangle, ellipse or diamond: its edge, what it's filled over, and its hatching
export function solidOf(item, width) {
  const { type, w, h } = item;
  const rough = item.rough || 0;
  const chance = chanceOf(item.id);
  const corners = type === "diamond" ? [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]] : [[0, 0], [w, 0], [w, h], [0, h]];
  const radius = item.round ? Math.min(32, Math.min(w, h) * 0.25) : 0;
  const area = type === "ellipse"
    ? `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`
    : cornered(corners, radius, true);
  let edge = area;
  if (rough) {
    edge = type === "ellipse" ? sketchedRound(w, h, rough, chance) : radius ? `${area}${wobbled(area, rough)}` : sketched(corners, rough, chance, true);
  }
  let hatching = "";
  if (item.fillStyle === "hachure" || item.fillStyle === "cross") {
    const points = type === "ellipse" ? round(w, h, 48) : corners;
    const gap = Math.max(6, width * 3.2);
    hatching = hatched(points, gap, -0.72, rough, chance);
    if (item.fillStyle === "cross") {
      hatching += hatched(points, gap, 0.85, rough, chance);
    }
  }
  return { area, edge, hatching };
}
// (rounded corners by hand: the same outline once more, a touch off)
const wobbled = (path, rough) => path.replace(/-?[\d.]+ -?[\d.]+/g, (pair) => {
  const [x, y] = pair.split(" ").map(Number);
  return at([x + Math.sin(y * 7.3 + x) * rough * 1.2, y + Math.cos(x * 5.1 + y) * rough * 1.2]);
});

// ---------- A line or an arrow: the way it goes, and what's on its ends
export const routeOf = (item) => item.route || (item.type === "line" ? "straight" : "hand");
export function wayOf(item) {
  const points = item.paths[0];
  const [a, b] = [points[0], points.at(-1)];
  const route = routeOf(item);
  if (route === "straight") {
    return [a, b];
  }
  if (route === "elbow") {
    const [x, y] = between(a, b, 0.5);
    return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? [a, [x, a[1]], [x, b[1]], b] : [a, [a[0], y], [b[0], y], b];
  }
  return points;
}

export function lineOf(item) {
  const way = wayOf(item);
  const rough = item.rough || 0;
  const chance = chanceOf(item.id);
  const elbow = routeOf(item) === "elbow";
  let path = elbow ? cornered(way, 10, false) : smooth(way);
  if (rough) {
    if (elbow || way.length === 2) {
      path = sketched(way, rough, chance, false);
    } else {
      const every = Math.max(1, Math.round(way.length / 24));
      const some = way.filter((_, i) => i % every === 0 || i === way.length - 1);
      const stray = ([x, y]) => [x + (chance() * 2 - 1) * rough * 1.4, y + (chance() * 2 - 1) * rough * 1.4];
      path = smooth(some.map(stray)) + smooth(some.map(stray));
    }
  }
  const ends = [];
  if (item.type === "arrow") {
    ends.push(endOf(item.end || "arrow", way), endOf(item.start || "none", [...way].reverse()));
  }
  return { path, ends: ends.filter(Boolean) };
}

// an arrow's end: two flares at 45° back from it, along the way the line arrives there, or
// something else in their place
function endOf(kind, points) {
  if (kind === "none") {
    return null;
  }
  const end = points.at(-1);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += far(points[i - 1], points[i]);
  }
  const from = points.findLast((point) => far(point, end) > 12) || points[0];
  const angle = Math.atan2(end[1] - from[1], end[0] - from[0]);
  const size = Math.min(32, 0.3 * length);
  const back = (much, turn) => [end[0] - much * Math.cos(angle + turn), end[1] - much * Math.sin(angle + turn)];
  if (kind === "triangle") {
    return { path: `M${at(end)}L${at(back(size * 0.8, 0.45))}L${at(back(size * 0.8, -0.45))}Z`, filled: true };
  }
  if (kind === "dot") {
    const r = Math.max(2, size * 0.22);
    return { path: `M${at([end[0] - r, end[1]])}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`, filled: true };
  }
  if (kind === "bar") {
    return { path: `M${at(back(size * 0.45, Math.PI / 2))}L${at(back(size * 0.45, -Math.PI / 2))}`, filled: false };
  }
  return { path: `M${at(back(size, Math.PI / 4))}L${at(end)}L${at(back(size, -Math.PI / 4))}`, filled: false };
}

export function dashOf(kind, width) {
  return kind === "dashed" ? `${width * 3.4} ${width * 2.8}` : kind === "dotted" ? `0.1 ${width * 2.4}` : "";
}
