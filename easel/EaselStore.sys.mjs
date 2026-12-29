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
  summary: ({ id, title, updated, cover }) => ({ id, title, updated: updated || 0, cover: cover || null }),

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
