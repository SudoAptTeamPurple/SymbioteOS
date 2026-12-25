// Shows an email that came as a web page. Three walls: DOMPurify takes out what can act, the frame runs no scripts,
// and the page's own rules plus MainActivity.java stop every request. Links are only ever offered, never followed.
"use strict";
const Letter = (() => {
  const STYLE = "html{background:#fff}body{margin:14px;font:16px/1.5 Inter,system-ui,sans-serif;color:#1a1a1f;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{color:#4b2a86}pre{white-space:pre-wrap}";
  const PICTURE = /^data:image\/(png|jpe?g|gif|webp);/i;

  /** Returns {html, far}: the safe page, and the addresses of pictures that were left out. */
  function clean(html, cid) {
    const far = [];
    const byId = (id) => { try { return cid[id] || cid[decodeURIComponent(id)]; } catch { return cid[id]; } };
    const css = (s) => s.replace(/@import[^;]*;?/gi, "").replace(/\\/g, "").replace(/(url|image|image-set|src)\s*\([^)]*\)?/gi, "none");
    const P = window.DOMPurify;
    P.removeAllHooks();
    P.addHook("uponSanitizeElement", (n) => { if (n.nodeName === "STYLE") n.textContent = css(n.textContent || ""); });
    P.addHook("afterSanitizeAttributes", (n) => {
      if (n.hasAttribute("style")) n.setAttribute("style", css(n.getAttribute("style")));
      if (n.nodeName === "IMG") {
        const src = (n.getAttribute("src") || "").trim();
        n.removeAttribute("src");
        if (/^cid:/i.test(src)) { const data = byId(src.slice(4)); if (data) n.setAttribute("src", data); }
        else if (PICTURE.test(src)) n.setAttribute("src", src);
        else if (/^https:\/\//i.test(src)) {
          // A one-dot picture only tells the sender that you looked, so it is not even offered.
          const dot = ["width", "height"].some((k) => /^[0-3](px)?$/.test((n.getAttribute(k) || "").trim()));
          if (!dot) { n.setAttribute("data-far", String(far.length)); far.push(src); }
        }
        if (!n.hasAttribute("src")) n.style.display = "none";
      } else for (const k of ["src", "href"]) if (n.hasAttribute(k) && !(n.nodeName === "A" && k === "href")) n.removeAttribute(k);
      if (n.nodeName === "A") { n.removeAttribute("target"); n.removeAttribute("download"); }
    });
    const doc = P.sanitize(html, {
      WHOLE_DOCUMENT: true, RETURN_DOM: true, ALLOW_DATA_ATTR: false, USE_PROFILES: { html: true }, ADD_TAGS: ["style"], FORCE_BODY: false,
      ADD_ATTR: ["data-far"],
      FORBID_TAGS: ["form", "input", "button", "select", "textarea", "option", "meta", "link", "base", "iframe", "frame", "object", "embed", "video", "audio", "source", "track", "picture", "dialog", "map", "area"],
      FORBID_ATTR: ["srcset", "ping", "action", "formaction", "background", "poster", "id", "name", "popover", "autofocus", "tabindex"],
    });
    P.removeAllHooks();
    return { html: `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="referrer" content="no-referrer"><style>${STYLE}</style>${doc.outerHTML}`, far };
  }

  function show(host, m, onLink) {
    const { html, far } = clean(m.html, m.cid);
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin"); // no scripts, forms, windows or moving on; the origin is only so this page can measure it
    frame.title = "The email";
    frame.srcdoc = html;
    const fit = () => {
      const doc = frame.contentDocument?.documentElement;
      if (!doc) return;
      doc.style.zoom = "";
      frame.style.height = "0";
      const wide = doc.scrollWidth, room = frame.clientWidth;
      if (wide > room + 1) doc.style.zoom = String(room / wide);
      frame.style.height = `${Math.ceil(doc.getBoundingClientRect().height) + 2}px`;
      if (doc.scrollHeight > frame.clientHeight) frame.style.height = `${doc.scrollHeight + 2}px`;
    };
    frame.addEventListener("load", () => {
      const doc = frame.contentDocument;
      for (const kind of ["click", "auxclick"]) doc.addEventListener(kind, (e) => {
        const a = e.target.closest?.("a");
        if (!a) return;
        e.preventDefault();
        onLink(a.getAttribute("href") || "", (a.textContent || "").trim());
      });
      fit();
    });
    new ResizeObserver(() => { if (frame.clientWidth !== frame.was) { frame.was = frame.clientWidth; fit(); } }).observe(host);
    host.replaceChildren(frame);
    return {
      far: far.length,
      async pictures(get) {
        let missing = 0;
        await Promise.all([...frame.contentDocument.querySelectorAll("img[data-far]")].slice(0, 60).map(async (img) => {
          try { img.src = await get(far[Number(img.dataset.far)]); img.style.display = ""; await img.decode().catch(() => {}); } catch { missing++; }
        }));
        fit();
        return missing;
      },
    };
  }
  return { show, clean };
})();
