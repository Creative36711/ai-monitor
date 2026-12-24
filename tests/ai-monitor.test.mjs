import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const scriptPath = path.join(repoRoot, "ai-monitor.user.js");
const scriptSource = fs.readFileSync(scriptPath, "utf8");

// Загружаем скрипт в изолированном sandbox без window/document, чтобы протестировать экспорт
const mod = { exports: {} };
const sandbox = {
  module: mod,
  exports: mod.exports,
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Date,
  Math,
  JSON,
  RegExp,
  Array,
  Object,
  Set,
  Boolean,
  Number,
  String,
  Error,
  Promise,
};
vm.runInNewContext(scriptSource, sandbox, { filename: scriptPath });
const AIM = mod.exports;

// ─── Мини-DOM для точных проверок селекторов и атрибутов Arena ──────────────
class FakeEl {
  constructor(tag, attrs = {}, text = "", children = []) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.id = attrs.id || "";
    this.textContent = text;
    this.innerText = text;
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.disabled = Boolean(attrs.disabled);
    this._rect = attrs.rect || (attrs.hiddenRect ? { width: 0, height: 0 } : { width: 120, height: 32 });
    this._style = {
      display: attrs.display || "block",
      visibility: attrs.visibility || "visible",
      opacity: attrs.opacity !== undefined ? String(attrs.opacity) : "1",
      pointerEvents: attrs.pointerEvents || "auto",
    };
    for (const ch of children) this.appendChild(ch);
  }

  get className() {
    return this.attrs.class || "";
  }

  set className(v) {
    this.attrs.class = v;
  }

  appendChild(ch) {
    ch.parentElement = this;
    ch.isConnected = true;
    this.children.push(ch);
    return ch;
  }

  removeChild(ch) {
    const i = this.children.indexOf(ch);
    if (i >= 0) this.children.splice(i, 1);
    ch.parentElement = null;
    ch.isConnected = false;
  }

  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
    this.isConnected = false;
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? String(this.attrs[name]) : null;
  }

  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name);
  }

  getBoundingClientRect() {
    return this._rect;
  }

  closest(sel) {
    for (const part of sel.split(",").map((s) => s.trim()).filter(Boolean)) {
      let cur = this;
      while (cur) {
        if (matchesSingle(cur, part)) return cur;
        cur = cur.parentElement;
      }
    }
    return null;
  }

  querySelectorAll(sel) {
    const parts = sel.split(",").map((s) => s.trim()).filter(Boolean);
    const out = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (parts.some((p) => matchesSelectorChain(ch, p))) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }

  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }

  cloneNode(deep) {
    return new FakeEl(this.tagName, { ...this.attrs }, this.textContent, deep ? this.children.map((c) => c.cloneNode(true)) : []);
  }

  compareDocumentPosition(other) {
    const order = [];
    const walk = (n) => {
      order.push(n);
      for (const c of n.children) walk(c);
    };
    let root = this;
    while (root.parentElement) root = root.parentElement;
    walk(root);
    const a = order.indexOf(this);
    const b = order.indexOf(other);
    if (a === -1 || b === -1) return 0;
    return a < b ? 4 : 2;
  }
}

function matchesSingle(el, sel) {
  if (!el || !sel) return false;
  if (sel.includes(" ")) return matchesSelectorChain(el, sel);
  let rest = sel;
  let tagOk = true;
  const tagMatch = rest.match(/^([a-zA-Z0-9_-]+)/);
  if (tagMatch && !rest.startsWith("[") && !rest.startsWith(".") && !rest.startsWith("#")) {
    tagOk = el.tagName === tagMatch[1].toUpperCase();
    rest = rest.slice(tagMatch[1].length);
  }
  if (!tagOk) return false;

  const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch && el.id !== idMatch[1]) return false;

  const classes = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  const elClasses = el.className.split(/\s+/).filter(Boolean);
  for (const c of classes) {
    if (!elClasses.includes(c)) return false;
  }

  const attrs = [...rest.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  for (const raw of attrs) {
    const mEq = raw.match(/^([a-zA-Z0-9_-]+)(\^?=|=\*?=)"?([^"]*)"?$/);
    if (mEq) {
      const [, name, op, val] = mEq;
      const actual = el.getAttribute(name);
      if (actual === null) return false;
      if (op === "=" && actual !== val) return false;
      if (op === "^=" && !actual.startsWith(val)) return false;
      if (op === "*=" && !actual.includes(val)) return false;
    } else {
      if (!el.hasAttribute(raw)) return false;
    }
  }
  return true;
}

