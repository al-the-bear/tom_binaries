"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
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
    const fill2 = button(doc, "", `tsm-fill-${c.entryId}`, () => actions.fill(c.entryId));
    fill2.className = "fill";
    fill2.append(el(doc, "span", { text: c.title || c.matchedUrl, className: "title" }));
    fill2.append(el(doc, "span", { text: c.userName, className: "user" }));
    item.append(fill2);
    if (c.hasTotp) {
      item.append(button(doc, "Copy code", `tsm-totp-${c.entryId}`, () => actions.copyCode(c.entryId)));
    }
    return item;
  }

  // src/popup.ts
  var api = extensionApi();
  var root = document.getElementById("tsm-root");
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
    label.append(box, " Offer to save logins on this site");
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
