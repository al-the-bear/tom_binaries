"use strict";
(() => {
  // src/api.ts
  function extensionApi() {
    if (typeof browser !== "undefined" && browser) return browser;
    if (typeof chrome !== "undefined" && chrome) return chrome;
    throw new Error("no extension API here");
  }
  var hostName = "net.tom.secrets";

  // src/host.ts
  var HostFailure = class extends Error {
    constructor(error) {
      super(error.message);
      this.error = error;
    }
  };
  var unreachableKind = "unreachable";
  var HostSession = class {
    constructor(port) {
      this.port = port;
      port.onMessage.addListener((message) => this.onMessage(message));
      port.onDisconnect.addListener(() => this.onDisconnect());
    }
    pending = /* @__PURE__ */ new Map();
    nextId = 1;
    closed = false;
    onMessage(message) {
      if (typeof message !== "object" || message === null) return;
      const m = message;
      if (typeof m.id !== "number") {
        const error = m.error;
        if (error) this.failAll(new HostFailure(error));
        return;
      }
      const waiting = this.pending.get(m.id);
      if (!waiting) return;
      this.pending.delete(m.id);
      if (m.error) {
        waiting.reject(new HostFailure(m.error));
      } else {
        waiting.resolve(m);
      }
    }
    onDisconnect() {
      this.closed = true;
      this.failAll(
        new HostFailure({
          kind: unreachableKind,
          message: "the browser host is not installed for this browser: turn it on in Tom Secrets Manager \u203A Settings \u203A Integrations \u203A Browsers"
        })
      );
    }
    failAll(error) {
      for (const w of this.pending.values()) w.reject(error);
      this.pending.clear();
    }
    /** Sends [op] with [args]; answers the host's answer. */
    request(op, args = {}) {
      if (this.closed) {
        return Promise.reject(
          new HostFailure({ kind: unreachableKind, message: "the host has ended" })
        );
      }
      const id = this.nextId++;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        try {
          this.port.postMessage({ id, op, ...args });
        } catch (e) {
          this.pending.delete(id);
          reject(e);
        }
      });
    }
    /** Closes the port. */
    close() {
      if (this.closed) return;
      this.closed = true;
      this.port.disconnect();
    }
  };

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

  // src/webauthn.ts
  function toBase64Url(bytes) {
    const view = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let text = "";
    for (const b of view) text += String.fromCharCode(b);
    return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function clientDataJson(type, challenge, origin, crossOrigin) {
    return JSON.stringify({ type, challenge, origin, crossOrigin });
  }
  async function sha256(text) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  }
  function rpIdOf(options, frameUrl) {
    if (options.rpId) return options.rpId;
    try {
      return new URL(frameUrl).hostname;
    } catch {
      return "";
    }
  }

  // src/background.ts
  var fallback = { fallback: true };
  function originOf(url) {
    try {
      const u = new URL(url);
      const local = u.protocol === "http:" ? u.hostname === "localhost" : false;
      if (u.protocol === "https:" || local) return u.origin;
    } catch {
    }
    return null;
  }
  var listLifetimeMs = 10 * 60 * 1e3;
  var proposalLifetimeMs = 2 * 60 * 1e3;
  var neverSitesKey = "neverSites";
  function hostOf(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  }
  var Background = class {
    constructor(api2, connect = () => api2.runtime.connectNative(hostName), now = () => Date.now(), newToken = () => crypto.randomUUID()) {
      this.api = api2;
      this.connect = connect;
      this.now = now;
      this.newToken = newToken;
    }
    lists = /* @__PURE__ */ new Map();
    proposals = /* @__PURE__ */ new Map();
    /** Wires the browser's events (the extension's start). */
    install() {
      this.api.runtime.onMessage.addListener((message, sender, sendResponse) => {
        this.handle(message, sender).then(
          sendResponse,
          (e) => sendResponse({ error: { kind: "internal", message: e.message } })
        );
        return true;
      });
      this.api.commands?.onCommand.addListener((command, tab) => {
        if (command === "open-list" && tab?.id !== void 0) {
          void this.toContent(tab.id, { op: "tsm.openListHere" });
        }
      });
      this.api.tabs.onRemoved?.addListener((tabId) => this.proposals.delete(tabId));
      const menus = this.api.contextMenus;
      if (menus) {
        void Promise.resolve(menus.removeAll()).then(
          () => menus.create({
            id: "tsm-fill",
            title: msg("contextMenuFill"),
            contexts: ["editable"]
          })
        );
        menus.onClicked.addListener((info, tab) => {
          if (info.menuItemId === "tsm-fill" && tab?.id !== void 0) {
            void this.toContent(tab.id, { op: "tsm.openListHere" }, info.frameId);
          }
        });
      }
    }
    toContent(tabId, message, frameId) {
      return this.api.tabs.sendMessage(tabId, message, frameId === void 0 ? void 0 : { frameId }).catch(() => void 0);
    }
    /** Whether [sender] is one of the extension's own pages ([page]). */
    isOwnPage(sender, page) {
      return sender.id === this.api.runtime.id && typeof sender.url === "string" && sender.url.startsWith(this.api.runtime.getURL(page));
    }
    context(token) {
      const c = this.lists.get(token);
      if (!c) return void 0;
      if (c.expires < this.now()) {
        this.lists.delete(token);
        return void 0;
      }
      return c;
    }
    /** Answers [message] from [sender]. */
    async handle(message, sender) {
      switch (message.op) {
        case "tsm.passkeyGet":
          return this.passkeyGet(sender, message.options);
        case "tsm.passkeyCreate":
          return this.passkeyCreate(sender, message.options);
        case "tsm.openList":
          return this.openList(sender, message.otpField === true, message.newPassword === true);
        case "tsm.fillNew":
          if (!this.isOwnPage(sender, "list.html")) return refused();
          return this.fillNew(message.token, message.password);
        case "tsm.captured":
          return this.captured(sender, message);
        case "tsm.barPending":
          return this.barPending(sender);
        case "tsm.bar":
          if (!this.isOwnPage(sender, "bar.html")) return refused();
          return this.bar(message.token);
        case "tsm.barAnswer":
          if (!this.isOwnPage(sender, "bar.html")) return refused();
          return this.barAnswer(message.token, message.answer);
        case "tsm.never":
          if (!this.isOwnPage(sender, "popup.html")) return refused();
          return this.setNeverForActiveTab(message.never);
        case "tsm.list":
          if (!this.isOwnPage(sender, "list.html")) return refused();
          return this.list(message.token, message.frameSite === true, message.unlock === true);
        case "tsm.fill":
          if (!this.isOwnPage(sender, "list.html") && !this.isOwnPage(sender, "popup.html")) {
            return refused();
          }
          return this.fill(message.token, message.entryId);
        case "tsm.totp":
          if (!this.isOwnPage(sender, "list.html")) return refused();
          return this.totp(message.token, message.entryId);
        case "tsm.close": {
          const c = this.lists.get(message.token);
          const ownFrame = c !== void 0 && sender.tab?.id === c.tabId && (sender.frameId ?? 0) === c.frameId;
          if (!this.isOwnPage(sender, "list.html") && !ownFrame) return refused();
          return this.close(message.token);
        }
        case "tsm.size":
          return this.size(sender, message.token, message.height);
        case "tsm.popup":
          if (!this.isOwnPage(sender, "popup.html")) return refused();
          return this.popup(message.unlock === true);
        case "tsm.openApp":
          if (!this.isOwnPage(sender, "list.html") && !this.isOwnPage(sender, "popup.html")) {
            return refused();
          }
          return this.withHost((h) => h.request("openApp", { entryId: message.entryId }));
        default:
          return refused();
      }
    }
    async withHost(work) {
      let session;
      try {
        session = new HostSession(this.connect());
      } catch (e) {
        return { error: { kind: unreachableKind, message: e.message } };
      }
      try {
        return await work(session);
      } catch (e) {
        if (e instanceof HostFailure) return { error: e.error };
        return { error: { kind: "internal", message: e.message } };
      } finally {
        session.close();
      }
    }
    /** A content script's list request: its frame, from the sender. */
    openList(sender, otpField, newPassword = false) {
      const tabId = sender.tab?.id;
      const frameUrl = sender.url;
      const pageUrl = sender.tab?.url ?? sender.url;
      if (tabId === void 0 || !frameUrl || !pageUrl || !/^https?:/.test(frameUrl)) {
        return refused();
      }
      const token = this.newToken();
      this.lists.set(token, {
        tabId,
        frameId: sender.frameId ?? 0,
        pageUrl,
        frameUrl,
        otpField,
        frameSite: false,
        newPassword,
        expires: this.now() + listLifetimeMs
      });
      return { token, listUrl: this.api.runtime.getURL(`list.html#${token}`) };
    }
    /** The address pair a match or fill of [c] names. */
    target(c) {
      if (c.frameSite) return { url: c.frameUrl };
      return c.frameUrl === c.pageUrl ? { url: c.pageUrl } : { url: c.pageUrl, frameUrl: c.frameUrl };
    }
    async list(token, frameSite, unlock) {
      const c = this.context(token);
      if (!c) return refused();
      if (c.passkey) {
        return {
          state: "running",
          candidates: c.passkey.candidates,
          site: c.passkey.rpId,
          passkey: true
        };
      }
      if (c.newPassword) {
        return {
          state: "running",
          candidates: [],
          site: hostOf(c.frameUrl),
          newPassword: true
        };
      }
      if (frameSite) c.frameSite = true;
      const answer = await this.withHost(async (h) => {
        let state = (await h.request("status")).state;
        if (state === "locked" && unlock) {
          await h.request("match", { ...this.target(c), wait: true });
          state = (await h.request("status")).state;
        }
        if (state !== "running") {
          return { state, candidates: [] };
        }
        const matched = await h.request("match", this.target(c));
        return { state, candidates: matched.candidates ?? [] };
      });
      const site = hostOf(c.pageUrl);
      const frameHost = hostOf(c.frameUrl);
      if ("error" in answer && answer.error) {
        return {
          state: answer.error.kind === unreachableKind ? "unreachable" : "running",
          candidates: [],
          site,
          error: answer.error
        };
      }
      const a = answer;
      const crossSite = !c.frameSite && frameHost !== site && (a.candidates?.length ?? 0) === 0 ? frameHost : void 0;
      return {
        state: a.state ?? "running",
        candidates: a.candidates ?? [],
        site: c.frameSite ? frameHost : site,
        crossSite
      };
    }
    async fill(token, entryId) {
      const c = this.context(token);
      if (!c) return refused();
      if (c.passkey) return this.passkeySign(token, c, c.passkey, entryId);
      const answer = await this.withHost(
        (h) => h.request("fill", { entryId, ...this.target(c), totp: c.otpField })
      );
      if ("error" in answer && answer.error) return answer;
      const a = answer;
      const values = {
        userName: String(a.userName ?? ""),
        password: String(a.password ?? ""),
        totp: typeof a.totp === "string" ? a.totp : void 0
      };
      const result = await this.toContent(
        c.tabId,
        { op: "tsm.doFill", token, values, ...c.popup ? { popup: true } : {} },
        c.frameId
      );
      if (result?.refused) return { refused: result.refused };
      this.lists.delete(token);
      return { filled: true, frame: result ?? null };
    }
    async totp(token, entryId) {
      const c = this.context(token);
      if (!c) return refused();
      if (!c.popup) {
        const check = await this.toContent(
          c.tabId,
          { op: "tsm.checkList", token },
          c.frameId
        );
        if (!check?.ok) return { refused: check?.refused ?? msg("refusedListGone") };
      }
      const answer = await this.withHost(
        (h) => h.request("fill", { entryId, ...this.target(c), totp: true })
      );
      if ("error" in answer && answer.error) return answer;
      const totp = answer.totp;
      return { totp: typeof totp === "string" ? totp : null };
    }
    /** Fills [password] into the new-password fields of the list's frame. */
    async fillNew(token, password) {
      const c = this.context(token);
      if (!c || !c.newPassword || !password) return refused();
      const result = await this.toContent(
        c.tabId,
        { op: "tsm.doFillNew", token, password },
        c.frameId
      );
      if (result?.refused) return { refused: result.refused };
      this.lists.delete(token);
      return { filled: true, frame: result ?? null };
    }
    // ── Proposing a login ────────────────────────────────────────────────
    async neverSites() {
      const stored = await this.api.storage?.local.get(neverSitesKey);
      const sites = stored?.[neverSitesKey];
      return Array.isArray(sites) ? sites.filter((s) => typeof s === "string") : [];
    }
    async setNever(site, never) {
      const sites = new Set(await this.neverSites());
      if (never) sites.add(site);
      else sites.delete(site);
      await this.api.storage?.local.set({ [neverSitesKey]: [...sites].sort() });
    }
    async setNeverForActiveTab(never) {
      const [tab] = await this.api.tabs.query({ active: true, currentWindow: true });
      const site = hostOf(tab?.url ?? "");
      if (!site) return refused();
      await this.setNever(site, never);
      return { site, never };
    }
    proposal(token) {
      for (const p of this.proposals.values()) {
        if (p.token !== token) continue;
        if (p.expires < this.now()) {
          this.proposals.delete(p.tabId);
          return void 0;
        }
        return p;
      }
      return void 0;
    }
    /** A submitted form: the frame's address from the browser; the host tells
     *  whether the vaults hold the login; a new login or a changed password
     *  gets the bar. */
    async captured(sender, m) {
      const tabId = sender.tab?.id;
      const url = sender.url;
      if (tabId === void 0 || !url || !/^https?:/.test(url) || !m.password) return refused();
      const site = hostOf(url);
      if ((await this.neverSites()).includes(site)) return { ignored: "never" };
      const checked = await this.withHost(
        (h) => h.request("check", { url, userName: m.userName, password: m.password })
      );
      let state = "unknown";
      let userName = m.userName;
      if (!("error" in checked && checked.error)) {
        const a = checked;
        if (a.state === "known") return { ignored: "known" };
        if (a.state === "new" || a.state === "changed") state = a.state;
        if (!userName && typeof a.userName === "string") userName = a.userName;
      }
      const token = this.newToken();
      this.proposals.set(tabId, {
        token,
        tabId,
        url,
        title: m.title,
        userName,
        password: m.password,
        state,
        expires: this.now() + proposalLifetimeMs
      });
      await this.toContent(
        tabId,
        { op: "tsm.showBar", token, barUrl: this.barUrl(token) },
        0
      );
      return { bar: true };
    }
    barUrl(token) {
      return this.api.runtime.getURL(`bar.html#${token}`);
    }
    /** The tab's top frame after a navigation: the bar still waiting. */
    barPending(sender) {
      const tabId = sender.tab?.id;
      if (tabId === void 0 || (sender.frameId ?? 0) !== 0) return null;
      const p = this.proposals.get(tabId);
      if (!p) return null;
      if (p.expires < this.now()) {
        this.proposals.delete(tabId);
        return null;
      }
      return { token: p.token, barUrl: this.barUrl(p.token) };
    }
    /** What the bar asks about: never the password. */
    bar(token) {
      const p = this.proposal(token);
      if (!p) return refused();
      return { site: hostOf(p.url), userName: p.userName, state: p.state };
    }
    /** The bar's answer: Save proposes the login, Never keeps the site off,
     *  Not now drops it; each forgets the password. `close` only closes the
     *  bar (after it showed the outcome). */
    async barAnswer(token, answer) {
      const p = this.proposal(token);
      const tabId = p?.tabId ?? this.closingBars.get(token);
      if (tabId === void 0) return refused();
      if (answer === "close" || !p) {
        this.closingBars.delete(token);
        await this.toContent(tabId, { op: "tsm.closeBar", token }, 0);
        return { closed: true };
      }
      if (answer === "save") {
        const check = await this.toContent(tabId, { op: "tsm.checkBar", token }, 0);
        if (!check?.ok) {
          return { error: { kind: "covered", message: check?.refused ?? msg("refusedBarGone") } };
        }
      }
      this.proposals.delete(tabId);
      if (answer === "never") await this.setNever(hostOf(p.url), true);
      if (answer !== "save") {
        await this.toContent(tabId, { op: "tsm.closeBar", token }, 0);
        return { closed: true };
      }
      this.closingBars.set(token, tabId);
      const sent = await this.withHost(
        (h) => h.request("propose", {
          url: p.url,
          title: p.title,
          userName: p.userName ?? "",
          password: p.password
        })
      );
      if ("error" in sent && sent.error) return { error: sent.error };
      return { proposed: true };
    }
    closingBars = /* @__PURE__ */ new Map();
    /** The list or the bar says how tall its content is: the content script
     *  that made its frame is told (it keeps the height within its limits).
     *  Only the extension's own page of that token is heard. */
    async size(sender, token, height) {
      if (typeof height !== "number" || !Number.isFinite(height) || height <= 0) return refused();
      if (this.isOwnPage(sender, "list.html")) {
        const c = this.context(token);
        if (!c) return refused();
        await this.toContent(c.tabId, { op: "tsm.sizeList", token, height }, c.frameId);
        return { sized: true };
      }
      if (this.isOwnPage(sender, "bar.html")) {
        const tabId = this.proposal(token)?.tabId ?? this.closingBars.get(token);
        if (tabId === void 0) return refused();
        await this.toContent(tabId, { op: "tsm.sizeBar", token, height }, 0);
        return { sized: true };
      }
      return refused();
    }
    async close(token) {
      const c = this.lists.get(token);
      this.lists.delete(token);
      if (c?.passkey) {
        await this.toContent(c.tabId, { op: "tsm.passkeyDone", token, answer: fallback }, c.frameId);
      } else if (c) {
        await this.toContent(c.tabId, { op: "tsm.closeList", token }, c.frameId);
      }
      return { closed: true };
    }
    // ── Passkeys (DP-120) ────────────────────────────────────────────────
    /** The frame of [sender] for a passkey request: its address, its origin
     *  and whether that is another origin than the page's; null when it may
     *  not ask. */
    passkeyFrame(sender) {
      const tabId = sender.tab?.id;
      const frameUrl = sender.url;
      const pageUrl = sender.tab?.url ?? sender.url;
      if (tabId === void 0 || !frameUrl || !pageUrl) return null;
      const origin = originOf(frameUrl);
      if (!origin) return null;
      return {
        tabId,
        frameId: sender.frameId ?? 0,
        frameUrl,
        pageUrl,
        origin,
        crossOrigin: originOf(pageUrl) !== origin
      };
    }
    /** A page's sign-in: its passkeys from the service, then the list; the
     *  browser's own when there are none or the service is not running
     *  unlocked. */
    async passkeyGet(sender, options) {
      const frame = this.passkeyFrame(sender);
      if (!frame || typeof options?.challenge !== "string") return fallback;
      const rpId = rpIdOf(options, frame.frameUrl);
      const answer = await this.withHost(async (h) => {
        const state = (await h.request("status")).state;
        if (state !== "running") return null;
        const found = await h.request("passkeys", {
          url: frame.frameUrl,
          rpId,
          allowCredentials: options.allowCredentials
        });
        return found.candidates ?? [];
      });
      if (answer === null || "error" in answer || answer.length === 0) return fallback;
      const token = this.newToken();
      this.lists.set(token, {
        tabId: frame.tabId,
        frameId: frame.frameId,
        pageUrl: frame.pageUrl,
        frameUrl: frame.frameUrl,
        otpField: false,
        frameSite: false,
        passkey: {
          rpId,
          challenge: options.challenge,
          origin: frame.origin,
          crossOrigin: frame.crossOrigin,
          candidates: answer.map((c) => ({
            entryId: c.entryId,
            title: c.title,
            userName: c.userName,
            matchedUrl: rpId,
            hasTotp: false
          }))
        },
        expires: this.now() + listLifetimeMs
      });
      return { token, listUrl: this.api.runtime.getURL(`list.html#${token}`) };
    }
    /** The passkey picked in the list: the client data made here, signed by
     *  the service, the credential sent to the one frame that asked. */
    async passkeySign(token, c, p, entryId) {
      if (!p.candidates.some((k) => k.entryId === entryId)) return refused();
      const clientData = clientDataJson("webauthn.get", p.challenge, p.origin, p.crossOrigin);
      const signed = await this.withHost(
        async (h) => h.request("passkeyGet", {
          url: c.frameUrl,
          rpId: p.rpId,
          entryId,
          clientDataHash: toBase64Url(await sha256(clientData))
        })
      );
      this.lists.delete(token);
      const failed = "error" in signed ? signed.error !== void 0 : false;
      const s = signed;
      const answer = failed ? fallback : {
        credential: {
          credentialId: String(s.credentialId),
          clientDataJSON: toBase64Url(new TextEncoder().encode(clientData)),
          authenticatorData: String(s.authenticatorData),
          signature: String(s.signature),
          userHandle: typeof s.userHandle === "string" ? s.userHandle : void 0
        }
      };
      await this.toContent(c.tabId, { op: "tsm.passkeyDone", token, answer }, c.frameId);
      return { signed: answer.credential !== void 0 };
    }
    /** A page's new passkey: the service asks the app and keeps it; a
     *  credential the vaults hold already is the page's InvalidStateError;
     *  anything else the browser's own. */
    async passkeyCreate(sender, options) {
      const frame = this.passkeyFrame(sender);
      if (!frame || typeof options?.challenge !== "string" || typeof options.userId !== "string") {
        return fallback;
      }
      const rpId = rpIdOf(options, frame.frameUrl);
      const made = await this.withHost(async (h) => {
        const state = (await h.request("status")).state;
        if (state !== "running") return null;
        return h.request("passkeyCreate", {
          url: frame.frameUrl,
          rpId,
          userId: options.userId,
          userName: options.userName ?? "",
          displayName: options.displayName,
          algorithms: options.algorithms,
          excludeCredentials: options.excludeCredentials
        });
      });
      if (made === null) return fallback;
      if ("error" in made) {
        const e = made.error;
        if (e) {
          return e.reason === "excluded" ? { error: { name: "InvalidStateError", message: "this account has a passkey already" } } : fallback;
        }
      }
      const clientData = clientDataJson(
        "webauthn.create",
        options.challenge,
        frame.origin,
        frame.crossOrigin
      );
      const a = made;
      return {
        credential: {
          credentialId: String(a.credentialId),
          clientDataJSON: toBase64Url(new TextEncoder().encode(clientData)),
          authenticatorData: String(a.authenticatorData),
          attestationObject: String(a.attestationObject),
          publicKey: String(a.publicKey),
          publicKeyAlgorithm: Number(a.publicKeyAlgorithm)
        }
      };
    }
    /** The popup: the active tab's state and logins (its top frame). */
    async popup(unlock) {
      const [tab] = await this.api.tabs.query({ active: true, currentWindow: true });
      const url = tab?.url;
      if (tab?.id === void 0 || !url || !/^https?:/.test(url)) {
        return { state: "running", candidates: [], site: "", page: false };
      }
      const token = this.newToken();
      this.lists.set(token, {
        tabId: tab.id,
        frameId: 0,
        pageUrl: url,
        frameUrl: url,
        otpField: true,
        frameSite: false,
        popup: true,
        expires: this.now() + listLifetimeMs
      });
      const answer = await this.withHost(async (h) => {
        let state = (await h.request("status")).state;
        if (state === "locked" && unlock) {
          await h.request("match", { url, wait: true });
          state = (await h.request("status")).state;
        }
        if (state !== "running") return { state, candidates: [] };
        const matched = await h.request("match", { url });
        return { state, candidates: matched.candidates ?? [] };
      });
      const never = (await this.neverSites()).includes(hostOf(url));
      if ("error" in answer && answer.error) {
        return {
          state: answer.error.kind === unreachableKind ? "unreachable" : "running",
          candidates: [],
          site: hostOf(url),
          error: answer.error,
          token,
          never
        };
      }
      return { ...answer, site: hostOf(url), token, page: true, never };
    }
  };
  function refused() {
    return { error: { kind: "denied", message: msg("errorNotForSender") } };
  }

  // src/safari.ts
  var safariUnreachableMessage = "the Tom Secrets Manager app could not be reached: open it once, and turn the extension on in Safari \u203A Settings \u203A Extensions";
  function newSession() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function safariPort(send, session = newSession()) {
    const messageListeners = [];
    const disconnectListeners = [];
    let open = true;
    const emit = (message) => {
      for (const l of messageListeners) l(message);
    };
    const end = () => {
      if (!open) return;
      open = false;
      for (const l of disconnectListeners) l();
    };
    return {
      postMessage(message) {
        if (!open) throw new Error("the port is closed");
        send({ session, request: message }).then(
          (reply) => {
            const answer = typeof reply === "object" && reply !== null ? reply.answer : void 0;
            if (answer === void 0) {
              emit({
                error: { kind: "unreachable", message: safariUnreachableMessage, reason: "safari_app" }
              });
              end();
              return;
            }
            emit(answer);
          },
          () => {
            emit({
              error: { kind: "unreachable", message: safariUnreachableMessage, reason: "safari_app" }
            });
            end();
          }
        );
      },
      disconnect() {
        if (!open) return;
        open = false;
        send({ session, close: true }).catch(() => void 0);
      },
      onMessage: {
        addListener(listener) {
          messageListeners.push(listener);
        }
      },
      onDisconnect: {
        addListener(listener) {
          disconnectListeners.push(listener);
        }
      }
    };
  }

  // src/background-safari.ts
  var api = extensionApi();
  new Background(
    api,
    () => safariPort(
      (message) => api.runtime.sendNativeMessage ? api.runtime.sendNativeMessage(hostName, message) : Promise.reject(new Error("no native messaging here"))
    )
  ).install();
})();