function matchesSelectorChain(el, sel) {
  const tokens = sel.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) return matchesSingle(el, tokens[0]);
  if (!matchesSingle(el, tokens[tokens.length - 1])) return false;
  let cur = el.parentElement;
  let idx = tokens.length - 2;
  while (cur && idx >= 0) {
    if (matchesSingle(cur, tokens[idx])) idx -= 1;
    cur = cur.parentElement;
  }
  return idx < 0;
}

function makeArenaEnv({ pathname = "/agent/abc-123" } = {}) {
  const root = new FakeEl("div");
  const main = new FakeEl("main");
  const widget = new FakeEl("div", { id: "ai-monitor-widget" });
  root.appendChild(main);
  root.appendChild(widget);

  const doc = {
    readyState: "complete",
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel),
  };
  const win = {
    location: { pathname, href: `https://arena.ai${pathname}` },
    getComputedStyle: (el) => el._style,
  };
  return { root, main, widget, doc, win };
}

function makeUserMsg(id, text) {
  return new FakeEl(
    "div",
    { id: `chat-message-${id}`, "data-agent-transcript-message": "true" },
    "",
    [new FakeEl("div", { "data-user-message-layout": "true" }, text)],
  );
}

function makeAsstMsg(id, text, extraChildren = []) {
  return new FakeEl(
    "div",
    { id: `chat-message-${id}`, "data-agent-transcript-message": "true" },
    "",
    [new FakeEl("div", { class: "prose" }, text), ...extraChildren],
  );
}

