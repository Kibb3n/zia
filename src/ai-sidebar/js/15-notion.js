  // ----- Notion -----
  // Notion draws its pages in its app, so fetching one returns an empty shell and following a link to another Notion page read nothing.
  // Pages are read instead through the API Notion's own app uses, with your signed-in session (a private workspace page reads like a
  // public one), block by block: headings, lists, to-dos, toggles, quotes, callouts, code, simple tables, a database row's properties,
  // and the page's subpages and linked pages, which come back as links the sidebar can open in turn.
  const NOTION_HOST = /^https?:\/\/(?:(?:www|app)\.)?notion\.(?:so|com)\/|^https?:\/\/[\w-]+\.notion\.site\//i;
  function notionPageId(url) {
    if (!NOTION_HOST.test(url || "")) {
      return "";
    }
    let u;
    try {
      u = new URL(url);
    } catch {
      return "";
    }
    const find = (str) => {
      str = String(str || "");
      const d = str.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      const h = d ? d[0].replace(/-/g, "") : (str.match(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i) || [])[0] || "";
      return h.toLowerCase();
    };
    let path = u.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {}
    const id = find(u.searchParams.get("p")) || find(path.split("/").pop()) || find(path); // ?p= is a page open in the side peek
    return id ? `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}` : "";
  }
  const isNotionPage = (url) => !!notionPageId(url);
  function notionUserId(host) {
    // with several Notion accounts signed in, the API needs to know which one is browsing
    try {
      for (const c of Services.cookies.getCookiesFromHost(host.replace(/^www\./, ""), {})) {
        if (c.name === "notion_user_id" && c.value) {
          return c.value;
        }
      }
    } catch {}
    return "";
  }
  // The page as text, from Notion's record map (the blocks, the databases they belong to and the people they mention).
  // Exported separately so it can be tested without the network.
  function notionText(id, rm, origin) {
    const rec = (table, key) => {
      const r = rm?.[table]?.[key];
      return r?.value?.value || r?.value || null;
    }; // two response shapes
    const links = new Map(),
      missing = new Set(),
      out = [],
      seen = new Set();
    const pageUrl = (pid) => origin + "/" + String(pid).replace(/-/g, "");
    const abs = (href) => {
      try {
        return new URL(href, origin + "/").href;
      } catch {
        return href;
      }
    };
    const addLink = (url, title, kind = "in") => {
      if (url && !links.has(url)) {
        links.set(url, { title: String(title || "Notion page").slice(0, 120), url, kind, section: "", ctx: "", n: 1 });
      }
    };
    const rich = (prop, depth = 0) =>
      (Array.isArray(prop) ? prop : [])
        .map((seg) => {
          const [t, ann] = Array.isArray(seg) ? seg : [seg];
          const a = Array.isArray(ann) ? ann : [];
          const mark = (k) => a.find((x) => Array.isArray(x) && x[0] === k);
          const p = mark("p"); // a page mentioned in the text
          if (p && p[1]) {
            const tb = depth < 2 ? rec("block", p[1]) : null,
              nm = tb ? rich(tb.properties?.title, depth + 1).trim() : "";
            addLink(pageUrl(p[1]), nm || "linked page");
            return nm || "a linked page";
          }
          const d = mark("d");
          if (d) {
            const x = d[1] || {};
            return (
              [x.start_date, x.start_time].filter(Boolean).join(" ") +
              (x.end_date ? " to " + [x.end_date, x.end_time].filter(Boolean).join(" ") : "")
            );
          }
          const u = mark("u");
          if (u) {
            const who = rec("notion_user", u[1]);
            return "@" + (who?.name || [who?.given_name, who?.family_name].filter(Boolean).join(" ") || "someone");
          }
          const text = String(t ?? "");
          const l = mark("a");
          if (l && l[1]) {
            const href = abs(l[1]);
            if (isNotionPage(href)) {
              addLink(href, text);
            } else {
              addLink(href, text, "out");
            }
            return href === text ? text : `${text} (${href})`;
          }
          return text;
        })
        .join("");
    const LISTISH = new Set(["bulleted_list", "numbered_list", "to_do", "toggle", "quote", "callout"]);
    const walk = (bid, depth) => {
      if (seen.has(bid) || out.length > 4000) {
        return;
      }
      seen.add(bid);
      const b = rec("block", bid);
      if (!b) {
        missing.add(bid);
        return;
      }
      if (b.alive === false) {
        return;
      }
      const t = b.type,
        text = rich(b.properties?.title).trim(),
        ind = "  ".repeat(depth);
      let kids = true;
      switch (t) {
        case "header":
          if (text) {
            out.push("# " + text);
          }
          break;
        case "sub_header":
          if (text) {
            out.push("## " + text);
          }
          break;
        case "sub_sub_header":
          if (text) {
            out.push("### " + text);
          }
          break;
        case "bulleted_list":
          out.push(ind + "- " + text);
          break;
        case "numbered_list":
          out.push(ind + "1. " + text);
          break;
        case "to_do":
          out.push(ind + (/^yes$/i.test(String(b.properties?.checked?.[0]?.[0] || "")) ? "[x] " : "[ ] ") + text);
          break;
        case "toggle":
          out.push(ind + "▸ " + text);
          break;
        case "quote":
          out.push(ind + "> " + text);
          break;
        case "callout":
          out.push(ind + ((b.format?.page_icon || "") + " " + text).trim());
          break;
        case "code":
          out.push("```\n" + (b.properties?.title || []).map((x) => (Array.isArray(x) ? x[0] : x)).join("") + "\n```");
          kids = false;
          break;
        case "equation":
          if (text) {
            out.push(ind + text);
          }
          break;
        case "page":
        case "collection_view_page":
          out.push(ind + "[Page] " + (text || "Untitled"));
          addLink(pageUrl(bid), text || "Untitled");
          kids = false;
          break;
        case "alias": {
          const to = b.format?.alias_pointer?.id,
            tb = to ? rec("block", to) : null,
            nm = tb ? rich(tb.properties?.title).trim() : "";
          if (to) {
            out.push(ind + "[Link to page] " + (nm || "a page"));
            addLink(pageUrl(to), nm || "linked page");
          }
          kids = false;
          break;
        }
        case "bookmark": {
          const href = String(b.properties?.link?.[0]?.[0] || "");
          out.push(ind + "[Bookmark] " + (text || href) + (href && text ? " (" + href + ")" : ""));
          if (href) {
            addLink(href, text || href, "out");
          }
          break;
        }
        case "image":
        case "video":
        case "file":
        case "pdf":
        case "audio":
        case "embed": {
          const cap = rich(b.properties?.caption).trim();
          if (cap) {
            out.push(ind + `[${t}] ` + cap);
          }
          kids = false;
          break;
        }
        case "divider":
          out.push("---");
          break;
        case "table": {
          const cols = b.format?.table_block_column_order || [];
          for (const rid of b.content || []) {
            const r = rec("block", rid);
            if (!r) {
              missing.add(rid);
              continue;
            }
            const cells = cols.map((cid) => rich(r.properties?.[cid]).replace(/\s+/g, " ").trim());
            if (cells.some(Boolean)) {
              out.push(cells.join(" | "));
            }
          }
          kids = false;
          break;
        }
        case "collection_view": {
          const col = rec("collection", b.collection_id),
            nm = col ? rich(col.name).trim() : "";
          out.push(ind + "[Database] " + (nm || "a database"));
          kids = false;
          break;
        }
        case "transclusion_reference": {
          const to = b.format?.transclusion_reference_pointer?.id;
          if (to) {
            walk(to, depth);
          }
          kids = false;
          break;
        }
        case "column_list":
        case "column":
        case "transclusion_container":
          break;
        default:
          if (text) {
            out.push(ind + text);
          }
      }
      if (kids && Array.isArray(b.content)) {
        for (const c of b.content) {
          walk(c, LISTISH.has(t) ? depth + 1 : depth);
        }
      }
    };
    const root = rec("block", id);
    if (!root) {
      return null;
    }
    seen.add(id);
    const title = rich(root.properties?.title).trim();
    // a database row: its properties (status, owner, dates…) by their names
    if (root.parent_table === "collection") {
      const schema = rec("collection", root.parent_id)?.schema || {};
      for (const [pid, def] of Object.entries(schema)) {
        if (pid === "title" || !def?.name) {
          continue;
        }
        const val = rich(root.properties?.[pid]).replace(/\s+/g, " ").trim();
        if (val) {
          out.push(`${def.name}: ${val}`);
        }
      }
    }
    for (const c of root.content || []) {
      walk(c, 0);
    }
    return {
      title,
      text: out
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .slice(0, 60000),
      links: [...links.values()],
      missing: [...missing],
    };
  }
  async function readNotion(url, signal) {
    const id = notionPageId(url);
    if (!id) {
      return { ok: false, status: 0 };
    }
    const u = new URL(url),
      origin = u.origin;
    const c = new AbortController(),
      timer = setTimeout(() => c.abort(), 12000),
      onAbort = () => c.abort();
    signal?.addEventListener("abort", onAbort);
    const api = async (path, body) => {
      const headers = { "content-type": "application/json", accept: "application/json" };
      const uid = notionUserId(u.hostname);
      if (uid) {
        headers["x-notion-active-user-header"] = uid;
      }
      const res = await fetch(origin + "/api/v3/" + path, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(body),
        signal: c.signal,
      });
      if (!res.ok) {
        throw Object.assign(new Error("Notion " + res.status), { status: res.status });
      }
      return res.json();
    };
    try {
      const rm = { block: {}, collection: {}, notion_user: {} };
      const take = (m) => {
        for (const k of Object.keys(rm)) {
          Object.assign(rm[k], m?.[k] || {});
        }
      };
      let cursor = { stack: [] };
      for (let n = 0; n < 5; n++) {
        // a long page comes in chunks
        const j = await api("loadPageChunk", {
          pageId: id,
          limit: 100,
          cursor,
          chunkNumber: n,
          verticalColumns: false,
        });
        take(j?.recordMap);
        if (!j?.cursor?.stack?.length) {
          break;
        }
        cursor = j.cursor;
      }
      let page = notionText(id, rm, origin);
      if (!page) {
        return { ok: false, status: 404 };
      } // no access, or not a page
      if (page.missing.length) {
        // blocks the chunks left out (deep inside toggles, synced blocks): once more for those
        try {
          take(
            (
              await api("syncRecordValues", {
                requests: page.missing
                  .slice(0, 100)
                  .map((bid) => ({ pointer: { table: "block", id: bid }, version: -1 })),
              })
            )?.recordMap
          );
          page = notionText(id, rm, origin) || page;
        } catch (e) {
          if (signal?.aborted) {
            throw e;
          }
        }
      }
      const text = (page.title ? page.title + "\n\n" : "") + page.text;
      return text.trim()
        ? { ok: true, title: page.title || "Notion page", desc: "", text, links: page.links, notion: true }
        : { ok: false, status: 0 };
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      return { ok: false, status: e.status || 0 };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
