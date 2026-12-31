// The easel's smaller icons, drawn as lines in a 20 by 20 box like the ones in icons/
const GLYPHS = {
  hand: "M6.5 11.2V5.200a1.200 1.200 0 0 1 2.400 0V9.200M8.900 9V3.900a1.200 1.200 0 0 1 2.400 0V9.200M11.300 5.300a1.200 1.200 0 0 1 2.400 0V10M13.700 7.600a1.200 1.200 0 0 1 2.300 0V12a5 5 0 0 1-5 5h-.8a5 5 0 0 1-4-2L3.600 11.700a1.200 1.200 0 0 1 1.900-1.500l1 1.200",
  diamond: "M10 2.800 17.200 10 10 17.200 2.800 10Z",
  line: "M4 16 16 4",
  eraser: "M9 16.700H16.700M4 12.300l7.600-7.600a1.600 1.600 0 0 1 2.300 0l2.300 2.300a1.600 1.600 0 0 1 0 2.300L8.900 16.600H7L4 14.600a1.600 1.600 0 0 1 0-2.300ZM8 8.400l4.900 4.900",
  lock: "M5.200 9.200h9.600v7H5.200ZM7 9.200V6.500a3 3 0 0 1 6 0v2.700",
  unlock: "M5.200 9.200h9.600v7H5.200ZM7 9.200V6.500a3 3 0 0 1 5.800-1",
  style: "M3.500 6h7M14.500 6h2M3.500 14h2M9.500 14h7M12.500 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM7.500 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  theme: "M10 2.900a7.100 7.100 0 1 0 0 14.200c1.300 0 1.700-.9 1.300-1.800-.5-1.100.1-2.300 1.400-2.300h1.700a2.700 2.700 0 0 0 2.700-2.700C17.100 6 13.900 2.900 10 2.900ZM6.500 9.700v.1M8.800 6.500v.1M12.500 6.700v.1",
  undo: "M7.500 4 4 7.500 7.500 11M4 7.500h7.500a4.200 4.200 0 0 1 0 8.500H8",
  redo: "M12.500 4 16 7.500 12.500 11M16 7.500H8.500a4.200 4.200 0 0 0 0 8.500H12",
  minus: "M5 10h10", plus: "M5 10h10M10 5v10",
  fit: "M3.500 7V3.500H7M13 3.500h3.500V7M16.500 13v3.500H13M7 16.500H3.500V13",
  trash: "M4 5.500h12M8 5.500V3.500h4v2M5.500 5.500l.7 11h7.600l.7-11",
  duplicate: "M7.300 7.300h9.500v9.500H7.300ZM12.700 7.300V3.200H3.200v9.500h4.100",
  group: "M3.500 3.500h2M14.500 3.500h2v2M16.500 14.500v2h-2M5.500 16.500h-2v-2M3.500 5.500v-2M6.500 6.500h5v5h-5ZM11.500 9h2v4.500H9v-2",
  ungroup: "M3.500 3.500h7v7h-7ZM10.500 9.500h6v7h-7v-6",
  front: "M10 16V4.500M5.500 9 10 4.500 14.500 9M4 3h12", forward: "M10 16V4.500M5.500 9 10 4.500 14.500 9",
  backward: "M10 4v11.500M5.500 11l4.500 4.500 4.500-4.500", back: "M10 4v11.500M5.500 11l4.500 4.500 4.500-4.500M4 17h12",
  alignLeft: "M3.500 3v14M6.500 6.500h10M6.500 13.500h6", alignCenter: "M10 3v14M4.500 6.500h11M7 13.500h6", alignRight: "M16.500 3v14M3.500 6.500h10M7.500 13.500h6",
  alignTop: "M3 3.500h14M6.500 6.500v10M13.500 6.500v6", alignMiddle: "M3 10h14M6.500 4.500v11M13.500 7v6", alignBottom: "M3 16.500h14M6.500 3.500v10M13.500 7.500v6",
  spreadAcross: "M3.500 3v14M16.500 3v14M8 6h4v8H8Z", spreadDown: "M3 3.500h14M3 16.500h14M6 8h8v4H6Z",
  solid: "M4 4h12v12H4ZM6 6h8M6 8h8M6 10h8M6 12h8M6 14h8", hachure: "M4 4h12v12H4ZM4 10l6-6M4 16 16 4M10 16l6-6",
  cross: "M4 4h12v12H4ZM4 10l6-6M4 16 16 4M10 16l6-6M10 4l6 6M4 4l12 12M4 10l6 6",
  dashed: "M3 10h3M8.500 10h3M14 10h3", dotted: "M3.500 10v.01M7.800 10v.01M12.200 10v.01M16.500 10v.01", full: "M3 10h14",
  neat: "M3 12.500C6 5 9 5 10 10s4 5 7-2.500", sketchy: "M3 12c1-4 3-7 5-5s1 6 3 7 4-3 6-7M4 13c2-6 4-6 5-3", rough: "M3 12c1-5 3-8 4-5s0 8 2 7 2-8 4-7 0 6 2 5 1-4 2-5M3 9c3 6 5-5 7 1s4 3 7-1",
  sharp: "M4 16V4h12", rounded: "M4 16v-5a7 7 0 0 1 7-7h5",
  handway: "M3.500 14C5 5 9 5 10 10s4 4 6.500-4", straight: "M4 15 16 5", elbow: "M3.500 15H10V5h6.500",
  none: "M4 10h12", arrow: "M4 10h12M12 6l4 4-4 4", triangle: "M4 10h7M11 6.500 16.500 10 11 13.500Z", dot: "M4 10h7.500M14 7.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z", bar: "M4 10h12M16 5.500v9",
  note: "M4 4h12v8.200L12.200 16H4ZM16 12.200h-3.800V16", boldText: "M6.500 4h4a3 3 0 0 1 0 6h-4ZM6.500 10h4.800a3 3 0 0 1 0 6H6.500Z",
  chain: "M8.300 11.700a3 3 0 0 0 4.300 0l3-3a3 3 0 0 0-4.300-4.300l-1.200 1.200M11.700 8.300a3 3 0 0 0-4.300 0l-3 3a3 3 0 0 0 4.300 4.300l1.200-1.200",
  crop: "M6 2.500V14h11.500M2.500 6H14v11.500",
  unlisted: "M3.500 5h13M3.500 10h13M3.500 15h9", bullets: "M4 5v.01M4 10v.01M4 15v.01M8 5h8.500M8 10h8.500M8 15h8.500",
  numbers: "M3 4l1.300-.8v4.300M2.900 12.900c.2-1.300 2.300-1.300 2.200.1 0 .9-1.300 1.700-2.200 2.700h2.400M9 5.500h7.500M9 14.500h7.500",
  todo: "M3 5.500l1.300 1.300L7 4M3 12.500h4v4H3ZM10 5.500h6.500M10 14.500h6.500",
  left: "M3.500 5h13M3.500 10h8M3.500 15h11", center: "M3.500 5h13M6 10h8M4.500 15h11", right: "M3.500 5h13M8.500 10h8M5.500 15h11",
};
const WEIGHTS = { thin: 1.2, medium: 2.2, bold: 3.600, extra: 5.500 };
const SVG = "http://www.w3.org/2000/svg";

export const hasGlyph = (name) => Object.hasOwn(GLYPHS, name);
export function glyph(name, { flip = false } = {}) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "glyph");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", GLYPHS[name] || GLYPHS.full);
  if (WEIGHTS[name]) {
    path.setAttribute("stroke-width", WEIGHTS[name]);
  }
  if (flip) {
    path.setAttribute("transform", "matrix(-1 0 0 1 20 0)");
  }
  svg.append(path);
  return svg;
}
