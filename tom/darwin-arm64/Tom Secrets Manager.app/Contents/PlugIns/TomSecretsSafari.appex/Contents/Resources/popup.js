"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
  }

  // src/i18n.ts
  var installed;
  function lookup() {
    if (installed) return installed;
    try {
      const i18n = extensionApi().i18n;
      if (i18n) return (name, substitutions) => i18n.getMessage(name, substitutions);
    } catch {
    }
    return void 0;
  }
  function msg(name, ...substitutions) {
    const text = lookup()?.(name, substitutions.length > 0 ? substitutions : void 0);
    return text || name;
  }
  function uiLanguage() {
    try {
      return extensionApi().i18n?.getUILanguage?.();
    } catch {
      return void 0;
    }
  }
  function localizePage(doc) {
    const lang = uiLanguage();
    if (lang) doc.documentElement.lang = lang;
    for (const el2 of Array.from(doc.querySelectorAll("[data-i18n]"))) {
      const name = el2.dataset.i18n;
      if (name) el2.textContent = msg(name);
    }
  }

  // src/view.ts
  var productName = "Tom Secrets Manager";
  function el(doc, tag, props = {}) {
    const e = doc.createElement(tag);
    if (props.text !== void 0) e.textContent = props.text;
    if (props.className) e.className = props.className;
    if (props.id) e.id = props.id;
    return e;
  }
  function button(doc, text, id, onClick, className) {
    const b = el(doc, "button", { text, id, className });
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function closeButton(doc, onClick) {
    const b = button(doc, "\xD7", "tsm-close", onClick, "close");
    const label = msg("closeButton");
    b.title = label;
    b.setAttribute("aria-label", label);
    return b;
  }
  function noHostText() {
    return msg("errorNoHost");
  }
  function noSafariAppText() {
    return msg("errorNoSafariApp");
  }
  function describeError(error) {
    switch (error.kind) {
      case "unreachable":
        return error.reason === "safari_app" ? noSafariAppText() : noHostText();
      case "denied":
        return error.reason === "not_allowed_op" ? msg("errorHostNotRecognised") : msg("errorNotAllowed", error.message);
      case "not_running":
        return msg("stateNotRunning");
      case "locked":
        return msg("stateLocked");
      default:
        return error.message;
    }
  }
  function renderList(root2, answer, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const header = el(doc, "header");
    const heading = answer.passkey ? msg("listHeadingPasskey", answer.site) : answer.site ? msg("listHeadingLogins", answer.site) : productName;
    header.append(el(doc, "strong", { text: heading }));
    if (actions.close) header.append(closeButton(doc, actions.close));
    root2.append(header);
    if (answer.error) {
      root2.append(el(doc, "p", { text: describeError(answer.error), className: "error", id: "tsm-error" }));
      return;
    }
    if (answer.state === "not_running") {
      root2.append(el(doc, "p", { text: msg("stateNotRunning"), id: "tsm-state" }));
      root2.append(button(doc, msg("buttonOpenApp"), "tsm-open-app", () => actions.openApp(), "primary"));
      return;
    }
    if (answer.state === "locked") {
      root2.append(el(doc, "p", { text: msg("stateLocked"), id: "tsm-state" }));
      root2.append(button(doc, msg("buttonUnlock"), "tsm-unlock", () => actions.unlock(), "primary"));
      return;
    }
    if (answer.crossSite) {
      root2.append(
        el(doc, "p", {
          text: msg("crossSiteText", answer.crossSite, answer.site),
          id: "tsm-cross-site"
        })
      );
      root2.append(
        button(
          doc,
          msg("crossSiteButton", answer.crossSite),
          "tsm-frame-site",
          () => actions.frameSite(),
          "primary"
        )
      );
      return;
    }
    if (answer.candidates.length === 0) {
      root2.append(
        el(doc, "p", {
          text: msg("listNoCandidates"),
          id: "tsm-none"
        })
      );
      return;
    }
    const filter = el(doc, "input", { id: "tsm-filter" });
    filter.type = "search";
    filter.placeholder = msg("filterPlaceholder");
    filter.setAttribute("aria-label", filter.placeholder);
    const list = el(doc, "ul", { id: "tsm-candidates" });
    const show = (query) => {
      list.replaceChildren(
        ...answer.candidates.filter((c) => matchesFilter(c, query)).map((c) => candidateItem(doc, c, actions))
      );
    };
    filter.addEventListener("input", () => show(filter.value));
    if (answer.candidates.length > 5) root2.append(filter);
    root2.append(list);
    show("");
  }
  function matchesFilter(c, query) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [c.title, c.userName, c.matchedUrl].some((t) => t.toLowerCase().includes(q));
  }
  function candidateItem(doc, c, actions) {
    const item = el(doc, "li", { className: "candidate" });
    item.dataset.entry = c.entryId;
    const fill2 = button(doc, "", `tsm-fill-${c.entryId}`, () => actions.fill(c.entryId));
    fill2.className = "fill";
    fill2.append(el(doc, "span", { text: c.title || c.matchedUrl, className: "title" }));
    fill2.append(el(doc, "span", { text: c.userName, className: "user" }));
    item.append(fill2);
    if (c.hasTotp) {
      item.append(button(doc, msg("buttonCopyCode"), `tsm-totp-${c.entryId}`, () => actions.copyCode(c.entryId)));
    }
    return item;
  }

  // src/popup.ts
  var api = extensionApi();
  var root = document.getElementById("tsm-root");
  localizePage(document);
  async function load(unlock = false) {
    const answer = await api.runtime.sendMessage({ op: "tsm.popup", unlock });
    const token = answer.token;
    renderList(root, answer, {
      fill: (entryId) => void fill(token, entryId),
      copyCode: (entryId) => void copyCode(token, entryId),
      unlock: () => void load(true),
      openApp: (entryId) => void api.runtime.sendMessage({ op: "tsm.openApp", entryId }),
      frameSite: () => void 0
    });
    if (answer.site) root.append(neverToggle(answer.never === true));
  }
  function neverToggle(never) {
    const label = document.createElement("label");
    label.id = "tsm-never-toggle";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !never;
    box.addEventListener("change", () => {
      void api.runtime.sendMessage({ op: "tsm.never", never: !box.checked });
    });
    label.append(box, ` ${msg("popupOfferToSave")}`);
    return label;
  }
  async function fill(token, entryId) {
    if (!token) return;
    await api.runtime.sendMessage({ op: "tsm.fill", token, entryId });
    window.close();
  }
  async function copyCode(token, entryId) {
    if (!token) return;
    const a = await api.runtime.sendMessage({ op: "tsm.totp", token, entryId });
    if (a?.totp) await navigator.clipboard.writeText(a.totp);
  }
  void load();
})();
