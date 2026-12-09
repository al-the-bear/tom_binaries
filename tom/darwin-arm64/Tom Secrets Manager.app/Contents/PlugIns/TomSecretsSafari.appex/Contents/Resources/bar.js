"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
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
  function renderBar(root2, answer2, actions) {
    const doc = root2.ownerDocument;
    root2.replaceChildren();
    const what = answer2.state === "changed" ? `Update the password of ${answer2.userName ?? "your login"} for ${answer2.site}?` : `Save the login${answer2.userName ? ` ${answer2.userName}` : ""} for ${answer2.site}?`;
    root2.append(el(doc, "strong", { text: "Save in Tom Secrets Manager?", id: "tsm-bar-title" }));
    root2.append(el(doc, "p", { text: what, id: "tsm-bar-what" }));
    const row = el(doc, "div", { className: "actions" });
    row.append(button(doc, "Save", "tsm-bar-save", actions.save, "primary"));
    row.append(button(doc, "Not now", "tsm-bar-not-now", actions.notNow));
    row.append(button(doc, "Never for this site", "tsm-bar-never", actions.never));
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
    root2.append(el(doc, "strong", { text: "Tom Secrets Manager" }));
    root2.append(
      el(doc, "p", {
        id: "tsm-bar-outcome",
        text: error ? error.kind === "unavailable" ? "Tom Secrets Manager is not open, so the login could not be handed to it." : error.kind === "denied" ? 'Tom Secrets Manager refused it: approve this browser ("Always in this browser") first.' : describeError(error) : "Sent to the app: save it there under Proposals."
      })
    );
  }

  // src/bar.ts
  var api = extensionApi();
  var token = location.hash.slice(1);
  var root = document.getElementById("tsm-root");
  var seen = watchSeen(document);
  var outcomeMs = 4e3;
  async function answer(choice) {
    if (choice === "save" && seen() === false) {
      showNotice(root, notSeenText.replace("this list", "this bar"));
      return;
    }
    const a = await api.runtime.sendMessage({ op: "tsm.barAnswer", token, answer: choice });
    if (choice !== "save") return;
    if (a?.error?.kind === "covered") {
      showNotice(root, a.error.message.replace("this list", "this bar"));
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
