// Where easels are kept, for every window and every open easel: a folder in the profile,
// zia-easels/, with one JSON file per easel and a folder beside it for its pictures. Nothing
// leaves the computer. Imported with ?v= (the start-up cache otherwise keeps an older copy after
// an update): the same number in index.html's script and in 28z-easels.js, or they'd each have a
// store of their own.
const DIR = PathUtils.join(PathUtils.profileDir, "zia-easels");
const ID = /^[0-9a-f-]{36}$/;
const PICTURE = /^[0-9a-f-]{36}\.(png|jpg|gif|webp|avif|svg|ico)$/;
const TYPES = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/gif", "gif"], ["image/webp", "webp"],
  ["image/avif", "avif"], ["image/svg+xml", "svg"], ["image/x-icon", "ico"], ["image/vnd.microsoft.icon", "ico"],
]);

export const EASEL_CHANGED = "zia-easel-changed";
const PAGE = "chrome://sine/content/zia/easel/index.html";

// ---------- Easels from a file, which may be anyone's: only what an easel is known to have is taken
// from it, each thing as it should be, with new ids. (Pages with the browser's rights draw it.)
const FILE = "zia-easels";
const MOST = { items: 20000, text: 200000, points: 200000 };
const HEX = /^#[0-9a-f]{6}$/i;
const NAME = /^[a-z]{1,20}$/i;
const isName = (value) => typeof value === "string" && (NAME.test(value) || HEX.test(value));
const number = (value, low, high) => (Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : null);
const FAR = 1e6;
const point = (one) => Array.isArray(one) && one.length === 2 && one.every((part) => Number.isFinite(part) && Math.abs(part) <= FAR);
const words = (most) => (value) => (typeof value === "string" ? value.slice(0, most) : null);
const website = (value) => {
  try {
    return typeof value === "string" && /^https?:$/.test(new URL(value).protocol) ? new URL(value).href : null;
  } catch (err) {
    return null;
  }
};
const within = (low, high) => (value) => number(value, low, high);
const name = (value) => (isName(value) ? value : null);
const yes = (value) => value === true || null;
const numbers = (keys) => (value) => {
  const all = keys.map((key) => [key, number(value?.[key], -FAR, FAR)]);
  return all.every(([, one]) => one !== null) ? Object.fromEntries(all) : null;
};
const KNOWN_TYPES = new Set(["rectangle", "ellipse", "diamond", "arrow", "line", "freehand", "text", "note", "image", "link", "capture"]);
const PARTS = {
  x: within(-FAR, FAR), y: within(-FAR, FAR), w: within(1, FAR), h: within(1, FAR), turn: within(-180, 180), opacity: within(10, 100), size: within(4, 400), rough: within(0, 2),
  color: name, fill: name, fillStyle: name, width: name, dash: name, route: name, start: name, end: name, font: name, align: name,
  round: yes, fixed: yes, locked: yes,
  text: words(MOST.text), title: words(2000), alt: words(5000), url: website,
  crop(value) {
    const [x, y, w, h] = ["x", "y", "w", "h"].map((key) => number(value?.[key], 0, 1));
    return x !== null && y !== null && w && h && x + w <= 1.0001 && y + h <= 1.0001 ? { x, y, w, h } : null;
  },
  // (which part of its website a capture is. Not that it's live: a file doesn't load one by itself)
  area: numbers(["x", "y", "w", "h"]), viewport: numbers(["w", "h"]), scroll: numbers(["x", "y"]),
  marks: (value) => (Array.isArray(value) ? value.slice(0, 5000).flatMap((mark) => {
    const [line, from, to, url] = Array.isArray(mark) ? mark : [];
    const web = url === undefined ? undefined : website(url);
    return [line, from, to].every((one) => Number.isInteger(one) && one >= 0) && from < to && web !== null ? [[line, from, to, ...(web ? [web] : [])]] : [];
  }) : null),
  paths(value) {
    const paths = Array.isArray(value) ? value.filter((path) => Array.isArray(path) && path.length && path.every(point)) : [];
    return paths.length && paths.flat().length <= MOST.points ? paths : null;
  },
};
const NEEDS = { arrow: "paths", line: "paths", freehand: "paths", image: "file", capture: "file", link: "url", text: "text" };

