// What an easel looks like: its theme, how deep a shade of the space's colour it is, and the
// pattern behind everything. Kept on the easel as `look`; what a new one starts with is the
// "zia.easels.look" pref, set from the Theme panel (EaselStore.sys.mjs reads it).
export const THEMES = {
  space: { label: "Match Space" },
  paper: { label: "Paper", paper: "#ffffff", accent: "#7a7f8c" },
  cream: { label: "Cream", paper: "#f6efe0", accent: "#b08a4a" },
  mist: { label: "Mist", paper: "#e3eaf2", accent: "#5d86b5" },
  blossom: { label: "Blossom", paper: "#f8e4ea", accent: "#d0668a" },
  sage: { label: "Sage", paper: "#dfe9dc", accent: "#5f9160" },
  slate: { label: "Slate", paper: "#2a2d34", accent: "#8b98b3" },
  midnight: { label: "Midnight", paper: "#0e0f13", accent: "#6b78d6" },
  blueprint: { label: "Blueprint", paper: "#17386b", accent: "#6fa4ee" },
  chalkboard: { label: "Chalkboard", paper: "#1f3a30", accent: "#7fc2a0" },
  plum: { label: "Plum", paper: "#33203f", accent: "#b98ad6" },
  own: { label: "Your Color" },
};
// over the space's colour: [in a dark space, in a light one]
export const SHADES = {
  lighter: { label: "Lighter", veil: ["rgba(255, 255, 255, 0.1)", "rgba(255, 255, 255, 0.5)"] },
  same: { label: "As the space", veil: ["transparent", "transparent"] },
  darker: { label: "Darker", veil: ["rgba(0, 0, 0, 0.28)", "rgba(0, 0, 0, 0.08)"] },
  deepest: { label: "Darkest", veil: ["rgba(0, 0, 0, 0.55)", "rgba(0, 0, 0, 0.2)"] },
};
export const PATTERNS = { none: "Plain", dots: "Dots", grid: "Grid", lines: "Lines" };
export const FIRST_LOOK = { theme: "space", shade: "darker", pattern: "none", paper: "#3b4a6b" };
// How far apart each is drawn, across and down, which is what things snap to (lines have nothing
// across). Thinned, a fifth of them, once zoomed out too far to tell them apart.
const GRIDS = { dots: [20, 20], grid: [20, 20], lines: [0, 30] };
export const gridOf = (pattern, zoom) => GRIDS[pattern]?.map((gap) => gap * (zoom < 0.4 ? 5 : 1)) || null;

const HEX = /^#[0-9a-f]{6}$/i;

// (out of a file or a pref: anything unknown is as if it weren't there)
export function lookOf(easel) {
  const kept = easel?.look || {};
  const known = (all, name, first) => (Object.hasOwn(all, name) ? name : first);
  return {
    theme: known(THEMES, kept.theme, FIRST_LOOK.theme),
    shade: known(SHADES, kept.shade, FIRST_LOOK.shade),
    pattern: known(PATTERNS, kept.pattern, FIRST_LOOK.pattern),
    paper: HEX.test(kept.paper) ? kept.paper : FIRST_LOOK.paper,
  };
}

// whether white is easier to read on a colour than black
export function isDark(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.179;
}

// (CSS takes a plain colour only as the last layer of a background: one that isn't a gradient is
// made into one, or the whole background would go)
const layer = (paint) => {
  const fits = (value) => CSS.supports("background", `${value}, #fff`);
  return fits(paint) ? paint : fits(`linear-gradient(${paint}, ${paint})`) ? `linear-gradient(${paint}, ${paint})` : "none";
};

// `space` is the window's: { dark, backdrop, accent }
export function dressOf(look, space) {
  if (look.theme === "space") {
    return { ...space, backdrop: layer(space.backdrop), veil: SHADES[look.shade].veil[space.dark ? 0 : 1] };
  }
  const { paper, accent } = look.theme === "own" ? { paper: look.paper, accent: look.paper } : THEMES[look.theme];
  return { dark: isDark(paper), backdrop: layer(paper), accent, veil: "transparent" };
}
