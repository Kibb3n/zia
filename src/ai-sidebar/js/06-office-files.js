  // ---------- Office files (.docx/.pptx/.xlsx are zips of XML) ----------
  async function unzipEntries(buf, want) {
    const u8 = new Uint8Array(buf),
      dv = new DataView(buf);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) {
      e--;
    }
    if (e < 0) {
      throw new Error("not a zip file");
    }
    const n = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const out = {};
    for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
      const method = dv.getUint16(p + 10, true),
        csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true),
        xlen = dv.getUint16(p + 30, true),
        clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (!want(name)) {
        continue;
      }
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const raw = u8.subarray(start, start + csize);
      out[name] =
        method === 0
          ? raw
          : new Uint8Array(
              await new Response(
                new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))
              ).arrayBuffer()
            );
    }
    return out;
  }
  const xmlText = (u8) => new TextDecoder().decode(u8);
  const unEntity = (s) =>
    s
      .replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c))
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  async function officeText(buf, name) {
    const ext = name.toLowerCase().split(".").pop();
    const files = await unzipEntries(buf, (n) =>
      /^(word\/document\.xml|ppt\/slides\/slide\d+\.xml|xl\/sharedStrings\.xml|xl\/workbook\.xml|xl\/worksheets\/sheet\d+\.xml)$/.test(
        n
      )
    );
    if (ext === "docx") {
      const x = files["word/document.xml"];
      return x
        ? unEntity(
            xmlText(x)
              .replace(/<\/w:p>/g, "\n")
              .replace(/<w:tab\/>/g, "\t")
              .replace(/<w:br\/>/g, "\n")
              .replace(/<[^>]+>/g, "")
          ).trim()
        : "";
    }
    const byNum = (a, b) => parseInt(a.match(/\d+/g).pop(), 10) - parseInt(b.match(/\d+/g).pop(), 10);
    if (ext === "pptx") {
      return Object.keys(files)
        .filter((n) => /slides\/slide/.test(n))
        .sort(byNum)
        .map(
          (n, i) =>
            `--- Slide ${i + 1} ---\n` +
            unEntity(
              xmlText(files[n])
                .replace(/<\/a:p>/g, "\n")
                .replace(/<[^>]+>/g, "")
            )
              .replace(/\n{2,}/g, "\n")
              .trim()
        )
        .join("\n\n");
    }
    if (ext === "xlsx") {
      const parse = (u8) => new DOMParser().parseFromString(xmlText(u8), "application/xml");
      const shared = files["xl/sharedStrings.xml"]
        ? [...parse(files["xl/sharedStrings.xml"]).getElementsByTagName("si")].map((si) =>
            [...si.getElementsByTagName("t")].map((t) => t.textContent).join("")
          )
        : [];
      const names = files["xl/workbook.xml"]
        ? [...parse(files["xl/workbook.xml"]).getElementsByTagName("sheet")].map((s) => s.getAttribute("name"))
        : [];
      let out = "";
      for (const [i, n] of Object.keys(files)
        .filter((k) => /worksheets\/sheet/.test(k))
        .sort(byNum)
        .entries()) {
        out += `--- Sheet: ${names[i] || i + 1} ---\n`;
        let rows = 0;
        for (const row of parse(files[n]).getElementsByTagName("row")) {
          if (++rows > 3000) {
            out += "…\n";
            break;
          }
          out +=
            [...row.getElementsByTagName("c")]
              .map((c) => {
                const t = c.getAttribute("t"),
                  v = c.getElementsByTagName("v")[0]?.textContent ?? "";
                return t === "s" ? (shared[+v] ?? "") : t === "inlineStr" ? c.textContent : v;
              })
              .join("\t") + "\n";
        }
        out += "\n";
        if (out.length > PAGE_MAX) {
          break;
        }
      }
      return out.trim();
    }
    return "";
  }

