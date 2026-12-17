"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
  }

  // src/detect.ts
  var userNameAutocomplete = /* @__PURE__ */ new Set(["username", "email"]);
  var userNameNames = /user|login|email|e-mail|account|identifier|ident|nutzer|benutzer/i;
  var otpNames = /otp|totp|2fa|mfa|one.?time|token|verification|code/i;
  function allInputs(root) {
    const found = [];
    const walk = (node) => {
      for (const el of Array.from(node.querySelectorAll("*"))) {
        if (el instanceof (el.ownerDocument?.defaultView ?? globalThis).HTMLInputElement) {
          found.push(el);
        }
        const shadow = el.shadowRoot;
        if (shadow) walk(shadow);
      }
    };
    walk(root);
    return found;
  }
  function fillable(input) {
    if (input.disabled || input.readOnly) return false;
    if (input.type === "hidden") return false;
    const style = input.ownerDocument.defaultView?.getComputedStyle(input);
    return !(style && (style.display === "none" || style.visibility === "hidden"));
  }
  function autocompleteOf(input) {
    return (input.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
  }
  function isOtpField(input) {
    if (autocompleteOf(input).includes("one-time-code")) return true;
    if (input.type === "password" || input.type === "email") return false;
    const named = `${input.name} ${input.id}`;
    return otpNames.test(named) && (input.inputMode === "numeric" || input.maxLength === 6 || input.maxLength === 8);
  }
  function isUserNameField(input) {
    const ac = autocompleteOf(input);
    if (ac.some((a) => userNameAutocomplete.has(a))) return true;
    if (ac.includes("current-password") || ac.includes("new-password")) return false;
    if (input.type === "email") return true;
    if (input.type !== "text" && input.type !== "") return false;
    if (isOtpField(input)) return false;
    return userNameNames.test(`${input.name} ${input.id} ${input.placeholder}`);
  }
  function loginFields(root) {
    const inputs = allInputs(root).filter(fillable);
    const passwords = inputs.filter((i) => i.type === "password");
    const password = passwords.find((p) => autocompleteOf(p).includes("current-password")) ?? passwords.find((p) => !autocompleteOf(p).includes("new-password"));
    const otp = inputs.find(isOtpField);
    let userName;
    if (password) {
      const before = inputs.slice(0, inputs.indexOf(password));
      userName = [...before].reverse().find(isUserNameField) ?? [...before].reverse().find((i) => i.type === "text" || i.type === "email");
    } else {
      userName = inputs.find(isUserNameField);
    }
    return { userName, password, otp };
  }
  function hasLogin(fields) {
    return Boolean(fields.password ?? fields.userName ?? fields.otp);
  }
  function newPasswordFields(root) {
    const passwords = allInputs(root).filter((i) => fillable(i) && i.type === "password");
    const marked = passwords.filter((p) => autocompleteOf(p).includes("new-password"));
    if (marked.length > 0) return marked;
    return passwords.length === 3 ? passwords.slice(1) : [];
  }
  function submittedLogin(root) {
    const fresh = newPasswordFields(root).filter((f) => f.value);
    const login = loginFields(root);
    const userName = login.userName?.value.trim() || void 0;
    if (fresh.length > 0) {
      if (fresh.length > 1 && fresh.some((f) => f.value !== fresh[0].value)) return void 0;
      return { userName, password: fresh[0].value, change: true };
    }
    const password = login.password?.value;
    if (!password) return void 0;
    return { userName, password, change: false };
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

  // src/visibility.ts
  function browserProbe(doc) {
    const view = doc.defaultView;
    return {
      style: (el) => (view ?? window).getComputedStyle(el),
      rect: (el) => el.getBoundingClientRect(),
      at: (x, y) => doc.elementsFromPoint ? doc.elementsFromPoint(x, y) : [],
      viewport: () => ({
        width: view?.innerWidth ?? doc.documentElement.clientWidth,
        height: view?.innerHeight ?? doc.documentElement.clientHeight
      }),
      now: () => Date.now()
    };
  }
  var minOpacity = 0.95;
  var armDelayMs = 500;
  var minFieldWidth = 60;
  var minFieldHeight = 16;
  function parentOf(el) {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root && "host" in root ? root.host ?? null : null;
  }
  var number = (s) => {
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : Number.NaN;
  };
  function filterProblem(filter) {
    if (!filter || filter === "none") return void 0;
    for (const m of filter.matchAll(/([a-z-]+)\(([^)]*)\)/g)) {
      const [, name, raw] = m;
      const arg = raw.trim();
      const value = arg.endsWith("%") ? number(arg) / 100 : number(arg);
      switch (name) {
        case "opacity":
          if (!(value >= minOpacity)) return `filter: opacity(${arg})`;
          break;
        case "brightness":
        case "contrast":
          if (!(value >= 0.5 && value <= 2)) return `filter: ${name}(${arg})`;
          break;
        case "blur":
          if (!(number(arg) <= 1)) return `filter: blur(${arg})`;
          break;
        case "invert":
        case "hue-rotate":
        case "sepia":
        case "grayscale":
        case "saturate":
        case "drop-shadow":
          break;
        default:
          return `filter: ${name}()`;
      }
    }
    return void 0;
  }
  function transformProblem(transform) {
    if (!transform || transform === "none") return void 0;
    const m = /^matrix\(([^)]*)\)$/.exec(transform.trim());
    if (!m) return `transform: ${transform}`;
    const [a, b, c, d] = m[1].split(",").map((s) => number(s));
    const turned = Math.abs(b) > 0.01 || Math.abs(c) > 0.01;
    const scaled = !(a >= 0.9 && a <= 1.1 && d >= 0.9 && d <= 1.1);
    return turned || scaled ? `transform: ${transform}` : void 0;
  }
  function drawnProblem(el, probe) {
    let opacity = 1;
    for (let e = el; e; e = parentOf(e)) {
      const s = probe.style(e);
      if (s.display === "none") return "display: none";
      if (e === el && s.visibility !== "visible") return `visibility: ${s.visibility}`;
      opacity *= Number.isFinite(number(s.opacity)) ? number(s.opacity) : 1;
      if (opacity < minOpacity) return `opacity ${opacity.toFixed(2)}`;
      const filter = filterProblem(s.filter);
      if (filter) return filter;
      if (s.clipPath && s.clipPath !== "none") return `clip-path: ${s.clipPath}`;
      const mask = s.maskImage ?? s.webkitMaskImage;
      if (mask && mask !== "none") return "mask";
      if (s.mixBlendMode && s.mixBlendMode !== "normal") return `mix-blend-mode: ${s.mixBlendMode}`;
      const transform = transformProblem(s.transform);
      if (transform) return transform;
    }
    return void 0;
  }
  function shareInViewport(rect, probe) {
    const { width, height } = probe.viewport();
    const w = Math.max(0, Math.min(rect.right, width) - Math.max(rect.left, 0));
    const h = Math.max(0, Math.min(rect.bottom, height) - Math.max(rect.top, 0));
    const area = rect.width * rect.height;
    return area > 0 ? w * h / area : 0;
  }
  function testPoints(rect, inset = 8) {
    const i = Math.min(inset, rect.width / 4, rect.height / 4);
    return [
      [rect.left + rect.width / 2, rect.top + rect.height / 2],
      [rect.left + i, rect.top + i],
      [rect.right - i, rect.top + i],
      [rect.left + i, rect.bottom - i],
      [rect.right - i, rect.bottom - i]
    ];
  }
  function within(inner, outer) {
    for (let e = inner; e; e = parentOf(e)) if (e === outer) return true;
    return false;
  }
  function hitProblem(el, rect, probe) {
    for (const [x, y] of testPoints(rect)) {
      const top = probe.at(x, y)[0];
      if (!top || !within(top, el)) {
        const [px, py] = [String(Math.round(x)), String(Math.round(y))];
        return top ? msg("problemCoveredAt", top.tagName.toLowerCase(), px, py) : msg("problemNothingAt", px, py);
      }
    }
    return void 0;
  }
  function paintedZ(el, probe) {
    let z = 0;
    for (let e = el; e; e = parentOf(e)) {
      const s = probe.style(e);
      if (s.position !== "static") {
        const n = Number.parseInt(s.zIndex, 10);
        if (Number.isFinite(n)) z = Math.max(z, n);
      }
    }
    return z;
  }
  function intersects(a, b) {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  }
  function coverProblem(host, rect, probe, doc, own = /* @__PURE__ */ new Set()) {
    const hostZ = paintedZ(host, probe);
    let after = false;
    for (const e of Array.from(doc.querySelectorAll("*"))) {
      if (e === host) {
        after = true;
        continue;
      }
      if (within(e, host) || within(host, e) || own.has(e)) continue;
      const top = matchesTopLayer(e);
      if (!top && !(after && paintedZ(e, probe) >= hostZ)) continue;
      const s = probe.style(e);
      if (s.display === "none" || s.visibility !== "visible") continue;
      if (!(number(s.opacity) > 0.05)) continue;
      const r = probe.rect(e);
      if (r.width < 1 || r.height < 1 || !intersects(r, rect)) continue;
      return msg("problemCovered", e.tagName.toLowerCase());
    }
    return void 0;
  }
  function matchesTopLayer(e) {
    for (const selector of [":modal", ":popover-open", ":fullscreen"]) {
      try {
        if (e.matches(selector)) return true;
      } catch {
      }
    }
    return false;
  }
  function clickProblem(box, host, probe, doc, expected, changedAt, own = /* @__PURE__ */ new Set()) {
    if (probe.now() - changedAt < armDelayMs) return msg("problemJustShown");
    const drawn = drawnProblem(box, probe);
    if (drawn) return drawn;
    const rect = probe.rect(box);
    if (expected) {
      const off = Math.abs(rect.left - expected.left) > 2 || Math.abs(rect.top - expected.top) > 2 || Math.abs(rect.width - expected.width) > 2 || Math.abs(rect.height - expected.height) > 2;
      if (off) return msg("problemMoved");
    }
    if (shareInViewport(rect, probe) < 0.5) return msg("problemMostlyOutside");
    return hitProblem(host, rect, probe) ?? coverProblem(host, rect, probe, doc, own);
  }
  function fieldProblem(field, probe, own = /* @__PURE__ */ new Set()) {
    const drawn = drawnProblem(field, probe);
    if (drawn) return drawn;
    const rect = probe.rect(field);
    if (rect.width < minFieldWidth || rect.height < minFieldHeight) {
      return msg("problemTooSmall", String(Math.round(rect.width)), String(Math.round(rect.height)));
    }
    if (shareInViewport(rect, probe) < 0.5) return msg("problemOutside");
    const [x, y] = testPoints(rect)[0];
    const top = probe.at(x, y).find((e) => ![...own].some((o) => within(e, o)));
    if (top && !within(top, field)) return msg("problemCovered", top.tagName.toLowerCase());
    return void 0;
  }

  // src/fill.ts
  function setFieldValue(input, value) {
    const view = input.ownerDocument.defaultView;
    const proto = view?.HTMLInputElement.prototype ?? HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    input.focus();
    if (setter) {
      setter.call(input, value);
    } else {
      input.value = value;
    }
    const Ev = view?.Event ?? Event;
    input.dispatchEvent(new Ev("input", { bubbles: true }));
    input.dispatchEvent(new Ev("change", { bubbles: true }));
  }
  function typeFieldValue(input, value) {
    const view = input.ownerDocument.defaultView;
    const Key = view?.KeyboardEvent ?? KeyboardEvent;
    const Input = view?.InputEvent ?? view?.Event ?? Event;
    input.focus();
    setFieldValue(input, "");
    let typed = "";
    for (const ch of value) {
      input.dispatchEvent(new Key("keydown", { key: ch, bubbles: true }));
      typed += ch;
      const setter = Object.getOwnPropertyDescriptor(
        view?.HTMLInputElement.prototype ?? HTMLInputElement.prototype,
        "value"
      )?.set;
      if (setter) setter.call(input, typed);
      else input.value = typed;
      input.dispatchEvent(new Input("input", { bubbles: true }));
      input.dispatchEvent(new Key("keyup", { key: ch, bubbles: true }));
    }
    input.dispatchEvent(new (view?.Event ?? Event)("change", { bubbles: true }));
  }
  function hiddenText(kind, problem) {
    switch (kind) {
      case "userName":
        return msg("fieldHiddenUserName", problem);
      case "password":
        return msg("fieldHiddenPassword", problem);
      case "otp":
        return msg("fieldHiddenOneTimeCode", problem);
      case "newPassword":
        return msg("fieldHiddenNewPassword", problem);
    }
  }
  function hiddenField(targets, probe, own = /* @__PURE__ */ new Set()) {
    if (!probe) return void 0;
    for (const [field, what] of targets) {
      field.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      const problem = fieldProblem(field, probe, own);
      if (problem) return hiddenText(what, problem);
    }
    return void 0;
  }
  async function fillLogin(fields, values, retryAfterMs = 300, probe, own = /* @__PURE__ */ new Set()) {
    const pairs = [
      [fields.userName, values.userName],
      [fields.password, values.password],
      [fields.otp, values.totp]
    ];
    const names = ["userName", "password", "otp"];
    const refused = hiddenField(
      pairs.flatMap(
        ([field, value], i) => field && value ? [[field, names[i]]] : []
      ),
      probe,
      own
    );
    if (refused) return { userName: false, password: false, totp: false, refused };
    for (const [field, value] of pairs) {
      if (field && value) setFieldValue(field, value);
    }
    if (retryAfterMs > 0) {
      await new Promise((r) => setTimeout(r, retryAfterMs));
      for (const [field, value] of pairs) {
        if (field && value && field.value !== value) typeFieldValue(field, value);
      }
    }
    return {
      userName: Boolean(fields.userName && values.userName),
      password: Boolean(fields.password && values.password),
      totp: Boolean(fields.otp && values.totp)
    };
  }

  // src/icons.ts
  var iconSize = 18;
  var edgeInset = 6;
  var safariInset = edgeInset + 26;
  function iconInsetFor(family) {
    return family === "safari" ? safariInset : edgeInset;
  }
  var minFieldWidth2 = 60;
  var minFieldHeight2 = 16;
  var shieldPath = "M12 1 3 5v6c0 5.6 3.8 10.7 9 12 5.2-1.3 9-6.4 9-12V5l-9-4zm0 6a3 3 0 0 1 1.5 5.6V17h-3v-4.4A3 3 0 0 1 12 7z";
  function shield(doc) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(iconSize));
    svg.setAttribute("height", String(iconSize));
    svg.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("fill", "#2E6B5A");
    path.setAttribute("d", shieldPath);
    svg.appendChild(path);
    return svg;
  }
  var FieldIcons = class {
    constructor(doc, onClick, guard, rightInset = edgeInset) {
      this.doc = doc;
      this.onClick = onClick;
      this.guard = guard;
      this.rightInset = rightInset;
      const view = doc.defaultView;
      const later = () => this.schedulePlace();
      view?.addEventListener("scroll", later, { capture: true, passive: true });
      view?.addEventListener("resize", later, { passive: true });
    }
    icons = [];
    framePending = false;
    /** The fields that have an icon now. */
    get fields() {
      return this.icons.map((i) => i.field);
    }
    /** The icons' elements in the page. */
    get hosts() {
      return this.icons.map((i) => i.host);
    }
    /** Shows an icon at each of [targets], removing those of fields gone;
     *  icons of fields still there stay as they are. */
    update(targets) {
      const keep = [];
      for (const icon of this.icons) {
        const still = targets.find((t) => t.field === icon.field && t.kind === icon.kind);
        if (still && icon.field.isConnected) keep.push(icon);
        else icon.host.remove();
      }
      for (const t of targets) {
        if (keep.some((i) => i.field === t.field)) continue;
        const made = this.create(t.field, t.kind);
        keep.push({ ...t, ...made, placedAt: this.guard?.probe.now() ?? 0 });
      }
      this.icons = keep;
      this.place();
    }
    /** Removes every icon. */
    clear() {
      for (const icon of this.icons) icon.host.remove();
      this.icons = [];
    }
    /** Why a click on [icon] must not open the list, or undefined: the page
     *  hid, covered or moved the shield (DOM-based clickjacking). */
    clickProblem(icon) {
      const guard = this.guard;
      if (!guard) return void 0;
      const view = this.doc.defaultView;
      const at = icon.at;
      const own = new Set(guard.own());
      for (const other of this.icons) if (other !== icon) own.add(other.host);
      return clickProblem(
        icon.button,
        icon.host,
        guard.probe,
        this.doc,
        at && {
          left: at.left - (view?.scrollX ?? 0),
          top: at.top - (view?.scrollY ?? 0),
          width: iconSize,
          height: iconSize
        },
        Math.max(icon.placedAt, guard.uiMovedAt()),
        own
      );
    }
    create(field, kind) {
      const host = this.doc.createElement("tom-secrets-icon");
      const root = host.attachShadow({ mode: "closed" });
      const button = this.doc.createElement("button");
      button.type = "button";
      button.title = kind === "newPassword" ? msg("shieldSuggestPassword") : msg("shieldLogins");
      button.setAttribute("aria-label", button.title);
      button.style.cssText = `all:initial;cursor:pointer;display:block;width:${iconSize}px;height:${iconSize}px;`;
      button.appendChild(shield(this.doc));
      button.addEventListener("mousedown", (e) => e.preventDefault());
      button.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const icon = this.icons.find((i) => i.button === button);
        if (icon && this.clickProblem(icon)) return;
        this.onClick(field, kind);
      });
      root.appendChild(button);
      host.style.cssText = "all:initial;position:absolute;z-index:2147483646;display:none;";
      (this.doc.body ?? this.doc.documentElement).appendChild(host);
      return { host, button };
    }
    schedulePlace() {
      if (this.framePending) return;
      this.framePending = true;
      const view = this.doc.defaultView;
      const run = () => {
        this.framePending = false;
        this.place();
      };
      if (view?.requestAnimationFrame) view.requestAnimationFrame(run);
      else run();
    }
    /** Puts each icon over its field's right edge; hides it while the field
     *  is not shown or too small. */
    place() {
      const view = this.doc.defaultView;
      for (const icon of this.icons) {
        const { field, host } = icon;
        const rect = field.getBoundingClientRect();
        if (rect.width < minFieldWidth2 || rect.height < minFieldHeight2) {
          host.style.display = "none";
          icon.at = void 0;
          continue;
        }
        const top = Math.round(rect.top + (view?.scrollY ?? 0) + (rect.height - iconSize) / 2);
        const left = Math.round(
          rect.right + (view?.scrollX ?? 0) - iconSize - this.rightInset
        );
        if (icon.at?.top !== top || icon.at?.left !== left) {
          icon.at = { left, top };
          icon.placedAt = this.guard?.probe.now() ?? 0;
        }
        host.style.display = "block";
        host.style.top = `${top}px`;
        host.style.left = `${left}px`;
      }
    }
  };

  // src/content.ts
  var contentStartedEvent = "tom-secrets-content-started";
  var listWidth = 340;
  var listMinHeight = 48;
  var listMaxHeight = 300;
  var listFirstHeight = 64;
  var barWidth = 380;
  var barMinHeight = 48;
  var barMaxHeight = 200;
  var barFirstHeight = 104;
  function frameHeight(height, min, max) {
    if (!Number.isFinite(height)) return min;
    return Math.min(max, Math.max(min, Math.ceil(height)));
  }
  function refusal(what, problem) {
    return what === "list" ? msg("refusedList", problem) : msg("refusedBar", problem);
  }
  var submitWords = /sign\s?in|log\s?in|continue|next|submit|save|change|update|register|sign\s?up|create|anmelden|weiter|speichern/i;
  var ContentScript = class {
    constructor(doc, api, probe = browserProbe(doc)) {
      this.doc = doc;
      this.api = api;
      this.probe = probe;
    }
    fields = {};
    newFields = [];
    token;
    host;
    anchorField;
    barToken;
    barHost;
    listFrame;
    barFrame;
    icons;
    observer;
    scheduled = false;
    lastCaptured = { key: "", at: 0 };
    /** The page script's sign-in waiting for the passkey list: its id. */
    passkeyRequest;
    /** Where the list was put: document coordinates, or fixed at the top
     *  right of the viewport. */
    listAt;
    /** When the list and the bar last appeared or changed size, and when the
     *  page last scrolled or resized (a click right after is not taken). */
    listChangedAt = 0;
    barChangedAt = 0;
    uiMovedAt = 0;
    /** Starts watching [doc] and answering the background. */
    /** Whether this content script gave way to a newer one. */
    retired = false;
    /** Whether this content script's extension is gone (updated, turned off
     *  or removed): its runtime has no id any more, or cannot be read. */
    orphaned() {
      try {
        return !this.api.runtime.id;
      } catch {
        return true;
      }
    }
    /** Takes this content script's icons, list, bar and watching away. */
    retire() {
      this.retired = true;
      this.observer?.disconnect();
      this.icons?.clear();
      this.host?.remove();
      this.barHost?.remove();
    }
    install() {
      const View = this.doc.defaultView;
      this.doc.dispatchEvent(
        new (View?.CustomEvent ?? CustomEvent)(contentStartedEvent)
      );
      this.doc.addEventListener(contentStartedEvent, () => {
        if (!this.retired && this.orphaned()) this.retire();
      });
      const probe = this.probe;
      this.icons = new FieldIcons(
        this.doc,
        (field, kind) => void this.openList(field, kind === "newPassword"),
        probe ? {
          probe,
          uiMovedAt: () => this.uiMovedAt,
          own: () => new Set([this.host, this.barHost].filter((h) => !!h))
        } : void 0,
        iconInsetFor(false ? void 0 : "safari")
      );
      const moved = () => {
        this.uiMovedAt = this.now();
      };
      this.doc.defaultView?.addEventListener("scroll", moved, { capture: true, passive: true });
      this.doc.defaultView?.addEventListener("resize", moved, { passive: true });
      this.refresh();
      if (View?.MutationObserver) {
        this.observer = new View.MutationObserver(() => this.schedule());
        this.observer.observe(this.doc.documentElement, { childList: true, subtree: true });
      }
      this.api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        this.onMessage(message).then(sendResponse, () => sendResponse(null));
        return true;
      });
      this.doc.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && this.token) void this.closeList(true);
      });
      this.doc.addEventListener("submit", () => void this.capture(), true);
      this.doc.addEventListener(
        "keydown",
        (e) => {
          const target = e.target;
          if (e.key === "Enter" && target?.type === "password") void this.capture();
        },
        true
      );
      this.doc.addEventListener(
        "click",
        (e) => {
          if (this.isSubmitButton(e.target)) void this.capture();
        },
        true
      );
      if (this.isTop()) void this.showPendingBar();
      this.doc.defaultView?.addEventListener("message", (event) => {
        const data = event.data;
        if (event.source !== this.doc.defaultView || data?.__tsm !== "webauthn-request") return;
        void this.passkey(data);
      });
    }
    /** Answers the page script's request [r] (DP-120): a sign-in shows the
     *  list of the page's passkeys first; anything Tom Secrets Manager cannot
     *  answer is the browser's own. */
    async passkey(r) {
      const answer = await this.api.runtime.sendMessage(
        r.kind === "get" ? { op: "tsm.passkeyGet", options: r.options } : { op: "tsm.passkeyCreate", options: r.options }
      ).catch(() => ({ fallback: true }));
      if (answer?.token && answer.listUrl) {
        this.passkeyRequest = { token: answer.token, id: r.id };
        this.removeList();
        this.token = answer.token;
        this.showList(answer.listUrl, true);
        return;
      }
      this.answerPage(r.id, answer ?? { fallback: true });
    }
    answerPage(id, answer) {
      const { credential, error, fallback } = answer;
      this.doc.defaultView?.postMessage(
        { __tsm: "webauthn-answer", id, credential, error, fallback },
        "*"
      );
    }
    isTop() {
      const view = this.doc.defaultView;
      try {
        return !view || view.top === view;
      } catch {
        return false;
      }
    }
    isSubmitButton(target) {
      const View = this.doc.defaultView;
      if (!View || !(target instanceof View.Element)) return false;
      const button = target.closest("button, input[type=submit], [role=button]");
      if (!button) return false;
      if (button instanceof View.HTMLInputElement) return button.type === "submit";
      if (button instanceof View.HTMLButtonElement && button.form) {
        return button.type === "submit";
      }
      return submitWords.test(button.textContent ?? "");
    }
    /** Reports the submitted login (once per user name and password a few
     *  seconds apart) to the background, which decides about the bar. */
    async capture() {
      const submitted = submittedLogin(this.doc);
      if (!submitted) return false;
      const key = `${submitted.userName ?? ""}\0${submitted.password}`;
      const now = Date.now();
      if (this.lastCaptured.key === key && now - this.lastCaptured.at < 5e3) return false;
      this.lastCaptured = { key, at: now };
      await this.api.runtime.sendMessage({
        op: "tsm.captured",
        userName: submitted.userName,
        password: submitted.password,
        change: submitted.change,
        title: this.doc.title || void 0
      }).catch(() => void 0);
      return true;
    }
    async showPendingBar() {
      const pending = await this.api.runtime.sendMessage({ op: "tsm.barPending" }).catch(() => null);
      if (pending?.token && pending.barUrl) this.showBar(pending.token, pending.barUrl);
    }
    schedule() {
      if (this.scheduled || this.retired) return;
      this.scheduled = true;
      (this.doc.defaultView ?? globalThis).setTimeout(() => {
        this.scheduled = false;
        this.refresh();
      }, 200);
    }
    /** The login fields as they are now; the icons follow them. */
    refresh() {
      this.fields = loginFields(this.doc);
      if (this.retired) return this.fields;
      this.newFields = newPasswordFields(this.doc);
      this.icons?.update([
        ...[this.fields.userName, this.fields.password].filter((f) => f !== void 0).map((field) => ({ field, kind: "login" })),
        ...this.newFields.slice(0, 1).map((field) => ({ field, kind: "newPassword" }))
      ]);
      return this.fields;
    }
    /** The field the list is placed at: the focused login field, else the
     *  user-name field, else the password or one-time-code field. */
    anchor() {
      if (this.anchorField?.isConnected) return this.anchorField;
      const f = this.fields;
      const focused = this.doc.activeElement;
      for (const field of [f.userName, f.password, f.otp]) {
        if (field && (field === focused || field.getRootNode() === focused?.shadowRoot)) {
          return field;
        }
      }
      return f.userName ?? f.password ?? f.otp;
    }
    async onMessage(message) {
      switch (message.op) {
        case "tsm.openListHere":
          if (!this.doc.hasFocus()) return null;
          return this.openList();
        case "tsm.doFill": {
          if (!message.popup) {
            if (message.token !== this.token) return null;
            const problem = this.listProblem();
            if (problem) return { refused: refusal("list", problem) };
          }
          this.refresh();
          const outcome = await fillLogin(
            this.fields,
            message.values,
            300,
            this.probe ?? void 0,
            this.own(void 0)
          );
          if (outcome.refused) return { ...outcome, refused: msg("nothingFilled", outcome.refused) };
          if (!message.popup) await this.closeList(false);
          return outcome;
        }
        case "tsm.checkList": {
          if (message.token !== this.token) return null;
          const problem = this.listProblem();
          return problem ? { refused: refusal("list", problem) } : { ok: true };
        }
        case "tsm.checkBar": {
          if (message.token !== this.barToken) return null;
          const problem = this.barProblem();
          return problem ? { refused: refusal("bar", problem) } : { ok: true };
        }
        case "tsm.closeList":
          if (message.token === this.token) this.removeList();
          return { closed: true };
        case "tsm.doFillNew": {
          if (message.token !== this.token) return null;
          const problem = this.listProblem();
          if (problem) return { refused: refusal("list", problem) };
          this.refresh();
          const hidden = hiddenField(
            this.newFields.map((f) => [f, "newPassword"]),
            this.probe ?? void 0,
            this.own(void 0)
          );
          if (hidden) return { refused: msg("nothingFilled", hidden) };
          for (const field of this.newFields) setFieldValue(field, message.password);
          await this.closeList(false);
          return { filled: this.newFields.length };
        }
        case "tsm.showBar":
          if (!this.isTop()) return null;
          this.showBar(message.token, message.barUrl);
          return { shown: true };
        case "tsm.closeBar":
          if (message.token === this.barToken) this.removeBar();
          return { closed: true };
        case "tsm.sizeList": {
          if (message.token !== this.token || !this.listFrame) return null;
          const height = frameHeight(message.height, listMinHeight, listMaxHeight);
          this.listFrame.style.height = `${height}px`;
          this.listChangedAt = this.now();
          return { height };
        }
        case "tsm.sizeBar": {
          if (message.token !== this.barToken || !this.barFrame) return null;
          const height = frameHeight(message.height, barMinHeight, barMaxHeight);
          this.barFrame.style.height = `${height}px`;
          this.barChangedAt = this.now();
          return { height };
        }
        case "tsm.passkeyDone": {
          const pending = this.passkeyRequest;
          if (!pending || pending.token !== message.token) return null;
          this.passkeyRequest = void 0;
          if (this.token === message.token) this.removeList();
          this.answerPage(pending.id, message.answer);
          return { answered: true };
        }
        default:
          return null;
      }
    }
    /** Asks the background for a list at this frame's login field ([at],
     *  else the focused one) and shows it; at a new-password field
     *  ([newPassword]) the list suggests a password. Answers whether one is
     *  shown. */
    async openList(at, newPassword = false) {
      this.refresh();
      if (newPassword ? this.newFields.length === 0 : !hasLogin(this.fields)) return false;
      const answer = await this.api.runtime.sendMessage({
        op: "tsm.openList",
        otpField: Boolean(this.fields.otp),
        newPassword
      });
      if (!answer?.token || !answer.listUrl) return false;
      this.removeList();
      this.token = answer.token;
      this.anchorField = at;
      this.showList(answer.listUrl);
      return true;
    }
    /** The bar "Save in Tom Secrets Manager?" at the top right of the page. */
    showBar(token, barUrl) {
      this.removeBar();
      const host = this.doc.createElement("tom-secrets-bar");
      const root = host.attachShadow({ mode: "closed" });
      const frame = this.doc.createElement("iframe");
      frame.src = barUrl;
      frame.title = "Tom Secrets Manager";
      frame.style.cssText = `width:${barWidth}px;height:${barFirstHeight}px;border:0;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.25);background:#fff;`;
      root.appendChild(frame);
      host.style.cssText = "all:initial;position:fixed;z-index:2147483647;top:12px;right:12px;";
      (this.doc.body ?? this.doc.documentElement).appendChild(host);
      this.barToken = token;
      this.barHost = host;
      this.barFrame = frame;
      this.barChangedAt = this.now();
    }
    now() {
      return this.probe?.now() ?? Date.now();
    }
    /** The extension's elements in the page other than [except]. */
    own(except) {
      return new Set(
        [this.host, this.barHost, ...this.icons?.hosts ?? []].filter(
          (h) => !!h && h !== except
        )
      );
    }
    /** The viewport width a fixed element's `right` is measured from. */
    clientWidth() {
      return this.doc.documentElement.clientWidth || (this.probe?.viewport().width ?? 0);
    }
    /** Why a click in the list must not be acted on, or undefined. */
    listProblem() {
      const probe = this.probe;
      if (!probe) return void 0;
      const host = this.host;
      const frame = this.listFrame;
      const at = this.listAt;
      if (!host || !frame || !at) return msg("problemGone");
      const view = this.doc.defaultView;
      const height = Number.parseFloat(frame.style.height);
      const expected = at.fixed ? { left: this.clientWidth() - 12 - listWidth, top: 12, width: listWidth, height } : {
        left: at.left - (view?.scrollX ?? 0),
        top: at.top - (view?.scrollY ?? 0),
        width: listWidth,
        height
      };
      return clickProblem(
        frame,
        host,
        probe,
        this.doc,
        expected,
        Math.max(this.listChangedAt, this.uiMovedAt),
        this.own(host)
      );
    }
    /** Why a click in the bar must not be acted on, or undefined. */
    barProblem() {
      const probe = this.probe;
      if (!probe) return void 0;
      const host = this.barHost;
      const frame = this.barFrame;
      if (!host || !frame) return msg("problemGone");
      const height = Number.parseFloat(frame.style.height);
      return clickProblem(
        frame,
        host,
        probe,
        this.doc,
        { left: this.clientWidth() - 12 - barWidth, top: 12, width: barWidth, height },
        Math.max(this.barChangedAt, this.uiMovedAt),
        this.own(host)
      );
    }
    removeBar() {
      this.barHost?.remove();
      this.barHost = void 0;
      this.barFrame = void 0;
      this.barToken = void 0;
    }
    /** The list at the anchor field, or at the top right of the page
     *  ([fixed]: a passkey sign-in, which has no field). */
    showList(listUrl, fixed = false) {
      const anchor = this.anchor();
      const host = this.doc.createElement("tom-secrets-list");
      const root = host.attachShadow({ mode: "closed" });
      const frame = this.doc.createElement("iframe");
      frame.src = listUrl;
      frame.title = "Tom Secrets Manager";
      frame.setAttribute("allow", "clipboard-write");
      frame.style.cssText = `width:${listWidth}px;height:${listFirstHeight}px;border:0;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.25);background:#fff;`;
      root.appendChild(frame);
      const rect = anchor?.getBoundingClientRect();
      const view = this.doc.defaultView;
      const top = (rect ? rect.bottom : 16) + (view?.scrollY ?? 0) + 4;
      const left = Math.max(4, (rect ? rect.left : 16) + (view?.scrollX ?? 0));
      host.style.cssText = fixed ? "all:initial;position:fixed;z-index:2147483647;top:12px;right:12px;" : `all:initial;position:absolute;z-index:2147483647;top:${top}px;left:${left}px;`;
      (this.doc.body ?? this.doc.documentElement).appendChild(host);
      this.host = host;
      this.listFrame = frame;
      this.listAt = { fixed, left, top };
      this.listChangedAt = this.now();
    }
    removeList() {
      this.host?.remove();
      this.host = void 0;
      this.listFrame = void 0;
      this.listAt = void 0;
      this.token = void 0;
      this.anchorField = void 0;
    }
    async closeList(tell) {
      const token = this.token;
      this.removeList();
      if (tell && token) {
        await this.api.runtime.sendMessage({ op: "tsm.close", token }).catch(() => void 0);
      }
    }
  };

  // src/content-main.ts
  new ContentScript(document, extensionApi()).install();
})();