// ─── 1. Метаданные, область действия и отсутствие авто-отправки ───────────────
test("userscript metadata targets ONLY arena.ai and has GitHub raw update URLs", () => {
  const headerMatch = scriptSource.match(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==/);
  assert.ok(headerMatch, "UserScript metadata block must exist");
  const header = headerMatch[0];

  assert.match(header, /@updateURL\s+https:\/\/raw\.githubusercontent\.com\/Creative36711\/ai-monitor\/main\/ai-monitor\.user\.js/);
  assert.match(header, /@downloadURL\s+https:\/\/raw\.githubusercontent\.com\/Creative36711\/ai-monitor\/main\/ai-monitor\.user\.js/);
  assert.match(header, /@connect\s+ntfy\.sh/);
  assert.match(header, /@grant\s+GM_xmlhttpRequest/);
  assert.match(header, /@match\s+https:\/\/arena\.ai\/\*/);
  assert.match(header, /@match\s+https:\/\/www\.arena\.ai\/\*/);
  assert.doesNotMatch(header, /@match\s+https:\/\/\*\//, "must not match arbitrary domains");
  assert.doesNotMatch(header, /lmarena\.ai/, "must only work on arena.ai");
});

test("isArenaHost allows only arena.ai and its subdomains", () => {
  assert.equal(AIM.isArenaHost("arena.ai"), true);
  assert.equal(AIM.isArenaHost("www.arena.ai"), true);
  assert.equal(AIM.isArenaHost("ARENA.AI"), true);
  assert.equal(AIM.isArenaHost("sub.arena.ai"), true);
  assert.equal(AIM.isArenaHost("example.com"), false);
  assert.equal(AIM.isArenaHost("fake-arena.ai"), false);
  assert.equal(AIM.isArenaHost("arena.ai.evil.com"), false);
  assert.equal(AIM.isArenaHost("lmarena.ai"), false);
});

test("script contains no automatic message sending or composer automation", () => {
  assert.doesNotMatch(scriptSource, /dispatchEvent\(new KeyboardEvent/);
  assert.doesNotMatch(scriptSource, /execCommand\(["']insertText/);
  assert.doesNotMatch(scriptSource, /ensureComposer|writePrompt|deliverPrompt|autoSend/);
});

test("embedded timer-alarm audio is a valid non-empty MP3 data URI", () => {
  assert.ok(AIM.EMBEDDED_SOUND_DATA_URI.startsWith("data:audio/mpeg;base64,"));
  const b64 = AIM.EMBEDDED_SOUND_DATA_URI.slice("data:audio/mpeg;base64,".length);
  const buf = Buffer.from(b64, "base64");
  assert.ok(buf.length > 8000, `expected >8KB MP3, got ${buf.length}`);
  assert.equal(buf.subarray(0, 4).toString("ascii"), "ID3\x04");
});

// ─── Звук: зацикленный сигнал «таймера» ───────────────────────────────────────
test("sound player loops the timer alarm until explicitly stopped", async () => {
  const instances = [];
  class FakeAudio {
    constructor(src) {
      this.src = String(src);
      this.loop = false;
      this.muted = false;
      this.volume = 1;
      this.currentTime = 0;
      this.paused = true;
      instances.push(this);
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }
  sandbox.Audio = FakeAudio;
  try {
    const player = AIM.createSoundPlayer(() => "");
    assert.deepEqual(Object.keys(player).sort(), [
      "isAlarmActive",
      "setVolume",
      "startAlarm",
      "stopAlarm",
      "unlock",
    ]);
    assert.equal(player.isAlarmActive(), false);

    const started = await player.startAlarm();
    assert.equal(started.ok, true);
    assert.equal(started.via, "audio");
    assert.equal(player.isAlarmActive(), true);
    const first = instances[0];
    assert.ok(first.src.startsWith("data:audio/mpeg;base64,"), "must loop the embedded MP3");
    assert.equal(first.loop, true, "alarm must be a looping audio element");
    assert.equal(first.paused, false);

    // Повторный старт не плодит параллельные сигналы: старый гасится
    const restarted = await player.startAlarm();
    assert.equal(restarted.ok, true);
    assert.equal(first.paused, true, "previous alarm instance must be stopped");
    const second = instances[1];
    assert.equal(second.loop, true);
    assert.equal(second.paused, false);
    assert.equal(player.isAlarmActive(), true);

    player.stopAlarm();
    assert.equal(player.isAlarmActive(), false);
    assert.equal(second.paused, true, "stopAlarm must pause the ringing audio");
    assert.equal(second.loop, false);

    // Ничего не активно — повторный stopAlarm безопасен
    player.stopAlarm();
    assert.equal(player.isAlarmActive(), false);
  } finally {
    delete sandbox.Audio;
  }
});

test("alarm reports failure cleanly when playback is blocked and no Web Audio exists", async () => {
  class BlockedAudio {
    constructor() {}
    play() {
      return Promise.reject(new Error("NotAllowedError"));
    }
    pause() {}
  }
  sandbox.Audio = BlockedAudio;
  try {
    const player = AIM.createSoundPlayer(() => "");
    const res = await player.startAlarm();
    assert.equal(res.ok, false);
    assert.equal(res.via, "none");
    assert.equal(player.isAlarmActive(), false, "failed alarm must not look active");
  } finally {
    delete sandbox.Audio;
  }
});

test("alarm volume follows the configured percentage and clamps to 0..1", async () => {
  const instances = [];
  class FakeAudio {
    constructor(src) {
      this.src = String(src);
      this.volume = 1;
      this.loop = false;
      this.paused = true;
      instances.push(this);
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }
  sandbox.Audio = FakeAudio;
  try {
    let volumeCfg = 1; // доля 0..1, как отдаёт boot() из getSoundVolume()/100
    const player = AIM.createSoundPlayer(() => "", () => volumeCfg);

    await player.startAlarm();
    assert.equal(instances[0].volume, 1, "default volume is 100%");

    // Ползунок в настройках меняет громкость уже крутящегося сигнала
    volumeCfg = 0.35;
    player.setVolume(0.35);
    assert.equal(instances[0].volume, 0.35);

    // Следующий сигнал стартует с текущей громкости из конфига
    await player.startAlarm();
    assert.equal(instances[1].volume, 0.35);

    // Значения вне диапазона зажимаются к 0..1
    player.setVolume(2);
    assert.equal(instances[1].volume, 1);
    player.setVolume(-1);
    assert.equal(instances[1].volume, 0);

    // Без getVolume() по умолчанию 100%
    const plain = AIM.createSoundPlayer(() => "");
    await plain.startAlarm();
    assert.equal(instances[2].volume, 1);
    plain.stopAlarm();
    player.stopAlarm();
  } finally {
    delete sandbox.Audio;
  }
});

test("settings expose a volume slider persisted and applied to the sound player", () => {
  // Хранилище и конфиг
  assert.match(scriptSource, /soundVolume: "aim-sound-volume"/);
  assert.match(scriptSource, /getSoundVolume/);
  assert.match(scriptSource, /setSoundVolume/);
  // Ползунок с процентами в настройках виджета
  assert.match(scriptSource, /type="range"/);
  assert.match(scriptSource, /id="volVal"/);
  assert.match(scriptSource, /\$\{volumePct\}%/);
  // Значение уходит в плеер и применяется к крутящемуся сигналу
  assert.match(scriptSource, /sound\.setVolume\(volumePct \/ 100\)/);
  assert.match(scriptSource, /function setVolume\(v\)/);
  // boot прокидывает громкость из конфига в плеер
  assert.match(scriptSource, /createSoundPlayer\(\(\) => config\.getCustomSoundUrl\(\), \(\) => config\.getSoundVolume\(\) \/ 100\)/);
});

test("alert path starts the looping alarm and the widget can turn it off", () => {
  // Завершение работы ИИ запускает зацикленный сигнал, а не одиночный звук
  assert.match(scriptSource, /config\.getSoundEnabled\(\) \? sound\.startAlarm\(\)/);
  assert.match(scriptSource, /audio\.loop = true/);
  // Виджет: кнопка-тумблер и выключение крутящегося сигнала
  assert.match(scriptSource, /id="btnSoundTest"/);
  assert.match(scriptSource, /sound\.stopAlarm\(\)/);
  assert.match(scriptSource, /isAlarmActive/);
  // Свежий запуск мониторинга гасит сигнал прошлого завершения
  assert.match(scriptSource, /if \(typeof sound\.stopAlarm === "function"\) sound\.stopAlarm\(\);/);
  // Одиночный (незацикленный) путь проигрывания больше не используется
  assert.doesNotMatch(scriptSource, /await sound\.play\(\)/);
});

// ─── 2. ntfy.sh громкий пуш ───────────────────────────────────────────────────
test("normalizeNtfyTopic and buildNtfyPayload construct loud UTF-8 ntfy.sh payload", () => {
  assert.equal(AIM.normalizeNtfyTopic("arena-creative36711"), "arena-creative36711");
  assert.equal(AIM.normalizeNtfyTopic("https://ntfy.sh/arena-creative36711"), "arena-creative36711");
  assert.equal(AIM.normalizeNtfyTopic("bad topic!"), "");

  const payload = AIM.buildNtfyPayload({
    topic: "https://ntfy.sh/arena-creative36711",
    title: "✅ Arena: ИИ закончил работу",
    message: "Агент завершил работу (01:25).",
    priority: 5,
    tags: ["rotating_light", "bell", "white_check_mark"],
    clickUrl: "https://arena.ai/agent/1234",
  });
  assert.equal(payload.topic, "arena-creative36711");
  assert.equal(payload.priority, 5);
  assert.deepEqual(payload.tags, ["rotating_light", "bell", "white_check_mark"]);
  assert.equal(payload.click, "https://arena.ai/agent/1234");
  assert.equal(payload.actions[0].url, "https://arena.ai/agent/1234");
  assert.equal(payload.title, "✅ Arena: ИИ закончил работу");

  const badClick = AIM.buildNtfyPayload({
    topic: "arena-creative36711",
    title: "Test",
    message: "Body",
    clickUrl: "https://evil.example/phish",
  });
  assert.equal(badClick.click, undefined);
  assert.equal(badClick.actions, undefined);
});

test("sendNtfyPush prefers GM_xmlhttpRequest and falls back to fetch", async () => {
  const calls = [];
  const okGm = await AIM.sendNtfyPush(
    { topic: "arena-creative36711", title: "Тест", message: "Привет", priority: 5 },
    {
      gmRequest: async (req) => {
        calls.push({ via: "gm", req });
        return { status: 200, text: '{"id":"1"}' };
      },
      fetchWithTimeout: async () => {
        throw new Error("should not call fetch");
      },
    },
  );
  assert.equal(okGm.ok, true);
  assert.equal(okGm.via, "gm");
  assert.equal(calls[0].req.url, "https://ntfy.sh/");
  assert.equal(calls[0].req.headers["Content-Type"], "application/json; charset=utf-8");
  assert.equal(JSON.parse(calls[0].req.body).topic, "arena-creative36711");

  const okFetch = await AIM.sendNtfyPush(
    { topic: "arena-creative36711", title: "Тест", message: "Фолбэк", priority: 5 },
    {
      gmRequest: async () => {
        throw new Error("GM blocked");
      },
      fetchWithTimeout: async (url, init) => {
        assert.equal(url, "https://ntfy.sh/");
        assert.equal(init.method, "POST");
        return { ok: true, status: 200 };
      },
    },
  );
  assert.equal(okFetch.ok, true);
  assert.equal(okFetch.via, "fetch");
});

// ─── 3. Детекторы DOM Arena ───────────────────────────────────────────────────
test("detectBusy distinguishes real generation from hidden/stale/code Stop buttons", () => {
  const { main, widget, doc, win } = makeArenaEnv();

  // Кнопка Stop внутри нашего виджета — игнорируется
  widget.appendChild(new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop"));
  assert.equal(AIM.detectBusy(doc, win, null), null);

  // Кнопка Stop внутри блока кода — игнорируется
  main.appendChild(
    new FakeEl("pre", {}, "", [new FakeEl("code", {}, '<button>Stop generating</button>')]),
  );
  main.appendChild(new FakeEl("button", { "aria-label": "Stop generating" }, "Stop generating")).className = "hidden-btn";
  main.children[1]._style.display = "none";
  assert.equal(AIM.detectBusy(doc, win, null), null);

  // Прошедшее время «Thought for 5s» — не занятость
  const pastStatus = new FakeEl("span", { role: "status" }, "Thought for 5s");
  main.appendChild(pastStatus);
  assert.equal(AIM.detectBusy(doc, win, null), null);
  pastStatus.remove();

  // Закрытый аккордеон — не занятость
  const closed = new FakeEl("div", { "data-state": "closed" }, "", [new FakeEl("span", { role: "status" }, "Thinking...")]);
  main.appendChild(closed);
  assert.equal(AIM.detectBusy(doc, win, null), null);
  closed.remove();

  // Настоящая активная кнопка Stop в слоте отправки
  const realStop = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  main.appendChild(realStop);
  const busy = AIM.detectBusy(doc, win, null);
  assert.ok(busy);
  assert.equal(busy.kind, "stop");
  assert.equal(busy.slot, true);

  // Если Stop устарел внутри завершённого старого сообщения — игнорируется
  realStop.remove();
  const oldAsst = makeAsstMsg("m1", "Готово", [
    new FakeEl("span", { "aria-label": "Response ended 12:00" }, ""),
    new FakeEl("button", { "aria-label": "Stop generating" }, "Stop"),
  ]);
  main.appendChild(oldAsst);
  assert.equal(AIM.detectBusy(doc, win, null), null);
});

test("completion plaque, replyEnded, tool_limit, poll, error, captcha detectors", () => {
  const { main, doc, win } = makeArenaEnv();
  main.appendChild(makeUserMsg("u1", "Сделай PR"));
  const asst = makeAsstMsg("a1", "Закончил работу.");
  main.appendChild(asst);
  assert.equal(AIM.isReplyEnded(asst, doc, win, null), false);

  const bottom = new FakeEl("div", { "data-latest-assistant-response-bottom": "true" }, "");
  main.appendChild(bottom);
  assert.equal(AIM.isReplyEnded(asst, doc, win, null), true);

  const plaque = new FakeEl(
    "div",
    { class: "border-border-medium bg-surface-secondary w-full rounded-md border" },
    "Эта задача была выполнена успешно?",
  );
  main.appendChild(plaque);
  assert.ok(AIM.findCompletionPlaque(doc, win));

  // Tool limit
  const tl = new FakeEl("div", { role: "status" }, "The agent reached the tool-call limit for this turn. Send a message to continue where it left off.");
  asst.appendChild(tl);
  assert.ok(AIM.detectToolCallLimit(doc, win));

  // Poll radiogroup
  asst.appendChild(new FakeEl("div", { role: "radiogroup" }, "Выберите вариант"));
  assert.ok(AIM.detectAgentPoll(doc, win));

  // Daily usage limit
  const dailyBtn = new FakeEl("button", { "aria-label": "Daily usage limit reached" }, "");
  main.appendChild(dailyBtn);
  assert.ok(AIM.detectArenaError(doc, win));
  dailyBtn.remove();

  // Captcha
  const cap = new FakeEl("div", { role: "dialog" }, "Проверка безопасности: подтвердите, что вы человек");
  main.appendChild(cap);
  assert.ok(AIM.detectCaptchaChallenge(doc, win));
});

// ─── 4. Конечный автомат мониторинга ──────────────────────────────────────────
function makeControlledEngine(env, overrides = {}) {
  let fakeNow = 1_000_000;
  const alerts = [];
  const states = [];
  const events = [];
  const fakeSound = {
    unlock: () => events.push("unlock"),
    stopAlarm: () => events.push("stopAlarm"),
    startAlarm: async () => {
      events.push("startAlarm");
      return { ok: true, via: "audio" };
    },
  };
  const cfg = {
    ...AIM.CFG,
    ...(overrides.config || {}),
  };
  const engine = AIM.createMonitorEngine({
    doc: env.doc,
    win: env.win,
    config: cfg,
    sound: fakeSound,
    nowFn: () => fakeNow,
    onStateChange: (s) => states.push(s),
    onAlert: async (payload) => {
      alerts.push(payload);
      return overrides.alertResult || { soundOk: true, pushOk: true };
    },
  });
  return {
    engine,
    alerts,
    states,
    events,
    advance: (ms) => {
      fakeNow += ms;
    },
  };
}

test("workflow: user sends message -> clicks Start -> agent works -> finishes with Response ended -> alert once", () => {
  const env = makeArenaEnv({ pathname: "/agent/chat-1" });
  const u1 = makeUserMsg("u1", "Почини тесты");
  env.main.appendChild(u1);

  const { engine, alerts, events, advance } = makeControlledEngine(env);
  assert.equal(engine.getState().active, false);

  engine.start();
  // Свежий запуск: гасим возможный крутящийся сигнал и прогреваем аудио в клике
  assert.deepEqual(events, ["stopAlarm", "unlock"]);
  assert.equal(engine.getState().active, true);
  assert.equal(engine.getState().phase, "waiting");

  // Через 1.2с появляется кнопка Stop generating и ответ стримится
  advance(1200);
  const stopBtn = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  const a1 = makeAsstMsg("a1", "Думаю над тестами…");
  env.main.appendChild(a1);
  env.main.appendChild(stopBtn);
  engine.tick();
  assert.equal(engine.getState().phase, "working");

  // Агент дописывает ответ и завершает генерацию
  advance(10_000);
  a1.children[0].textContent = "Все тесты прошли!";
  stopBtn.remove();
  a1.appendChild(new FakeEl("span", { "aria-label": "Response ended 14:02" }, ""));
  engine.tick();
  assert.equal(alerts.length, 0, "must wait for explicitSettleMs before firing");

  // Через 1.6с тишины — срабатывает ровно один раз!
  advance(1600);
  engine.tick();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "done");
  assert.equal(engine.getState().active, false);

  // Повторный тик не создаёт дублей
  advance(5000);
  engine.tick();
  assert.equal(alerts.length, 1);
});

test("workflow: flicker guard prevents false alert when Stop disappears briefly", () => {
  const env = makeArenaEnv({ pathname: "/agent/chat-2" });
  const u1 = makeUserMsg("u1", "Сложная задача");
  const stopBtn = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env.main.appendChild(u1);
  env.main.appendChild(stopBtn);

  const { engine, alerts, advance } = makeControlledEngine(env);
  engine.start();
  assert.equal(engine.getState().phase, "working");

  // Кнопка Stop пропала на 2 секунды между вызовами инструментов
  advance(2000);
  stopBtn.remove();
  engine.tick();
  advance(2000);
  engine.tick();
  assert.equal(alerts.length, 0, "2s flicker must not trigger done");

  // Кнопка Stop вернулась — агент продолжил работу
  advance(500);
  env.main.appendChild(stopBtn);
  engine.tick();
  assert.equal(engine.getState().phase, "working");
  assert.equal(alerts.length, 0);
});

test("workflow: Start clicked first -> agent runs -> completion plaque finishes turn", () => {
  const env = makeArenaEnv({ pathname: "/" });
  const { engine, alerts, advance } = makeControlledEngine(env);
  engine.start();
  assert.equal(engine.getState().phase, "waiting");

  // Пользователь отправил первое сообщение -> SPA перешёл на /agent/new-uuid
  advance(1000);
  env.win.location.pathname = "/agent/new-uuid";
  env.win.location.href = "https://arena.ai/agent/new-uuid";
  env.main.appendChild(makeUserMsg("u1", "Привет"));
  const stopBtn = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env.main.appendChild(stopBtn);
  engine.tick();
  assert.equal(engine.getState().phase, "working");

  // Появился ответ и плашка «Эта задача была выполнена успешно?»
  advance(8000);
  stopBtn.remove();
  env.main.appendChild(makeAsstMsg("a1", "Готово!"));
  env.main.appendChild(
    new FakeEl("div", { class: "border-border-medium bg-surface-secondary w-full rounded-md border" }, "Эта задача была выполнена успешно?"),
  );
  engine.tick();
  advance(1600);
  engine.tick();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "done");
});

test("workflow: ghost Stop on already-finished chat does NOT false-alert", () => {
  const env = makeArenaEnv({ pathname: "/agent/old-chat" });
  env.main.appendChild(makeUserMsg("u1", "Старый вопрос"));
  env.main.appendChild(makeAsstMsg("a1", "Старый ответ", [new FakeEl("span", { "aria-label": "Response ended 10:00" }, "")]));
  const ghostStop = new FakeEl("button", { "aria-label": "Stop generating" }, "Stop");
  env.main.appendChild(ghostStop);

  const { engine, alerts, advance } = makeControlledEngine(env);
  engine.start();
  assert.equal(engine.getState().phase, "waiting", "ghost Stop on ended chat must not enter working");

  // Призрачная кнопка исчезла через 0.4с
  advance(400);
  ghostStop.remove();
  engine.tick();
  advance(10_000);
  engine.tick();
  assert.equal(alerts.length, 0, "must not false-alert on old finished chat");
});

test("workflow: manual Stop cancels silently with zero alerts", () => {
  const env = makeArenaEnv({ pathname: "/agent/chat-stop" });
  env.main.appendChild(makeUserMsg("u1", "Задача"));
  const stopBtn = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env.main.appendChild(stopBtn);

  const { engine, alerts, advance } = makeControlledEngine(env);
  engine.start();
  assert.equal(engine.getState().active, true);

  advance(3000);
  engine.stop();
  assert.equal(engine.getState().active, false);
  assert.equal(engine.getState().lastOutcome.kind, "stopped");

  stopBtn.remove();
  advance(10_000);
  engine.tick();
  assert.equal(alerts.length, 0);
});

test("workflow: tool-call limit and agent question trigger specific alerts", () => {
  const env1 = makeArenaEnv({ pathname: "/agent/limit-chat" });
  env1.main.appendChild(makeUserMsg("u1", "Большая работа"));
  const stopBtn1 = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env1.main.appendChild(stopBtn1);
  const c1 = makeControlledEngine(env1);
  c1.engine.start();
  c1.advance(2000);
  stopBtn1.remove();
  env1.main.appendChild(
    makeAsstMsg("a1", "Сделал часть", [
      new FakeEl("div", { role: "status" }, "The agent reached the tool-call limit for this turn. Send a message to continue where it left off."),
    ]),
  );
  c1.engine.tick();
  c1.advance(1600);
  c1.engine.tick();
  assert.equal(c1.alerts.length, 1);
  assert.equal(c1.alerts[0].kind, "tool_limit");

  const env2 = makeArenaEnv({ pathname: "/agent/poll-chat" });
  env2.main.appendChild(makeUserMsg("u1", "Сделай выбор"));
  const stopBtn2 = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env2.main.appendChild(stopBtn2);
  const c2 = makeControlledEngine(env2);
  c2.engine.start();
  c2.advance(2000);
  stopBtn2.remove();
  env2.main.appendChild(makeAsstMsg("a1", "Какой вариант?", [new FakeEl("div", { role: "radiogroup" }, "Вариант 1 Вариант 2")]));
  c2.engine.tick();
  c2.advance(1600);
  c2.engine.tick();
  assert.equal(c2.alerts.length, 1);
  assert.equal(c2.alerts[0].kind, "question");
});

test("workflow: unanswered user message alerts after 60s, and ntfy failure is surfaced cleanly", async () => {
  const env = makeArenaEnv({ pathname: "/agent/unanswered" });
  env.main.appendChild(makeUserMsg("u1", "Зависший запрос"));
  const { engine, alerts, advance } = makeControlledEngine(env, {
    alertResult: { soundOk: true, pushOk: false, pushError: "GM: HTTP 403" },
  });
  engine.start();
  assert.equal(engine.getState().phase, "waiting");

  advance(59_000);
  engine.tick();
  assert.equal(alerts.length, 0);

  advance(2_000);
  engine.tick();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "unanswered");
  await new Promise((r) => setImmediate(r));
  assert.equal(engine.getState().lastOutcome.pushStatus, "error");
  assert.match(engine.getState().lastOutcome.detail, /GM: HTTP 403/);
});

test("workflow: unready loading DOM pauses completion check; switching chat stops silently", () => {
  const env = makeArenaEnv({ pathname: "/agent/loading-chat" });
  env.main.appendChild(makeUserMsg("u1", "Работа"));
  const stopBtn = new FakeEl("button", { "aria-label": "Stop generating", "data-perf-target": "send" }, "Stop");
  env.main.appendChild(stopBtn);

  const { engine, alerts, advance } = makeControlledEngine(env);
  engine.start();
  advance(2000);
  stopBtn.remove();

  // Страница перезагружается (readyState = loading) — не должно сработать ложное завершение!
  env.doc.readyState = "loading";
  advance(10_000);
  engine.tick();
  assert.equal(alerts.length, 0);
  assert.equal(engine.getState().active, true);

  // Навигация в другой чат — тихо останавливается
  env.doc.readyState = "complete";
  env.win.location.pathname = "/agent/completely-different-chat";
  engine.tick();
  assert.equal(engine.getState().active, false);
  assert.equal(engine.getState().lastOutcome.kind, "stopped");
  assert.equal(alerts.length, 0);
});
