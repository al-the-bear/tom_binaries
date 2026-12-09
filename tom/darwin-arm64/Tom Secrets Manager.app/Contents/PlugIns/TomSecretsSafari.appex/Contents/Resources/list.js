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
  var notSeenText = "Nothing was done: the page covered or faded this list. If you can see it, click again.";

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
    b.title = "Close";
    b.setAttribute("aria-label", "Close");
    return b;
  }
  var noHostText = "This browser is not connected to Tom Secrets Manager. In the app, open Settings \u203A Integrations \u203A Browsers and turn this browser on.";
  var noSafariAppText = "The Tom Secrets Manager app could not be reached. Open it once, and turn the extension on in Safari \u203A Settings \u203A Extensions.";
  function describeError(error) {
    switch (error.kind) {
      case "unreachable":
        return error.reason === "safari_app" ? noSafariAppText : noHostText;
      case "denied":
        return error.reason === "not_allowed_op" ? "Tom Secrets Manager does not recognise this browser host: reinstall the browser integration." : `Not allowed: ${error.message}`;
      case "not_running":
        return "Tom Secrets Manager is not running.";
      case "locked":
        return "Tom Secrets Manager is locked.";
      default:
        return error.message;
    }
  }
  function renderList(root2, answer, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const header = el(doc, "header");
    const heading = answer.passkey ? `Sign in to ${answer.site} with a passkey` : answer.site ? `Logins for ${answer.site}` : "Tom Secrets Manager";
    header.append(el(doc, "strong", { text: heading }));
    if (actions.close) header.append(closeButton(doc, actions.close));
    root2.append(header);
    if (answer.error) {
      root2.append(el(doc, "p", { text: describeError(answer.error), className: "error", id: "tsm-error" }));
      return;
    }
    if (answer.state === "not_running") {
      root2.append(el(doc, "p", { text: "Tom Secrets Manager is not running.", id: "tsm-state" }));
      root2.append(button(doc, "Open Tom Secrets Manager", "tsm-open-app", () => actions.openApp(), "primary"));
      return;
    }
    if (answer.state === "locked") {
      root2.append(el(doc, "p", { text: "Tom Secrets Manager is locked.", id: "tsm-state" }));
      root2.append(button(doc, "Unlock in Tom Secrets Manager", "tsm-unlock", () => actions.unlock(), "primary"));
      return;
    }
    if (answer.crossSite) {
      root2.append(
        el(doc, "p", {
          text: `The login form is in a frame of ${answer.crossSite}, inside ${answer.site}.`,
          id: "tsm-cross-site"
        })
      );
      root2.append(
        button(
          doc,
          `Show the logins of ${answer.crossSite}`,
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
          text: "No login of this site that this browser may use. Tom Secrets Manager asks you to approve the browser when the app is open; a refusal stays under Clients \u203A Allow list.",
          id: "tsm-none"
        })
      );
      return;
    }
    const filter = el(doc, "input", { id: "tsm-filter" });
    filter.type = "search";
    filter.placeholder = "Filter";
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
      item.append(button(doc, "Copy code", `tsm-totp-${c.entryId}`, () => actions.copyCode(c.entryId)));
    }
    return item;
  }
  function renderSuggestion(root2, site, password, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const header = el(doc, "header");
    header.append(el(doc, "strong", { text: `A new password for ${site}` }));
    if (actions.close) header.append(closeButton(doc, actions.close));
    root2.append(header);
    root2.append(
      el(doc, "p", {
        text: "Suggested by Tom Secrets Manager. After you submit the form, the extension offers to save it."
      })
    );
    root2.append(el(doc, "code", { text: password, id: "tsm-suggestion", className: "suggestion" }));
    const row = el(doc, "div", { className: "actions" });
    row.append(button(doc, "Use this password", "tsm-use-suggestion", () => actions.use(password), "primary"));
    row.append(button(doc, "Another", "tsm-another", actions.another));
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
  var seen = watchSeen(document);
  async function act(message) {
    if (seen() === false) {
      showNotice(root, notSeenText);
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