const newId = () => Services.uuid.generateUUID().toString().slice(1, -1);

export const EaselStore = {
  PAGE,
  UNTITLED: "Untitled Easel",

  // what was last copied off an easel, for pasting it into this one or another
  clipboard: null,

  // how something copied with Copy Style looks
  style: null,

  // the theme new easels start with, if one was chosen (themes.js knows what's in it)
  firstLook() {
    try {
      return JSON.parse(Services.prefs.getStringPref("zia.easels.look", "null"));
    } catch (err) {
      return null;
    }
  },

  newId,
  urlOf: (id) => `${PAGE}#${id}`,
  idOf(spec) {
    const id = spec?.startsWith(`${PAGE}#`) ? spec.slice(PAGE.length + 1) : "";
    return ID.test(id) ? id : null;
  },

  file(id) {
    if (!ID.test(id)) {
      throw new Error(`Not an easel: ${id}`);
    }
    return PathUtils.join(DIR, `${id}.json`);
  },

  // (names come out of files, and off the clipboard: only ever a picture's own name)
  picturePath(id, name) {
    if (!ID.test(id) || !PICTURE.test(name)) {
      throw new Error(`Not an easel's picture: ${name}`);
    }
    return PathUtils.join(DIR, id, name);
  },
  pictureUrl(id, name) {
    try {
      return PathUtils.toFileURI(this.picturePath(id, name));
    } catch (err) {
      return "";
    }
  },

  // ---------- The list, kept in memory once read: newest first
  index: null,
  async list() {
    this.index ??= this.readAll();
    return [...(await this.index).values()].sort((a, b) => b.updated - a.updated);
  },
  async readAll() {
    const all = new Map();
    for (const path of await IOUtils.getChildren(DIR, { ignoreAbsent: true })) {
      const id = PathUtils.filename(path).replace(/\.json$/, "");
      if (path.endsWith(".json") && ID.test(id)) {
        try {
          all.set(id, this.summary(await IOUtils.readJSON(path)));
        } catch (err) {
          console.error(`[Zia] Couldn't read the easel ${id}:`, err);
        }
      }
    }
    return all;
  },
  // (with what's written on it, to be found by)
  summary: ({ id, title, updated, cover, items }) => ({
    id, title, updated: updated || 0, cover: cover || null,
    lines: (Array.isArray(items) ? items : [])
      .flatMap((item) => [item.text, item.title, item.alt])
      .filter((text) => text && typeof text === "string")
      .join("\n").slice(0, MOST.text).split("\n")
      .map((line) => line.replace(/^\s*([•☐☑]|\d{1,3}\.) /, "").trim())
      .filter(Boolean),
  }),
  // The line on an easel that has what was typed in it, or "" if all of it is there, but not in one
  // line; null if it isn't there
  lineWith({ lines }, typed) {
    const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
    const has = (text) => wanted.every((word) => text.toLowerCase().includes(word));
    if (!wanted.length || !lines) {
      return null;
    }
    return lines.find(has) ?? (has(lines.join("\n")) ? "" : null);
  },

  // ---------- One easel
  async load(id) {
    const easel = await IOUtils.readJSON(this.file(id));
    easel.items = Array.isArray(easel.items) ? easel.items : [];
    return easel;
  },

  async create({ title = this.UNTITLED, items = [] } = {}) {
    const look = this.firstLook();
    const easel = { id: newId(), version: 1, title, palette: "vibrant", ...(look ? { look } : {}), items, created: Date.now() };
    await this.save(easel);
    return easel;
  },

  // `from` is who's saving, so that one doesn't read back its own change
  writes: new Map(),
  async save(easel, from = null) {
    easel.updated = Date.now();
    // (one write of an easel at a time, in the order they were asked for)
    const text = JSON.stringify(easel);
    const write = (this.writes.get(easel.id) || Promise.resolve()).catch(() => {}).then(async () => {
      if (this.removed.has(easel.id)) {
        return;
      }
      await IOUtils.makeDirectory(DIR, { ignoreExisting: true, createAncestors: true });
      const file = this.file(easel.id);
      await IOUtils.writeUTF8(file, text, { tmpPath: `${file}.tmp` });
    });
    this.writes.set(easel.id, write);
    await write;
    await this.list();
    (await this.index).set(easel.id, this.summary(easel));
    this.tell(easel.id, from);
  },

  tell(id, from) {
    Services.obs.notifyObservers({ wrappedJSObject: { id, from } }, EASEL_CHANGED, id);
  },

  // (an open easel saves as it's shut: not once it has been deleted)
  removed: new Set(),
  async remove(id) {
    const file = this.file(id);
    this.removed.add(id);
    await this.writes.get(id)?.catch(() => {});
    await IOUtils.remove(file, { ignoreAbsent: true });
    await IOUtils.remove(PathUtils.join(DIR, id), { recursive: true, ignoreAbsent: true });
    await this.list();
    (await this.index).delete(id);
    this.tell(id, null);
  },

  // Items put on an easel from elsewhere (a capture sent to it). Open in a tab, that tab takes
  // them, as it may have changes of its own not yet saved.
  open: new Map(),
  async add(id, items) {
    const page = this.open.get(id);
    if (page) {
      page.take(items);
      return;
    }
    const easel = await this.load(id);
    easel.items.push(...items);
    await this.save(easel);
  },

  // ---------- Easels as a file, to keep or to send: the easels, and their pictures written out
  async pack(ids) {
    const easels = [];
    for (const id of ids) {
      const { cover, coverLook, ...easel } = await this.load(id);
      const pictures = {};
      for (const file of new Set(easel.items.flatMap((item) => [item.file, item.icon]).filter(Boolean))) {
        try {
          pictures[file] = (await IOUtils.read(this.picturePath(id, file))).toBase64();
        } catch (err) {
          console.error(`[Zia] Left a picture out of the easel's file: ${file}`, err);
        }
      }
      easels.push({ easel, pictures });
    }
    return JSON.stringify({ type: FILE, version: 1, easels });
  },

  // the ids of the easels made from one
  async unpack(text) {
    const file = JSON.parse(text);
    if (file?.type !== FILE || !Array.isArray(file.easels)) {
      throw new Error("Not a file of easels");
    }
    // (known first, for the cards that link one to another)
    const all = file.easels.filter((one) => one?.easel && typeof one.easel === "object").map((one) => ({ ...one, id: newId() }));
    const ids = new Map(all.map(({ easel, id }) => [String(easel.id), id]));
    for (const { easel, pictures, id } of all) {
      const look = easel.look && typeof easel.look === "object" ? Object.fromEntries(["theme", "shade", "pattern", "paper"].filter((key) => isName(easel.look[key])).map((key) => [key, easel.look[key]])) : null;
      const { items, thumbnail } = await this.takeItems(easel, pictures, id, ids);
      await this.save({
        id, version: 1, created: Date.now(),
        title: words(500)(easel.title)?.trim() || this.UNTITLED,
        palette: easel.palette === "chill" ? "chill" : "vibrant",
        ...(isName(easel.titleFont) ? { titleFont: easel.titleFont } : {}),
        ...(number(easel.titleSize, 14, 96) ? { titleSize: number(easel.titleSize, 14, 96) } : {}),
        ...(look ? { look } : {}),
        ...(easel.gridSnap === true ? { gridSnap: true } : {}), ...(easel.guides === false ? { guides: false } : {}),
        ...(thumbnail ? { thumbnail } : {}), items,
      });
    }
    return all.map((one) => one.id);
  },
  async takeItems({ items, thumbnail }, pictures, id, easelIds) {
    const some = (Array.isArray(items) ? items : []).slice(0, MOST.items).filter((item) => item && KNOWN_TYPES.has(item.type));
    const known = new Map(some.map((item) => [item.id, newId()]));
    const groups = new Map();
    const taken = new Map();
    const picture = async (file) => {
      if (typeof file !== "string" || !PICTURE.test(file) || !pictures || typeof pictures !== "object" || !Object.hasOwn(pictures, file)) {
        return null;
      }
      if (!taken.has(file)) {
        const type = [...TYPES].find(([, ending]) => file.endsWith(`.${ending}`))[0];
        taken.set(file, await this.addPicture(id, new Blob([Uint8Array.fromBase64(pictures[file])], { type })).catch(() => null));
      }
      return taken.get(file);
    };
    const made = [];
    for (const item of some) {
      const one = { id: known.get(item.id), type: item.type };
      for (const [key, take] of Object.entries(PARTS)) {
        const value = item[key] === undefined ? null : take(item[key]);
        if (value !== null) {
          one[key] = value;
        }
      }
      for (const key of ["file", "icon"]) {
        const file = await picture(item[key]);
        if (file) {
          one[key] = file;
        }
      }
      for (const key of ["startTie", "endTie"]) {
        const [u, v] = [number(item[key]?.u, 0, 1), number(item[key]?.v, 0, 1)];
        if (known.has(item[key]?.id) && u !== null && v !== null) {
          one[key] = { id: known.get(item[key].id), u, v };
        }
      }
      if (typeof item.group === "string") {
        groups.set(item.group, groups.get(item.group) || newId());
        one.group = groups.get(item.group);
      }
      if (item.type === "link" && this.idOf(item.url)) {
        // (a card for another easel: the one that came with it, if it did)
        one.easel = easelIds.get(this.idOf(item.url)) || this.idOf(item.url);
        one.url = this.urlOf(one.easel);
      }
      const placed = ["x", "y", "w", "h"].every((key) => one[key] !== undefined);
      if (placed && (!NEEDS[item.type] || one[NEEDS[item.type]] !== undefined)) {
        made.push(one);
      }
    }
    return { items: made, thumbnail: known.get(thumbnail) };
  },

  // ---------- Pictures
  async addPicture(id, blob) {
    const type = TYPES.get(blob.type.split(";")[0].trim().toLowerCase());
    if (!type) {
      throw new Error(`Not a picture: ${blob.type || "unknown"}`);
    }
    const name = `${newId()}.${type}`;
    await IOUtils.makeDirectory(PathUtils.join(DIR, id), { ignoreExisting: true, createAncestors: true });
    await IOUtils.write(this.picturePath(id, name), new Uint8Array(await blob.arrayBuffer()));
    return name;
  },

  // Items as they'd be on another easel, their pictures copied along
  async bring(items, fromId, toId) {
    return Promise.all(
      items.map(async (item) => {
        const copy = { ...structuredClone(item), id: newId() };
        for (const key of ["file", "icon"]) {
          if (copy[key] && fromId !== toId) {
            const name = `${newId()}.${copy[key].split(".").pop()}`;
            try {
              await IOUtils.makeDirectory(PathUtils.join(DIR, toId), { ignoreExisting: true, createAncestors: true });
              await IOUtils.copy(this.picturePath(fromId, copy[key]), this.picturePath(toId, name));
              copy[key] = name;
            } catch (err) {
              delete copy[key];
            }
          }
        }
        return copy;
      })
    );
  },

  dropPicture: (id, name) => IOUtils.remove(EaselStore.picturePath(id, name), { ignoreAbsent: true }).catch(() => {}),

  // Pictures nothing on the easel uses any more, taken away as it's opened (not as an item is
  // deleted: undo needs them)
  async sweep(easel) {
    const used = new Set([easel.cover, ...easel.items.flatMap((item) => [item.file, item.icon])]);
    for (const path of await IOUtils.getChildren(PathUtils.join(DIR, easel.id), { ignoreAbsent: true })) {
      // (one just written may be a capture on its way here)
      if (!used.has(PathUtils.filename(path)) && Date.now() - (await IOUtils.stat(path)).lastModified > 60000) {
        await IOUtils.remove(path, { ignoreAbsent: true });
      }
    }
  },
};
