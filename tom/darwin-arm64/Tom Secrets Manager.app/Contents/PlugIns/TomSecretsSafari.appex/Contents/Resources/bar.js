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
  function notSeenBarText() {
    return msg("notSeenBar");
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
  function renderBar(root2, answer2, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const what = answer2.state === "changed" ? answer2.userName ? msg("barUpdateUser", answer2.userName, answer2.site) : msg("barUpdate", answer2.site) : answer2.userName ? msg("barSaveUser", answer2.userName, answer2.site) : msg("barSave", answer2.site);
    root2.append(el(doc, "strong", { text: msg("barTitle"), id: "tsm-bar-title" }));
    root2.append(el(doc, "p", { text: what, id: "tsm-bar-what" }));
    const row = el(doc, "div", { className: "actions" });
    row.append(button(doc, msg("barButtonSave"), "tsm-bar-save", actions.save, "primary"));
    row.append(button(doc, msg("barButtonNotNow"), "tsm-bar-not-now", actions.notNow));
    row.append(button(doc, msg("barButtonNever"), "tsm-bar-never", actions.never));
    root2.append(row);
  }
  function showNotice(root2, text) {
    const doc = root2.ownerDocument;
    root2.querySelector("#tsm-notice")?.remove();
    root2.prepend(el(doc, "p", { text, id: "tsm-notice", className: "error" }));
  }
  function renderBarOutcome(root2, error) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    root2.append(el(doc, "strong", { text: productName }));
    root2.append(
      el(doc, "p", {
        id: "tsm-bar-outcome",
        text: error ? error.kind === "unavailable" ? msg("barOutcomeUnavailable") : error.kind === "denied" ? msg("barOutcomeDenied") : describeError(error) : msg("barOutcomeSent")
      })
    );
  }

  // src/bar.ts
  var api = extensionApi();
  var token = location.hash.slice(1);
  var root = document.getElementById("tsm-root");
  localizePage(document);
  var seen = watchSeen(document);
  var outcomeMs = 4e3;
  async function answer(choice) {
    if (choice === "save" && seen() === false) {
      showNotice(root, notSeenBarText());
      return;
    }
    const a = await api.runtime.sendMessage({ op: "tsm.barAnswer", token, answer: choice });
    if (choice !== "save") return;
    if (a?.error?.kind === "covered") {
      showNotice(root, a.error.message);
      return;
    }
    renderBarOutcome(root, a?.error);
    setTimeout(
      () => void api.runtime.sendMessage({ op: "tsm.barAnswer", token, answer: "close" }),
      outcomeMs
    );
  }
  async function load() {
    const bar = await api.runtime.sendMessage({ op: "tsm.bar", token });
    if (!bar || bar.error) {
      void api.runtime.sendMessage({ op: "tsm.barAnswer", token, answer: "close" });
      return;
    }
    renderBar(root, bar, {
      save: () => void answer("save"),
      notNow: () => void answer("notNow"),
      never: () => void answer("never")
    });
  }
  reportSize(api, token, root);
  void load();
})();
