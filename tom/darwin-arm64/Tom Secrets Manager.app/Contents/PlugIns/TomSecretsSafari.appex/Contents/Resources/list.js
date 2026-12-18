"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
  }

  // src/generator.ts
  var classes = [
    "abcdefghijklmnopqrstuvwxyz",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "0123456789",
    "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"
  ];
  var suggestedLength = 20;
  function below(bound, random) {
    const limit = Math.floor(4294967296 / bound) * bound;
    const word = new Uint32Array(1);
    for (; ; ) {
      random(word);
      if (word[0] < limit) return word[0] % bound;
    }
  }
  function suggestPassword(length = suggestedLength, random = (into) => crypto.getRandomValues(into)) {
    if (length < classes.length) throw new RangeError("too short");
    const alphabet = classes.join("");
    const chars = classes.map((c) => c[below(c.length, random)]);
    while (chars.length < length) chars.push(alphabet[below(alphabet.length, random)]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = below(i + 1, random);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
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

  // src/seen.ts
  function watchSeen(doc) {
    const Observer = doc.defaultView?.IntersectionObserver;
    if (!Observer) return () => void 0;
    let seen2;
    try {
      const observer = new Observer(
        (entries) => {
          for (const e of entries) {
            const v = e.isVisible;
            seen2 = typeof v === "boolean" ? v : void 0;
          }
        },
        { threshold: [1], trackVisibility: true, delay: 100 }
      );
      observer.observe(doc.documentElement);
    } catch {
      return () => void 0;
    }
    return () => seen2;
  }
  function notSeenListText() {
    return msg("notSeenList");
  }

  // src/size.ts
  function contentHeight(root2) {
    return Math.ceil(root2.getBoundingClientRect().height);
  }
  function reportSize(api2, token2, root2) {
    let last = -1;
    const report = () => {
      const height = contentHeight(root2);
      if (height === last || height <= 0) return;
      last = height;
      void api2.runtime.sendMessage({ op: "tsm.size", token: token2, height }).catch(() => void 0);
    };
    report();
    const Observer = root2.ownerDocument.defaultView?.ResizeObserver;
    if (Observer) new Observer(report).observe(root2);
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
    const fill = button(doc, "", `tsm-fill-${c.entryId}`, () => actions.fill(c.entryId));
    fill.className = "fill";
    fill.append(el(doc, "span", { text: c.title || c.matchedUrl, className: "title" }));
    fill.append(el(doc, "span", { text: c.userName, className: "user" }));
    item.append(fill);
    if (c.hasTotp) {
      item.append(button(doc, msg("buttonCopyCode"), `tsm-totp-${c.entryId}`, () => actions.copyCode(c.entryId)));
    }
    return item;
  }
  function renderSuggestion(root2, site, password, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const header = el(doc, "header");
    header.append(el(doc, "strong", { text: msg("suggestionHeading", site) }));
    if (actions.close) header.append(closeButton(doc, actions.close));
    root2.append(header);
    root2.append(
      el(doc, "p", {
        text: msg("suggestionNote")
      })
    );
    root2.append(el(doc, "code", { text: password, id: "tsm-suggestion", className: "suggestion" }));
    const row = el(doc, "div", { className: "actions" });
    row.append(button(doc, msg("buttonUseSuggestion"), "tsm-use-suggestion", () => actions.use(password), "primary"));
    row.append(button(doc, msg("buttonAnotherSuggestion"), "tsm-another", actions.another));
    root2.append(row);
  }
  function showNotice(root2, text) {
    const doc = root2.ownerDocument;
    root2.querySelector("#tsm-notice")?.remove();
    root2.prepend(el(doc, "p", { text, id: "tsm-notice", className: "error" }));
  }

  // src/list.ts
  var api = extensionApi();
  var token = location.hash.slice(1);
  var root = document.getElementById("tsm-root");
  localizePage(document);
  var seen = watchSeen(document);
  async function act(message) {
    if (seen() === false) {
      showNotice(root, notSeenListText());
      return void 0;
    }
    const a = await api.runtime.sendMessage(message);
    if (typeof a?.refused === "string") {
      showNotice(root, a.refused);
      return void 0;
    }
    return a;
  }
  async function load(extra = {}) {
    const answer = await api.runtime.sendMessage({ op: "tsm.list", token, ...extra });
    if (answer.newPassword) {
      suggest(answer.site);
      return;
    }
    renderList(root, answer, {
      fill: (entryId) => void act({ op: "tsm.fill", token, entryId }),
      copyCode: (entryId) => void copyCode(entryId),
      unlock: () => void load({ unlock: true }),
      openApp: (entryId) => void api.runtime.sendMessage({ op: "tsm.openApp", entryId }),
      frameSite: () => void load({ frameSite: true }),
      close: () => void api.runtime.sendMessage({ op: "tsm.close", token })
    });
  }
  function suggest(site) {
    renderSuggestion(root, site, suggestPassword(), {
      use: (password) => void act({ op: "tsm.fillNew", token, password }),
      another: () => suggest(site),
      close: () => void api.runtime.sendMessage({ op: "tsm.close", token })
    });
  }
  async function copyCode(entryId) {
    const a = await act({ op: "tsm.totp", token, entryId });
    if (a?.totp) await navigator.clipboard.writeText(a.totp);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") void api.runtime.sendMessage({ op: "tsm.close", token });
  });
  reportSize(api, token, root);
  void load();
})();
