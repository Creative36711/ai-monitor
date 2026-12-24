// ==UserScript==
// @name         Arena AI Monitor
// @namespace    https://github.com/Creative36711/ai-monitor
// @version      1.0.0
// @description  Лёгкий мониторинг завершения работы ИИ на arena.ai: звук на устройстве и громкий пуш на телефон через ntfy.sh.
// @author       Creative36711
// @homepageURL  https://github.com/Creative36711/ai-monitor
// @supportURL   https://github.com/Creative36711/ai-monitor/issues
// @updateURL    https://raw.githubusercontent.com/Creative36711/ai-monitor/main/ai-monitor.user.js
// @downloadURL  https://raw.githubusercontent.com/Creative36711/ai-monitor/main/ai-monitor.user.js
// @match        https://arena.ai/*
// @match        https://www.arena.ai/*
// @match        https://*.arena.ai/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM.getValue
// @grant        GM.setValue
// @connect      ntfy.sh
// ==/UserScript==

(function () {
  "use strict";

  // ─── Только arena.ai ────────────────────────────────────────────────────────
  function isArenaHost(hostname) {
    const host = String(hostname || "").trim().toLowerCase();
    return host === "arena.ai" || host.endsWith(".arena.ai");
  }
  if (typeof location !== "undefined" && !isArenaHost(location.hostname)) return;

  // ─── Конфигурация ────────────────────────────────────────────────────────────
  const SCRIPT_VERSION =
    (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) || "1.0.0";
  const WIDGET_ID = "ai-monitor-widget";
  const NTFY_BASE = "https://ntfy.sh";
  const DEFAULT_NTFY_TOPIC = "arena-creative36711";

  const CFG = {
    pollMs: 1000,
    waitingPollMs: 600,
    mutationDebounceMs: 300,
    explicitSettleMs: 1500,
    idleSettleMs: 5000,
    flickerGuardMs: 1500,
    unansweredUserWaitMs: 60000,
    pageLoadGraceMs: 90000,
    ntfyTimeoutMs: 12000,
    maxSessionAgeMs: 6 * 3600 * 1000,
  };

  const STORAGE_KEYS = {
    collapsed: "aim-collapsed",
    ntfyTopic: "aim-ntfy-topic",
    soundEnabled: "aim-sound-enabled",
    pushEnabled: "aim-push-enabled",
    customSoundUrl: "aim-custom-sound-url",
  };
  const SESSION_KEY = "aim-active-session-v1";

  // Встроенный звук завершения работы (CC0-1.0 из npm @fastmotion/sfx,
  // notification-success-chime, усилен до 0.90 и повторён 2 раза, MP3 48kbps mono).
  const EMBEDDED_SOUND_DATA_URI = "data:audio/mpeg;base64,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qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqgD/82JksgdUp0UvBaVnAAADSAAAAAALNmeAH9grTUtiXK4qyLe2L0xBTUU0LjFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NiZIkCPAD/HAAjAQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4xVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zYmR3AAABpAAAAAAAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVMQU1FNC4xVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/82BkeAAAAaQAAAAAAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=";

  // ─── Утилиты хранилища ──────────────────────────────────────────────────────
  function storeGet(key, fallback) {
    try {
      if (typeof GM_getValue === "function") {
        const val = GM_getValue(key, fallback);
        return val === undefined ? fallback : val;
      }
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      try { return JSON.parse(raw); } catch { return raw; }
    } catch {
      return fallback;
    }
  }

  function storeSet(key, value) {
    try {
      if (typeof GM_setValue === "function") GM_setValue(key, value);
      if (typeof GM !== "undefined" && GM && typeof GM.setValue === "function") {
        Promise.resolve(GM.setValue(key, value)).catch(() => {});
      } else if (typeof GM_setValue !== "function") {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch {
      /* ignore */
    }
  }

  function sessionRead() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function sessionWrite(val) {
    try {
      if (val) sessionStorage.setItem(SESSION_KEY, JSON.stringify(val));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }

  // ─── Форматирование и хелперы ───────────────────────────────────────────────
  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function normalizeWs(text) {
    return String(text || "").replace(/[\s\u00a0]+/g, " ").trim();
  }

  function fullLabel(el) {
    if (!el) return "";
    const attr = el.getAttribute && (el.getAttribute("aria-label") || el.getAttribute("title"));
    return normalizeWs(attr || el.textContent || "");
  }

  function shortLabel(el) {
    return fullLabel(el).slice(0, 60);
  }

  function textHash(str) {
    const s = String(str || "");
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + ":" + s.length;
  }

  function elementSignature(el) {
    if (!el) return "";
    const id = el.id || "";
    const txt = normalizeWs(el.textContent || "").slice(0, 120);
    const cls = String(el.className || "").slice(0, 80);
    return `${id}|${cls}|${txt}`;
  }

  // ─── Детектор DOM Arena (проверено на живом arena.ai и опыте relay-wotr) ───
  const STOP_BUTTON_RE =
    /stop generating|stop response|stop streaming|остановить генерац|остановить ответ|прервать генерац/i;
  const STOP_SHORT_RE = /^(?:stop|остановить)(?:\b|[\s….:]|$)/i;
  const ACTIVE_STATUS_RE =
    /^(?:\S+\s+){0,3}?(?:thinking|reasoning|typing|generating|working|running|executing|calling|searching|writing|дума|размышл|анализ|работает|выполня|генерир|печатает|запускает|читает|пишет)/i;
  const PAST_STATUS_RE =
    /^thought\b|^думал|^размышлял|^response ended|^ответ заверш|^completed|^done\b|^готово/i;
  const COMPLETION_PLAQUE_RE =
    /эта задача была выполнена успешно|was this task completed successfully|did this task complete successfully|задача выполнена/i;
  const TOOL_LIMIT_RE =
    /the agent reached the tool-call limit for this turn|send a message to continue where it left off|tool[- ]call limit for this turn|лимит вызовов инструментов|достиг лимита инструментов/i;
  const COMPLETION_LABEL_RE =
    /response ended|ответ заверш|generation complete|ответ готов/i;
  const ERROR_TEXT_RE =
    /something went wrong|please try again|failed|error occurred|an error|rate limit|timed out|timeout|unauthorized|ошибка|попробуйте снова|что-то пошло не так|не удалось|сбой|превышен лимит/i;
  const CAPTCHA_TEXT_RE =
    /проверка безопасности|verify you are human|подтвердите, что вы человек|подтвердите личность/i;
  const CODE_EXCLUDE_SELECTOR =
    "pre, code, textarea, .shiki, .hljs, .prism, .monaco-editor, [data-language], [data-diff], [class*='diff'], [class*='code-block'], [contenteditable='true'], [contenteditable='']";
  const SIDEBAR_SELECTOR = 'nav, aside, [role="navigation"], [data-sidebar], [class*="sidebar"]';

  function inWidget(el) {
    return Boolean(el && el.closest && el.closest(`#${WIDGET_ID}`));
  }

  function inSidebar(el) {
    let node = el && el.closest ? el.closest(SIDEBAR_SELECTOR) : null;
    for (let depth = 0; depth < 6 && node; depth += 1) {
      if (!node.querySelector || !node.querySelector("main")) return node;
      node = node.parentElement && node.parentElement.closest ? node.parentElement.closest(SIDEBAR_SELECTOR) : null;
    }
    return null;
  }

  function isVisible(el, win) {
    if (!el || el.isConnected === false) return false;
    const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
    if (!rect || !(rect.width > 0 && rect.height > 0)) return false;
    const gcs = (win && win.getComputedStyle) || (typeof getComputedStyle === "function" ? getComputedStyle : null);
    if (gcs) {
      const style = gcs(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
        return false;
      }
    }
    return true;
  }

  function isHiddenByAncestor(el, win) {
    const gcs = (win && win.getComputedStyle) || (typeof getComputedStyle === "function" ? getComputedStyle : null);
    let node = el;
    for (let depth = 0; node && depth < 8; depth += 1) {
      if (node.getAttribute && node.getAttribute("aria-hidden") === "true") return true;
      if (node.hasAttribute && (node.hasAttribute("inert") || node.hasAttribute("hidden"))) return true;
      if (gcs) {
        const style = gcs(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
          return true;
        }
      }
      node = node.parentElement;
    }
    return false;
  }

  function isArenaPageReady(doc) {
    if (!doc) return false;
    const state = String(doc.readyState || "");
    if (state && state !== "interactive" && state !== "complete") return false;
    return Boolean(
      doc.querySelector(
        'main, [data-agent-transcript-message], [data-user-message-layout], .editor-content, [role="textbox"], form',
      ),
    );
  }

  function getAllMessages(doc) {
    const primary = [...doc.querySelectorAll('[data-agent-transcript-message="true"][id^="chat-message-"]')].filter(
      (el) => !inWidget(el),
    );
    if (primary.length) return primary;
    const fallback = [
      ...doc.querySelectorAll('[data-agent-transcript-message="true"], [id^="chat-message-"]'),
    ].filter((el) => !inWidget(el));
    return [...new Set(fallback)];
  }

  function isUserMessageNode(node) {
    return Boolean(node && node.querySelector && node.querySelector('[data-user-message-layout="true"]'));
  }

  function getUserMessages(doc) {
    const found = new Set();
    for (const el of doc.querySelectorAll('[data-user-message-layout="true"]')) {
      if (inWidget(el)) continue;
      const container = (el.closest && el.closest('[data-agent-transcript-message="true"]')) || el;
      found.add(container);
    }
    return [...found];
  }

  function getAssistantMessages(doc) {
    return getAllMessages(doc).filter((n) => !isUserMessageNode(n));
  }

  function getMessageId(node) {
    const raw = String((node && node.id) || "");
    return raw.startsWith("chat-message-") ? raw.slice("chat-message-".length) : raw;
  }

  function getAssistantText(node) {
    if (!node) return "";
    const allProse = node.querySelectorAll ? [...node.querySelectorAll(".prose")] : [];
    const prose = allProse.filter(
      (el) =>
        !(el.classList && el.classList.contains("not-prose")) &&
        !(el.closest && el.closest(".not-prose")),
    );
    const blocks = prose.length ? prose : [node];
    return blocks
      .map((el) => {
        if (el.cloneNode) {
          const clone = el.cloneNode(true);
          if (clone.querySelectorAll) {
            clone.querySelectorAll("button,svg,[role='alert']").forEach((n) => n.remove && n.remove());
          }
          return String(clone.innerText || clone.textContent || "");
        }
        return String(el.innerText || el.textContent || "");
      })
      .join("\n")
      .replace(/\u00a0/g, " ")
      .trim();
  }

  function assistantSignature(doc) {
    const list = getAssistantMessages(doc);
    const last = list[list.length - 1];
    if (!last) return "";
    const childCount = last.querySelectorAll ? last.querySelectorAll("*").length : 0;
    return `${getMessageId(last)}:${getAssistantText(last).length}:${childCount}`;
  }

  function findCompletionPlaque(doc, win) {
    const selectors = [
      "div.border-border-medium.bg-surface-secondary.w-full.rounded-md.border",
      "div[class*='border-border-medium'][class*='bg-surface-secondary'][class*='rounded-md']",
    ];
    const candidates = new Set();
    for (const sel of selectors) {
      for (const el of doc.querySelectorAll(sel)) candidates.add(el);
    }
    for (const el of candidates) {
      if (inWidget(el) || !isVisible(el, win)) continue;
      if (el.querySelector && el.querySelector('[data-agent-transcript-message="true"]')) continue;
      const txt = normalizeWs(el.textContent || "");
      if (txt.length <= 250 && COMPLETION_PLAQUE_RE.test(txt)) return el;
    }
    // Запасной поиск плашки без жёсткой привязки к Tailwind-классам
    for (const el of doc.querySelectorAll("div, section")) {
      if (inWidget(el) || !isVisible(el, win)) continue;
      if (el.querySelector && el.querySelector('[data-agent-transcript-message="true"]')) continue;
      const txt = normalizeWs(el.textContent || "");
      if (txt.length > 0 && txt.length <= 180 && COMPLETION_PLAQUE_RE.test(txt)) return el;
    }
    return null;
  }

  function isInComposerArea(el) {
    if (!el || !el.closest) return false;
    if (el.closest('[data-perf-target="send"]')) return true;
    if (el.closest('form, footer, [class*="composer"], [data-testid*="composer"]')) return true;
    return false;
  }

  function isReplyEnded(node, doc, win, baseline) {
    if (!node) return false;
    if (node.querySelectorAll) {
      const labels = [...node.querySelectorAll("[aria-label]")].map(
        (e) => (e.getAttribute && e.getAttribute("aria-label")) || "",
      );
      if (labels.some((text) => COMPLETION_LABEL_RE.test(text))) return true;
    }
    if (!doc) return false;
    const bottom = doc.querySelector('[data-latest-assistant-response-bottom="true"]');
    if (!bottom || !isVisible(bottom, win)) return false;
    if (baseline && baseline.hadBottom && baseline.lastAssistantId && getMessageId(node) === baseline.lastAssistantId) {
      return false;
    }
    const following = Boolean(node.compareDocumentPosition && (node.compareDocumentPosition(bottom) & 4));
    if (!following) return false;
    const assistants = getAssistantMessages(doc);
    const idx = assistants.indexOf(node);
    if (idx >= 0 && idx < assistants.length - 1) return false;
    return true;
  }

  function isStopButtonStale(el, doc, win, baseline) {
    const all = getAllMessages(doc);
    const msg = el && el.closest ? el.closest("[data-agent-transcript-message]") : null;
    const last = all[all.length - 1];
    const lastIsEndedAssistant = Boolean(
      last && !isUserMessageNode(last) && isReplyEnded(last, doc, win, baseline),
    );
    if (!msg) return lastIsEndedAssistant;
    if (isReplyEnded(msg, doc, win, baseline)) return true;
    return Boolean(last && last !== msg);
  }

  function detectBusy(doc, win, baseline) {
    // 1. Свежая плашка «задача выполнена» означает покой.
    const plaque = findCompletionPlaque(doc, win);
    if (plaque) {
      const plaqueKey = elementSignature(plaque);
      const stalePlaque = Boolean(
        baseline && baseline.hadPlaque && baseline.plaqueKey && baseline.plaqueKey === plaqueKey,
      );
      if (!stalePlaque) return null;
    }

    // 2. Видимая кнопка Stop generating (в слоте отправки или активном сообщении).
    for (const btn of doc.querySelectorAll('button, [role="button"]')) {
      if (inWidget(btn) || inSidebar(btn)) continue;
      if (btn.closest && btn.closest(CODE_EXCLUDE_SELECTOR + ', [data-user-message-layout="true"]')) continue;
      const aria = (btn.getAttribute && btn.getAttribute("aria-label")) || "";
      const title = (btn.getAttribute && btn.getAttribute("title")) || "";
      const txt = normalizeWs(btn.textContent || "");
      const combined = normalizeWs(`${aria} ${title} ${txt}`);
      const isStop =
        STOP_BUTTON_RE.test(combined) ||
        (isInComposerArea(btn) && STOP_SHORT_RE.test(normalizeWs(aria || title || txt)));
      if (!isStop) continue;
      if (!isVisible(btn, win) || btn.disabled || isHiddenByAncestor(btn, win)) continue;
      const gcs = (win && win.getComputedStyle) || (typeof getComputedStyle === "function" ? getComputedStyle : null);
      if (gcs && gcs(btn).pointerEvents === "none") continue;
      if (!isInComposerArea(btn) && isStopButtonStale(btn, doc, win, baseline)) continue;
      return { kind: "stop", label: shortLabel(btn) || "Stop generating", slot: isInComposerArea(btn) };
    }

    // 3. Явные атрибуты активной генерации/стриминга.
    for (const el of doc.querySelectorAll(
      '[data-is-streaming="true"], [data-streaming="true"], [aria-busy="true"][data-agent-transcript-message]',
    )) {
      if (inWidget(el)) continue;
      if (isVisible(el, win) && !isHiddenByAncestor(el, win)) {
        return { kind: "streaming", label: "Генерация ответа" };
      }
    }

    // 4. Активные плашки статуса («Thinking…», «Работает…», «Выполняет…»).
    const allMsgs = getAllMessages(doc);
    const lastMsg = allMsgs[allMsgs.length - 1] || null;
    const marks = doc.querySelectorAll(
      '[role="status"], [aria-live], [class*="thinking"], [class*="reasoning"], [class*="typing"], [class*="generating"]',
    );
    for (const el of marks) {
      if (inWidget(el)) continue;
      if (!isVisible(el, win) || isHiddenByAncestor(el, win)) continue;
      if (el.closest && el.closest('[data-state="closed"], .not-prose')) continue;
      if (el.closest && el.closest('[data-user-message-layout="true"]')) continue;
      const full = fullLabel(el);
      if (!full || full.length > 80) continue;
      if (PAST_STATUS_RE.test(full)) continue;
      const insideMsg = el.closest && el.closest("[data-agent-transcript-message]");
      if (insideMsg) {
        if (insideMsg !== lastMsg || isUserMessageNode(insideMsg) || isReplyEnded(insideMsg, doc, win, baseline)) {
          continue;
        }
      }
      if (!ACTIVE_STATUS_RE.test(full)) continue;
      return { kind: "status", label: full, slot: false };
    }

    return null;
  }

  function detectToolCallLimit(doc, win) {
    const msgs = getAllMessages(doc);
    const nodesToScan = [];
    let lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (isUserMessageNode(msgs[i])) {
        lastUserIdx = i;
        break;
      }
    }
    for (let i = Math.max(0, lastUserIdx); i < msgs.length; i += 1) {
      nodesToScan.push({ node: msgs[i], msgId: getMessageId(msgs[i]) || String(i) });
    }
    for (const { node, msgId } of nodesToScan) {
      for (const el of node.querySelectorAll ? node.querySelectorAll('[role="status"], [role="alert"]') : []) {
        if (inWidget(el) || !isVisible(el, win)) continue;
        if (el.closest && el.closest(CODE_EXCLUDE_SELECTOR)) continue;
        const text = normalizeWs(el.innerText || el.textContent || "");
        if (!text || !TOOL_LIMIT_RE.test(text)) continue;
        return { found: true, key: `${msgId}:${textHash(text)}`, text: text.slice(0, 200) };
      }
    }
    // Запасной поиск видимого баннера лимита вне сообщений
    for (const el of doc.querySelectorAll('[role="status"], [role="alert"]')) {
      if (inWidget(el) || !isVisible(el, win)) continue;
      if (el.closest && el.closest(CODE_EXCLUDE_SELECTOR)) continue;
      const text = normalizeWs(el.innerText || el.textContent || "");
      if (!text || text.length > 300 || !TOOL_LIMIT_RE.test(text)) continue;
      return { found: true, key: `banner:${textHash(text)}`, text: text.slice(0, 200) };
    }
    return null;
  }

  function detectAgentPoll(doc, win) {
    const all = getAllMessages(doc);
    let lastUserIdx = -1;
    for (let i = all.length - 1; i >= 0; i -= 1) {
      if (isUserMessageNode(all[i])) {
        lastUserIdx = i;
        break;
      }
    }
    const assistants = getAssistantMessages(doc);
    const last = assistants[assistants.length - 1];
    if (!last) return null;
    if (lastUserIdx >= 0 && all.indexOf(last) <= lastUserIdx) return null;
    const groups = [...(last.querySelectorAll ? last.querySelectorAll('[role="radiogroup"]') : [])].filter((g) =>
      isVisible(g, win),
    );
    if (!groups.length) return null;
    const msgId = getMessageId(last) || "last";
    const firstText = normalizeWs(groups[0].textContent || "").slice(0, 120);
    return {
      found: true,
      key: `${msgId}:${groups.length}:${textHash(firstText)}`,
      text: firstText || "Агент задал вопрос с вариантами ответа",
    };
  }

  function detectArenaError(doc, win) {
    // 1. Индикатор «Daily usage limit reached»
    for (const btn of doc.querySelectorAll("button[aria-label]")) {
      if (inWidget(btn) || !isVisible(btn, win)) continue;
      const label = (btn.getAttribute && btn.getAttribute("aria-label")) || "";
      if (/daily usage limit/i.test(label)) {
        return { found: true, key: `daily:${textHash(label)}`, text: "Достигнут дневной лимит Arena" };
      }
    }

    // 2. Алерт внутри последнего сообщения пользователя
    const msgs = getAllMessages(doc);
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const node = msgs[i];
      if (!isUserMessageNode(node)) continue;
      for (const alert of node.querySelectorAll ? node.querySelectorAll('[role="alert"]') : []) {
        if (inWidget(alert) || !isVisible(alert, win)) continue;
        if (alert.closest && alert.closest(CODE_EXCLUDE_SELECTOR)) continue;
        const text = normalizeWs(alert.innerText || alert.textContent || "");
        if (!text || TOOL_LIMIT_RE.test(text)) continue;
        return { found: true, key: `alert:${getMessageId(node)}:${textHash(text)}`, text: text.slice(0, 160) };
      }
      break;
    }

    // 3. Красная карточка ошибки интерфейса
    const cardSelectors = [
      'div[class*="border-red"][class*="bg-red"][class*="rounded"]',
      'div[class*="border-red-500"][class*="bg-red-500"]',
      'div[class*="border-destructive"][class*="bg-destructive"]',
    ];
    for (const sel of cardSelectors) {
      for (const card of doc.querySelectorAll(sel)) {
        if (inWidget(card) || !isVisible(card, win)) continue;
        if (card.closest && card.closest(CODE_EXCLUDE_SELECTOR + ', [data-agent-transcript-message="true"]')) continue;
        const text = normalizeWs(card.innerText || card.textContent || "");
        if (!text || text.length > 400 || TOOL_LIMIT_RE.test(text)) continue;
        if (ERROR_TEXT_RE.test(text) || text.length < 220) {
          return { found: true, key: `card:${textHash(text)}`, text: text.slice(0, 160) };
        }
      }
    }
    return null;
  }

  function detectCaptchaChallenge(doc, win) {
    for (const el of doc.querySelectorAll('[role="dialog"], div[class*="captcha"], div[class*="challenge"]')) {
      if (inWidget(el) || !isVisible(el, win)) continue;
      const text = normalizeWs(el.textContent || "");
      if (text.length > 0 && text.length <= 250 && CAPTCHA_TEXT_RE.test(text)) {
        return { found: true, key: `captcha:${textHash(text)}`, text: text.slice(0, 140) };
      }
    }
    return null;
  }

  function captureBaseline(doc, win, mutSeq) {
    const all = getAllMessages(doc);
    const users = getUserMessages(doc);
    const assistants = getAssistantMessages(doc);
    const lastUser = users[users.length - 1] || null;
    const lastAsst = assistants[assistants.length - 1] || null;
    const plaque = findCompletionPlaque(doc, win);
    const bottom = doc.querySelector('[data-latest-assistant-response-bottom="true"]');
    return {
      path: (win && win.location && win.location.pathname) || "/",
      msgIds: all.map(getMessageId).filter(Boolean),
      userIds: users.map(getMessageId).filter(Boolean),
      lastUserId: getMessageId(lastUser),
      lastUserIndex: lastUser ? all.indexOf(lastUser) : -1,
      lastAssistantId: getMessageId(lastAsst),
      lastAssistantIndex: lastAsst ? all.indexOf(lastAsst) : -1,
      lastAssistantSig: assistantSignature(doc),
      hadPlaque: Boolean(plaque),
      plaqueKey: plaque ? elementSignature(plaque) : "",
      hadBottom: Boolean(bottom && isVisible(bottom, win)),
      bottomSig: bottom ? elementSignature(bottom) : "",
      hadToolLimit: (detectToolCallLimit(doc, win) || {}).key || "",
      hadPoll: (detectAgentPoll(doc, win) || {}).key || "",
      hadError: (detectArenaError(doc, win) || {}).key || "",
      hadCaptcha: (detectCaptchaChallenge(doc, win) || {}).key || "",
      mutSeq: Number(mutSeq) || 0,
    };
  }

  // ─── Звук на устройстве (MP3 из npm + Web Audio fallback) ───────────────────
  function createSoundPlayer(getCustomUrl) {
    let audioCtx = null;
    let primedAudio = null;

    function getAudioCtx() {
      try {
        const Ctx =
          (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) || null;
        if (!Ctx) return null;
        if (!audioCtx) audioCtx = new Ctx();
        return audioCtx;
      } catch {
        return null;
      }
    }

    function currentSrc() {
      const custom = typeof getCustomUrl === "function" ? String(getCustomUrl() || "").trim() : "";
      return custom || EMBEDDED_SOUND_DATA_URI;
    }

    // Вызывается внутри клика пользователя («Старт» или «Тест звука»),
    // чтобы браузер снял блокировку автоплея для фонового воспроизведения.
    function unlock() {
      try {
        const ctx = getAudioCtx();
        if (ctx) {
          const resume = () => {
            try {
              const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
              const src = ctx.createBufferSource();
              const gain = ctx.createGain();
              gain.gain.value = 0.00001;
              src.buffer = buf;
              src.connect(gain);
              gain.connect(ctx.destination);
              src.start(0);
            } catch {
              /* ignore */
            }
          };
          if (ctx.state === "suspended") ctx.resume().then(resume).catch(() => {});
          else resume();
        }
        if (typeof Audio === "function") {
          primedAudio = new Audio(currentSrc());
          primedAudio.volume = 1;
          primedAudio.preload = "auto";
          primedAudio.muted = true;
          const p = primedAudio.play();
          if (p && typeof p.then === "function") {
            p.then(() => {
              try {
                primedAudio.pause();
                primedAudio.currentTime = 0;
                primedAudio.muted = false;
              } catch {
                if (primedAudio) primedAudio.muted = false;
              }
            }).catch(() => {
              if (primedAudio) primedAudio.muted = false;
            });
          } else {
            try {
              primedAudio.pause();
              primedAudio.muted = false;
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* ignore */
      }
    }

    function playWebAudioChime() {
      try {
        const ctx = getAudioCtx();
        if (!ctx) return false;
        const schedule = () => {
          const t0 = ctx.currentTime + 0.02;
          const notes = [659.25, 830.61, 987.77]; // E5 -> G#5 -> B5 (ясный восходящий звон)
          const playOnce = (offset) => {
            notes.forEach((freq, i) => {
              const at = t0 + offset + i * 0.14;
              const osc = ctx.createOscillator();
              const overtone = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = "sine";
              osc.frequency.value = freq;
              overtone.type = "triangle";
              overtone.frequency.value = freq * 2;
              gain.gain.setValueAtTime(0.0001, at);
              gain.gain.exponentialRampToValueAtTime(0.32, at + 0.02);
              gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
              osc.connect(gain);
              overtone.connect(gain);
              gain.connect(ctx.destination);
              osc.start(at);
              overtone.start(at);
              osc.stop(at + 0.36);
              overtone.stop(at + 0.36);
            });
          };
          playOnce(0);
          playOnce(0.62);
        };
        if (ctx.state === "suspended") ctx.resume().then(schedule).catch(() => {});
        else schedule();
        return true;
      } catch {
        return false;
      }
    }

    async function play() {
      const src = currentSrc();
      const isCustom = src !== EMBEDDED_SOUND_DATA_URI;
      if (typeof Audio === "function") {
        try {
          const audio = !isCustom && primedAudio ? primedAudio : new Audio(src);
          try { audio.currentTime = 0; } catch { /* ignore */ }
          audio.volume = 1;
          if (!audio.muted) {
            /* normal playback */
          } else {
            audio.muted = false;
          }
          await audio.play();
          if (isCustom) {
            setTimeout(() => {
              try {
                const second = new Audio(src);
                second.volume = 1;
                second.play().catch(() => {});
              } catch {
                /* ignore */
              }
            }, 850);
          }
          return { ok: true, via: "audio" };
        } catch {
          if (playWebAudioChime()) return { ok: true, via: "webaudio" };
          return { ok: false, via: "none" };
        }
      }
      if (playWebAudioChime()) return { ok: true, via: "webaudio" };
      return { ok: false, via: "none" };
    }

    return { unlock, play };
  }

  // ─── Громкий пуш на телефон через ntfy.sh ───────────────────────────────────
  function normalizeNtfyTopic(raw) {
    let value = String(raw || "").trim();
    if (!value) return "";
    value = value.replace(/^https?:\/\//i, "").replace(/^ntfy\.sh\//i, "");
    value = value.split(/[?#]/)[0].replace(/\/+$/, "");
    const last = value.split("/").filter(Boolean).pop() || "";
    return /^[A-Za-z0-9_-]{1,64}$/.test(last) ? last : "";
  }

  function buildNtfyPayload({ topic, title, message, priority = 5, tags = ["rotating_light", "bell"], clickUrl = "" }) {
    const normalized = normalizeNtfyTopic(topic);
    if (!normalized) throw new Error("Некорректный топик ntfy");
    const payload = {
      topic: normalized,
      title: String(title || "Arena AI Monitor").slice(0, 240),
      message: String(message || "").slice(0, 3500),
      priority: Math.max(1, Math.min(5, Number(priority) || 5)),
      tags: Array.isArray(tags) ? tags.filter(Boolean) : [],
    };
    if (clickUrl && /^https:\/\/(?:[a-z0-9-]+\.)?arena\.ai(?:\/|$)/i.test(String(clickUrl))) {
      payload.click = String(clickUrl);
      payload.actions = [{ action: "view", label: "Открыть Arena", url: String(clickUrl), clear: true }];
    }
    return payload;
  }

  function gmRequest({ method = "GET", url, headers = {}, body, timeout = CFG.ntfyTimeoutMs }) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== "function") {
        reject(new Error("GM_xmlhttpRequest недоступен"));
        return;
      }
      try {
        GM_xmlhttpRequest({
          method,
          url,
          headers,
          data: body,
          timeout,
          onload: (r) => resolve({ status: r.status, text: String(r.responseText || "").slice(0, 200) }),
          onerror: () => reject(new Error("сеть недоступна или ntfy.sh не разрешён в @connect")),
          ontimeout: () => reject(new Error("таймаут запроса к ntfy.sh")),
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function fetchWithTimeout(url, init = {}, timeoutMs = CFG.ntfyTimeoutMs) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    return fetch(url, { ...init, signal: controller ? controller.signal : undefined }).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  async function sendNtfyPush(opts, transport) {
    const payload = buildNtfyPayload(opts);
    const body = JSON.stringify(payload);
    const headers = { "Content-Type": "application/json; charset=utf-8" };
    const url = `${NTFY_BASE}/`;

    let gmErr = "";
    const doGm = transport && transport.gmRequest ? transport.gmRequest : gmRequest;
    const doFetch = transport && transport.fetchWithTimeout ? transport.fetchWithTimeout : fetchWithTimeout;

    try {
      const r = await doGm({ method: "POST", url, headers, body });
      if (r.status >= 200 && r.status < 300) return { ok: true, via: "gm", status: r.status };
      gmErr = `HTTP ${r.status}${r.text ? " " + r.text.slice(0, 80) : ""}`.trim();
    } catch (e) {
      gmErr = (e && e.message) || "ошибка GM";
    }

    try {
      const res = await doFetch(url, { method: "POST", headers, body });
      if (res.ok) return { ok: true, via: "fetch", status: res.status };
      const txt = typeof res.text === "function" ? (await res.text()).slice(0, 80) : "";
      throw new Error(`HTTP ${res.status}${txt ? " " + txt : ""}`.trim());
    } catch (e) {
      throw new Error(`GM: ${gmErr}; fetch: ${(e && e.message) || "ошибка"}`);
    }
  }

  // ─── Построение уведомлений по исходу мониторинга ───────────────────────────
  function buildAlertContent(kind, detail, elapsedMs) {
    const dur = formatDuration(elapsedMs);
    if (kind === "tool_limit") {
      return {
        title: "⚠️ Arena: лимит инструментов",
        message: `ИИ остановился на лимите вызовов инструментов (${dur}). Нужно отправить сообщение, чтобы продолжить.`,
        tags: ["rotating_light", "warning", "bell"],
        widgetBadge: "Лимит инструментов",
        tone: "warn",
      };
    }
    if (kind === "question") {
      return {
        title: "❓ Arena: ИИ задал вопрос",
        message: `Агент ждёт вашего ответа на вопрос (${dur}). Откройте Arena.`,
        tags: ["rotating_light", "bell", "question"],
        widgetBadge: "Вопрос от ИИ",
        tone: "warn",
      };
    }
    if (kind === "error") {
      const reason = detail ? `: ${String(detail).slice(0, 120)}` : "";
      return {
        title: "❌ Arena: ошибка агента",
        message: `ИИ остановился из-за ошибки${reason} (${dur}).`,
        tags: ["rotating_light", "x", "bell"],
        widgetBadge: "Ошибка Arena",
        tone: "error",
      };
    }
    if (kind === "captcha") {
      return {
        title: "🔐 Arena: нужна проверка",
        message: `Arena запросила подтверждение проверки (${dur}). Откройте вкладку Arena.`,
        tags: ["rotating_light", "lock", "bell"],
        widgetBadge: "Нужна проверка",
        tone: "warn",
      };
    }
    if (kind === "unanswered") {
      return {
        title: "⏳ Arena: агент не отвечает",
        message: `Сообщение отправлено, но агент не начал отвечать уже ${dur}. Проверьте чат.`,
        tags: ["warning", "bell", "hourglass"],
        widgetBadge: "Нет ответа 60с",
        tone: "warn",
      };
    }
    return {
      title: "✅ Arena: ИИ закончил работу",
      message: `Агент завершил работу (${dur}). Откройте Arena, чтобы проверить результат.`,
      tags: ["rotating_light", "bell", "white_check_mark"],
      widgetBadge: `Готово · ${dur}`,
      tone: "ok",
    };
  }

  // ─── Ядро конечного автомата мониторинга ────────────────────────────────────
  function createMonitorEngine({ doc, win, config, sound, onStateChange, onAlert, nowFn }) {
    const now = nowFn || (() => Date.now());
    let mutSeq = 0;
    let state = createIdleState();
    let timer = null;
    let mutObserver = null;
    let mutDebounce = null;

    function createIdleState(lastOutcome = null) {
      return {
        active: false,
        phase: "idle", // idle | waiting | working
        runId: "",
        startedAt: 0,
        workSeenAt: 0,
        waitingSince: 0,
        unansweredSince: 0,
        sawWorking: false,
        sawUserMessage: false,
        idleSince: 0,
        lastActivityAt: 0,
        lastAssistantSig: "",
        lastMutSeq: 0,
        pageNotReadySince: 0,
        busyCandidateSince: 0,
        alerted: false,
        path: "",
        baseline: null,
        statusText: "",
        lastOutcome,
        _intervalMs: 0,
      };
    }

    function emit() {
      if (typeof onStateChange === "function") {
        const snap = { ...state };
        if (state.active && state.startedAt) snap.elapsedMs = Math.max(0, now() - state.startedAt);
        onStateChange(snap);
      }
    }

    function saveSession() {
      if (!state.active) {
        sessionWrite(null);
        return;
      }
      sessionWrite({
        active: true,
        runId: state.runId,
        phase: state.phase,
        startedAt: state.startedAt,
        workSeenAt: state.workSeenAt,
        waitingSince: state.waitingSince,
        unansweredSince: state.unansweredSince,
        sawWorking: state.sawWorking,
        sawUserMessage: state.sawUserMessage,
        lastActivityAt: state.lastActivityAt,
        lastAssistantSig: state.lastAssistantSig,
        path: state.path,
        baseline: state.baseline,
      });
    }

    function stopWatchers() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      state._intervalMs = 0;
      if (mutDebounce) {
        clearTimeout(mutDebounce);
        mutDebounce = null;
      }
      if (mutObserver) {
        mutObserver.disconnect();
        mutObserver = null;
      }
    }

    function startWatchers() {
      stopWatchers();
      const intervalMs = state.phase === "waiting" ? config.waitingPollMs : config.pollMs;
      state._intervalMs = intervalMs;
      timer = setInterval(() => tick(), intervalMs);
      if (timer && typeof timer.unref === "function") timer.unref();
      if (typeof MutationObserver === "function" && doc && doc.body) {
        mutObserver = new MutationObserver((records) => {
          if (!state.active) return;
          let relevant = false;
          for (const r of records) {
            if (inWidget(r.target)) continue;
            relevant = true;
            break;
          }
          if (!relevant) return;
          mutSeq += 1;
          if (mutDebounce) clearTimeout(mutDebounce);
          mutDebounce = setTimeout(() => tick(), config.mutationDebounceMs);
        });
        mutObserver.observe(doc.body, { childList: true, subtree: true, characterData: true });
      }
    }

    function adjustPollInterval() {
      if (!state.active || !timer) return;
      const wanted = state.phase === "waiting" ? config.waitingPollMs : config.pollMs;
      if (state._intervalMs !== wanted) {
        clearInterval(timer);
        state._intervalMs = wanted;
        timer = setInterval(() => tick(), wanted);
        if (timer && typeof timer.unref === "function") timer.unref();
      }
    }

    function stopManual(reasonText = "Остановлено вручную") {
      if (!state.active) return;
      stopWatchers();
      const elapsed = now() - state.startedAt;
      state = createIdleState({
        kind: "stopped",
        tone: "muted",
        badge: reasonText,
        detail: `Длительность: ${formatDuration(elapsed)}`,
        at: now(),
      });
      sessionWrite(null);
      emit();
    }

    function triggerAlert(kind, detail) {
      if (!state.active || state.alerted) return;
      state.alerted = true;
      const finishedRunId = state.runId;
      const elapsed = Math.max(0, now() - state.startedAt);
      const clickUrl = win && win.location ? win.location.href : "";
      stopWatchers();

      const content = buildAlertContent(kind, detail, elapsed);
      const outcomeAt = now();
      state = createIdleState({
        kind,
        tone: content.tone,
        badge: content.widgetBadge,
        detail: "Отправляю пуш…",
        pushStatus: "sending",
        elapsedMs: elapsed,
        at: outcomeAt,
      });
      sessionWrite(null);
      emit();

      if (typeof onAlert === "function") {
        Promise.resolve(onAlert({ kind, detail, elapsedMs: elapsed, content, clickUrl, runId: finishedRunId }))
          .then((res) => {
            if (state.lastOutcome && state.lastOutcome.at === outcomeAt && state.lastOutcome.pushStatus === "sending") {
              if (res && res.pushOk) {
                state.lastOutcome.detail = "✓ Звук + пуш отправлены";
                state.lastOutcome.pushStatus = "ok";
              } else if (res && res.pushSkipped) {
                state.lastOutcome.detail = "🔔 Звук проигран (пуш выключен)";
                state.lastOutcome.pushStatus = "skipped";
              } else {
                state.lastOutcome.detail = `⚠ Пуш не ушёл: ${(res && res.pushError) || "ошибка"}`;
                state.lastOutcome.pushStatus = "error";
              }
              emit();
            }
          })
          .catch((e) => {
            if (state.lastOutcome && state.lastOutcome.at === outcomeAt && state.lastOutcome.pushStatus === "sending") {
              state.lastOutcome.detail = `⚠ Пуш не ушёл: ${(e && e.message) || "ошибка"}`;
              state.lastOutcome.pushStatus = "error";
              emit();
            }
          });
      }
    }

    function startMonitoring({ resumed = false, saved = null } = {}) {
      const t = now();
      if (!resumed && sound && typeof sound.unlock === "function") sound.unlock();

      if (resumed && saved && saved.active) {
        state = {
          ...createIdleState(),
          active: true,
          phase: saved.phase === "working" ? "working" : "waiting",
          runId: saved.runId || `run-${t}`,
          startedAt: Number(saved.startedAt) || t,
          workSeenAt: Number(saved.workSeenAt) || 0,
          waitingSince: Number(saved.waitingSince) || t,
          unansweredSince: Number(saved.unansweredSince) || 0,
          sawWorking: Boolean(saved.sawWorking),
          sawUserMessage: Boolean(saved.sawUserMessage),
          idleSince: 0,
          lastActivityAt: Number(saved.lastActivityAt) || t,
          lastAssistantSig: saved.lastAssistantSig || assistantSignature(doc),
          lastMutSeq: mutSeq,
          pageNotReadySince: 0,
          alerted: false,
          path: saved.path || (win && win.location ? win.location.pathname : "/"),
          baseline: saved.baseline || captureBaseline(doc, win, mutSeq),
          statusText: "Восстановлено после перезагрузки",
          lastOutcome: null,
        };
        emit();
        startWatchers();
        tick();
        return;
      }

      const baseline = captureBaseline(doc, win, mutSeq);
      const ready = isArenaPageReady(doc);
      const busy = ready ? detectBusy(doc, win, baseline) : null;
      const allMsgs = getAllMessages(doc);
      const users = getUserMessages(doc);
      const lastUser = users[users.length - 1] || null;
      const lastMsg = allMsgs[allMsgs.length - 1] || null;
      const lastIsUser = Boolean(lastMsg && isUserMessageNode(lastMsg));
      const assistants = getAssistantMessages(doc);
      const lastAsst = assistants[assistants.length - 1] || null;
      const lastAsstEnded = Boolean(lastAsst && isReplyEnded(lastAsst, doc, win, null));
      const asstAfterUser = Boolean(
        lastAsst &&
        lastUser &&
        lastAsst !== lastUser &&
        (allMsgs.indexOf(lastAsst) > baseline.lastUserIndex ||
          (lastUser.compareDocumentPosition && Boolean(lastUser.compareDocumentPosition(lastAsst) & 4))),
      );
      const asstInProgress = Boolean(
        asstAfterUser &&
        !lastAsstEnded &&
        getAssistantText(lastAsst).length > 0,
      );
      // Защита от «призрачного Stop» при дозагрузке уже завершённого чата
      const confirmedBusy = Boolean(busy && !(lastAsstEnded && !lastIsUser && !busy.slot));

      state = createIdleState();
      state.active = true;
      state.runId = `run-${t}-${Math.random().toString(36).slice(2, 7)}`;
      state.startedAt = t;
      state.lastActivityAt = t;
      state.lastAssistantSig = baseline.lastAssistantSig;
      state.lastMutSeq = mutSeq;
      state.path = baseline.path;
      state.baseline = baseline;

      if (confirmedBusy || asstInProgress) {
        state.phase = "working";
        state.sawWorking = true;
        state.workSeenAt = t;
        state.statusText = confirmedBusy ? `Агент работает (${busy.label})` : "Агент отвечает…";
      } else if (lastIsUser) {
        state.phase = "waiting";
        state.sawUserMessage = true;
        state.waitingSince = t;
        state.unansweredSince = t;
        state.statusText = "Жду начала ответа агента…";
      } else {
        state.phase = "waiting";
        state.sawUserMessage = false;
        state.waitingSince = t;
        state.unansweredSince = 0;
        state.statusText = "Жду запуска агента…";
      }

      saveSession();
      emit();
      startWatchers();
    }

    function tick() {
      if (!state.active) return;
      const t = now();
      const baseline = state.baseline;

      // 1. Проверка смены страницы/чата в SPA
      const curPath = (win && win.location && win.location.pathname) || "/";
      if (curPath !== state.path) {
        const createdNewChat =
          (state.path === "/" || state.path === "/agent/new" || state.path === "/chat") &&
          /^\/(?:agent|chat)\/[A-Za-z0-9_-]+/.test(curPath);
        if (createdNewChat) {
          state.path = curPath;
          saveSession();
        } else {
          stopManual("Чат сменился — остановлено");
          return;
        }
      }

      // 2. Пока страница Arena грузится/перерисовывается — не судим о завершении!
      if (!isArenaPageReady(doc)) {
        if (!state.pageNotReadySince) state.pageNotReadySince = t;
        if (t - state.pageNotReadySince > config.pageLoadGraceMs) {
          state.statusText = "Страница Arena не загрузилась";
          emit();
        }
        return;
      }
      state.pageNotReadySince = 0;

      const busy = detectBusy(doc, win, baseline);
      const curAsstSig = assistantSignature(doc);
      const asstChanged = Boolean(curAsstSig && curAsstSig !== state.lastAssistantSig);
      const domMutated = mutSeq !== state.lastMutSeq;
      if (busy || asstChanged || domMutated) {
        state.lastActivityAt = t;
        state.idleSince = 0;
      }
      state.lastAssistantSig = curAsstSig;
      state.lastMutSeq = mutSeq;

      // Проверка появления нового пользовательского сообщения после старта
      const users = getUserMessages(doc);
      const lastUser = users[users.length - 1] || null;
      const lastUserId = getMessageId(lastUser);
      const newUserAppeared = Boolean(
        lastUserId && lastUserId !== baseline.lastUserId && !(baseline.userIds || []).includes(lastUserId),
      );
      if (newUserAppeared) {
        if (!state.sawUserMessage) {
          state.sawUserMessage = true;
          state.unansweredSince = t;
          state.waitingSince = t;
        }
        state.lastActivityAt = t;
        if (baseline) {
          baseline.lastUserId = lastUserId;
          if (!Array.isArray(baseline.userIds)) baseline.userIds = [];
          if (!baseline.userIds.includes(lastUserId)) baseline.userIds.push(lastUserId);
        }
        saveSession();
      }

      const assistants = getAssistantMessages(doc);
      const lastAsst = assistants[assistants.length - 1] || null;
      const lastAsstId = getMessageId(lastAsst);
      const newAsstAppeared = Boolean(lastAsstId && !(baseline.msgIds || []).includes(lastAsstId));

      // ─── Фаза 1: Ожидание начала работы ───────────────────────────────────
      if (state.phase === "waiting") {
        const allMsgs = getAllMessages(doc);
        const lastMsg = allMsgs[allMsgs.length - 1] || null;
        const lastIsUserNow = Boolean(lastMsg && isUserMessageNode(lastMsg));
        const lastAsstEndedNow = Boolean(lastAsst && isReplyEnded(lastAsst, doc, win, null));
        const suspiciousGhostStop = Boolean(busy && lastAsstEndedNow && !lastIsUserNow && !busy.slot);

        if (busy && suspiciousGhostStop) {
          if (!state.busyCandidateSince) state.busyCandidateSince = t;
          if (t - state.busyCandidateSince >= 1200) {
            state.phase = "working";
            state.sawWorking = true;
            if (!state.workSeenAt) state.workSeenAt = t;
            state.lastActivityAt = t;
            state.idleSince = 0;
            state.busyCandidateSince = 0;
            state.statusText = `Агент работает (${busy.label})`;
            adjustPollInterval();
            saveSession();
            emit();
            return;
          }
        } else if (busy || newAsstAppeared || asstChanged) {
          state.busyCandidateSince = 0;
          state.phase = "working";
          state.sawWorking = true;
          if (!state.workSeenAt) state.workSeenAt = t;
          state.lastActivityAt = t;
          state.idleSince = 0;
          state.statusText = busy ? `Агент работает (${busy.label})` : "Агент отвечает…";
          adjustPollInterval();
          saveSession();
          emit();
          return;
        } else {
          state.busyCandidateSince = 0;
        }

        // Новая ошибка Arena, появившаяся уже ПОСЛЕ нажатия «Старт» (или на текущем неотвеченном сообщении)
        const err = detectArenaError(doc, win);
        if (err && (err.key !== baseline.hadError || state.sawUserMessage) && t - state.waitingSince >= config.flickerGuardMs) {
          triggerAlert("error", err.text);
          return;
        }

        // Если пользователь отправил сообщение вручную и оно висит без ответа 60 секунд
        if (state.sawUserMessage && state.unansweredSince && t - state.unansweredSince >= config.unansweredUserWaitMs) {
          triggerAlert("unanswered", "");
          return;
        }

        state.statusText = state.sawUserMessage
          ? "Сообщение в чате — жду ответа агента…"
          : "Жду запуска агента…";
        emit();
        return;
      }

      // ─── Фаза 2: Агент работает — ждём завершения ─────────────────────────
      if (state.phase === "working") {
        if (busy) {
          state.idleSince = 0;
          state.statusText = `Агент работает (${busy.label})`;
          emit();
          return;
        }

        if (!state.idleSince) state.idleSince = t;
        const idleMs = t - state.idleSince;
        const quietMs = t - state.lastActivityAt;

        // А. Проверки ненормальной остановки (лимит инструментов, вопрос, ошибка, капча)
        const toolLimit = detectToolCallLimit(doc, win);
        if (toolLimit && toolLimit.key !== baseline.hadToolLimit && idleMs >= config.flickerGuardMs) {
          triggerAlert("tool_limit", toolLimit.text);
          return;
        }

        const poll = detectAgentPoll(doc, win);
        if (poll && poll.key !== baseline.hadPoll && idleMs >= config.flickerGuardMs) {
          triggerAlert("question", poll.text);
          return;
        }

        const err = detectArenaError(doc, win);
        if (err && err.key !== baseline.hadError && idleMs >= config.flickerGuardMs) {
          triggerAlert("error", err.text);
          return;
        }

        const captcha = detectCaptchaChallenge(doc, win);
        if (captcha && captcha.key !== baseline.hadCaptcha && idleMs >= config.flickerGuardMs) {
          triggerAlert("captcha", captcha.text);
          return;
        }

        // Б. Проверки штатного завершения работы
        const plaque = findCompletionPlaque(doc, win);
        const freshPlaque = Boolean(
          plaque && (!baseline.hadPlaque || (baseline.plaqueKey && elementSignature(plaque) !== baseline.plaqueKey)),
        );
        const freshAssistant = Boolean(newAsstAppeared || asstChanged);
        const endedReply = Boolean(
          lastAsst &&
          freshAssistant &&
          isReplyEnded(lastAsst, doc, win, baseline),
        );

        // 1) Точный признак Arena (Response ended / data-latest-assistant-response-bottom / плашка)
        if ((freshPlaque || endedReply) && quietMs >= config.explicitSettleMs) {
          triggerAlert("done", "");
          return;
        }

        // 2) Запасной признак: Stop исчез и в чате полная тишина >= 5 секунд
        if (state.sawWorking && idleMs >= config.idleSettleMs && quietMs >= config.idleSettleMs) {
          triggerAlert("done", "");
          return;
        }

        state.statusText = "Проверяю завершение…";
        emit();
      }
    }

    function nudgeMutation() {
      mutSeq += 1;
      if (!state.active) return;
      if (mutDebounce) clearTimeout(mutDebounce);
      mutDebounce = setTimeout(() => tick(), config.mutationDebounceMs);
    }

    return {
      getState: () => ({ ...state }),
      start: startMonitoring,
      stop: stopManual,
      tick,
      nudgeMutation,
      destroy: stopWatchers,
    };
  }

  // ─── Минималистичный сворачиваемый виджет (Shadow DOM) ──────────────────────
  const WIDGET_CSS = `
    :host {
      all: initial;
      position: fixed;
      right: 14px;
      bottom: 84px;
      z-index: 2147483000;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      font-size: 12px;
      line-height: 1.3;
      color: #e5e7eb;
      -webkit-font-smoothing: antialiased;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .card {
      background: rgba(18, 20, 26, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.13);
      border-radius: 10px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
      backdrop-filter: blur(8px);
      overflow: hidden;
      user-select: none;
      transition: border-color 0.25s ease, box-shadow 0.25s ease;
    }
    .card.tone-ok {
      border-color: rgba(34, 197, 94, 0.65);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 0 0 2px rgba(34, 197, 94, 0.25);
    }
    .card.tone-warn {
      border-color: rgba(245, 158, 11, 0.65);
    }
    .card.tone-error {
      border-color: rgba(239, 68, 68, 0.7);
    }
    .row-top {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      white-space: nowrap;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #64748b;
      flex: 0 0 auto;
    }
    .dot.waiting { background: #f59e0b; animation: aim-pulse 1.2s infinite; }
    .dot.working { background: #22c55e; animation: aim-pulse 1.2s infinite; }
    .dot.ok { background: #22c55e; }
    .dot.warn { background: #f59e0b; }
    .dot.error { background: #ef4444; }
    .title {
      font-weight: 600;
      font-size: 11.5px;
      color: #f3f4f6;
      letter-spacing: -0.01em;
    }
    .ver {
      font-size: 10px;
      color: #64748b;
    }
    .spacer { flex: 1; }
    .ibtn {
      background: transparent;
      border: 1px solid transparent;
      color: #9ca3af;
      cursor: pointer;
      border-radius: 6px;
      padding: 2px 5px;
      font-size: 11px;
      line-height: 1.2;
      transition: background 0.15s, color 0.15s, border-color 0.15s;
    }
    .ibtn:hover {
      background: rgba(255, 255, 255, 0.09);
      color: #f9fafb;
    }
    .ibtn.active {
      background: rgba(255, 255, 255, 0.12);
      color: #f9fafb;
      border-color: rgba(255, 255, 255, 0.16);
    }
    .ibtn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .body {
      padding: 0 8px 8px;
      width: 214px;
    }
    .actions {
      display: flex;
      gap: 6px;
    }
    .btn {
      flex: 1;
      border: 1px solid transparent;
      border-radius: 7px;
      padding: 5px 8px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      transition: background 0.15s, opacity 0.15s, transform 0.08s;
    }
    .btn:active:not(:disabled) { transform: scale(0.98); }
    .btn:disabled { opacity: 0.36; cursor: not-allowed; }
    .btn-start {
      background: #16a34a;
      color: #ffffff;
    }
    .btn-start:hover:not(:disabled) { background: #22c55e; }
    .btn-stop {
      background: rgba(255, 255, 255, 0.07);
      color: #d1d5db;
      border-color: rgba(255, 255, 255, 0.12);
    }
    .btn-stop.active {
      background: #dc2626;
      color: #ffffff;
      border-color: transparent;
    }
    .btn-stop.active:hover:not(:disabled) { background: #ef4444; }
    .status-line {
      margin-top: 6px;
      font-size: 10.5px;
      color: #9ca3af;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .status-line.ok { color: #4ade80; }
    .status-line.warn { color: #fbbf24; }
    .status-line.error { color: #f87171; }
    .settings {
      margin-top: 7px;
      padding-top: 7px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 11px;
    }
    .settings.hidden { display: none; }
    .field {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .field label {
      font-size: 10px;
      color: #9ca3af;
    }
    .field input[type="text"] {
      width: 100%;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 6px;
      padding: 4px 6px;
      color: #f3f4f6;
      font-size: 11px;
      outline: none;
      user-select: text;
    }
    .field input[type="text"]:focus {
      border-color: #38bdf8;
    }
    .checks {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #d1d5db;
    }
    .checks label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      font-size: 11px;
    }
    .checks input { accent-color: #22c55e; cursor: pointer; }
    .test-push {
      background: rgba(56, 189, 248, 0.14);
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.28);
      border-radius: 6px;
      padding: 4px 7px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .test-push:hover:not(:disabled) { background: rgba(56, 189, 248, 0.24); }
    .test-push:disabled { opacity: 0.5; cursor: default; }
    /* Свёрнутый минималистичный режим */
    .card.collapsed .body { display: none; }
    .card.collapsed .ver { display: none; }
    .card.collapsed .title { font-variant-numeric: tabular-nums; font-size: 11px; }
    .card.collapsed .row-top { padding: 4px 7px; gap: 5px; }
    .mini-btn {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #e5e7eb;
      border-radius: 5px;
      padding: 2px 6px;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      line-height: 1.2;
    }
    .mini-btn:hover { background: rgba(255, 255, 255, 0.16); }
    .mini-btn.start { color: #4ade80; }
    .mini-btn.stop { background: #dc2626; color: #fff; border-color: transparent; }
    .mini-btn.stop:hover { background: #ef4444; }
    .card:not(.collapsed) .mini-btn { display: none; }
    .card.collapsed .hide-collapsed { display: none; }
    @keyframes aim-pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }
  `;

  function mountWidget({ config, sound, getEngine }) {
    if (!document.body) return null;
    let host = document.getElementById(WIDGET_ID);
    if (!host) {
      host = document.createElement("div");
      host.id = WIDGET_ID;
      document.body.appendChild(host);
    }
    const root = host.shadowRoot || host.attachShadow({ mode: "open" });
    root.innerHTML = "";

    const styleEl = document.createElement("style");
    styleEl.textContent = WIDGET_CSS;
    root.appendChild(styleEl);

    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="card" part="card">
        <div class="row-top">
          <span class="dot" id="dot"></span>
          <span class="title" id="title">AI Monitor</span>
          <span class="ver" title="Версия скрипта">v${SCRIPT_VERSION}</span>
          <span class="spacer"></span>
          <button class="mini-btn start" id="miniStart" title="Начать мониторинг">▶</button>
          <button class="mini-btn stop" id="miniStop" title="Остановить мониторинг" style="display:none">■</button>
          <button class="ibtn hide-collapsed" id="btnSoundTest" title="Проверить звук на ПК">🔔</button>
          <button class="ibtn hide-collapsed" id="btnSettings" title="Настройки уведомлений">⚙</button>
          <button class="ibtn" id="btnCollapse" title="Свернуть виджет" aria-label="Свернуть виджет">▴</button>
        </div>
        <div class="body">
          <div class="actions">
            <button class="btn btn-start" id="btnStart" title="Начать следить, когда ИИ закончит работу">▶ Старт</button>
            <button class="btn btn-stop" id="btnStop" title="Остановить мониторинг вручную" disabled>■ Стоп</button>
          </div>
          <div class="status-line" id="statusLine" style="display:none"></div>
          <div class="settings hidden" id="settingsBox">
            <div class="field">
              <label for="inpTopic">Топик ntfy.sh</label>
              <input type="text" id="inpTopic" spellcheck="false" autocomplete="off" />
            </div>
            <div class="checks">
              <label><input type="checkbox" id="chkSound" /> Звук на ПК</label>
              <label><input type="checkbox" id="chkPush" /> Пуш ntfy</label>
            </div>
            <button class="test-push" id="btnTestPush">📲 Тест пуша на телефон</button>
          </div>
        </div>
      </div>
    `;
    root.appendChild(wrap);

    const el = (id) => root.getElementById(id);
    const card = wrap.querySelector(".card");
    const dot = el("dot");
    const title = el("title");
    const btnStart = el("btnStart");
    const btnStop = el("btnStop");
    const miniStart = el("miniStart");
    const miniStop = el("miniStop");
    const btnSoundTest = el("btnSoundTest");
    const btnSettings = el("btnSettings");
    const btnCollapse = el("btnCollapse");
    const statusLine = el("statusLine");
    const settingsBox = el("settingsBox");
    const inpTopic = el("inpTopic");
    const chkSound = el("chkSound");
    const chkPush = el("chkPush");
    const btnTestPush = el("btnTestPush");

    let collapsed = Boolean(config.getCollapsed());
    let settingsOpen = false;
    let liveStatusOverride = "";
    let liveStatusTone = "";

    inpTopic.value = config.getTopic();
    chkSound.checked = config.getSoundEnabled();
    chkPush.checked = config.getPushEnabled();

    function paintCollapse() {
      card.classList.toggle("collapsed", collapsed);
      btnCollapse.textContent = collapsed ? "▾" : "▴";
      btnCollapse.title = collapsed ? "Развернуть виджет" : "Свернуть виджет";
      btnCollapse.setAttribute("aria-label", collapsed ? "Развернуть виджет" : "Свернуть виджет");
    }

    function render(st) {
      dot.className = "dot";
      card.className = "card" + (collapsed ? " collapsed" : "");
      btnStart.disabled = st.active;
      miniStart.style.display = st.active ? "none" : "";
      btnStop.disabled = !st.active;
      btnStop.classList.toggle("active", st.active);
      miniStop.style.display = st.active ? "" : "none";

      let lineText = "";
      let lineTone = "";
      let titleText = "AI Monitor";

      if (st.active) {
        const elapsed = formatDuration(st.elapsedMs != null ? st.elapsedMs : Date.now() - st.startedAt);
        if (st.phase === "working") {
          dot.classList.add("working");
          titleText = `Работает ${elapsed}`;
          lineText = st.statusText || "Слежу за агентом…";
        } else {
          dot.classList.add("waiting");
          titleText = st.sawUserMessage ? `Жду ответ ${elapsed}` : "Жду агента…";
          lineText = st.statusText || "Жду запуска агента…";
        }
      } else if (st.lastOutcome) {
        const out = st.lastOutcome;
        if (out.tone) {
          dot.classList.add(out.tone);
          if (out.tone !== "muted") card.classList.add(`tone-${out.tone}`);
        }
        if (out.kind === "done") {
          titleText = `✓ ${out.badge}`;
        } else if (out.kind === "stopped") {
          titleText = "AI Monitor";
        } else {
          titleText = out.badge || "AI Monitor";
        }
        lineText = out.detail || out.badge || "";
        lineTone = out.tone === "ok" ? "ok" : out.tone === "warn" ? "warn" : out.tone === "error" ? "error" : "";
      }

      if (liveStatusOverride) {
        lineText = liveStatusOverride;
        lineTone = liveStatusTone;
      }

      title.textContent = titleText;
      title.title = lineText ? `${titleText} — ${lineText}` : titleText;

      if (lineText) {
        statusLine.style.display = "";
        statusLine.textContent = lineText;
        statusLine.title = lineText;
        statusLine.className = "status-line" + (lineTone ? ` ${lineTone}` : "");
      } else {
        statusLine.style.display = "none";
      }
    }

    function setNotice(text, tone = "") {
      liveStatusOverride = text;
      liveStatusTone = tone;
      render(getEngine().getState());
      setTimeout(() => {
        if (liveStatusOverride === text) {
          liveStatusOverride = "";
          liveStatusTone = "";
          render(getEngine().getState());
        }
      }, 4000);
    }

    function doStart() {
      liveStatusOverride = "";
      sound.unlock();
      getEngine().start();
    }

    function doStop() {
      liveStatusOverride = "";
      getEngine().stop("Остановлено вручную");
    }

    btnStart.addEventListener("click", doStart);
    miniStart.addEventListener("click", doStart);
    btnStop.addEventListener("click", doStop);
    miniStop.addEventListener("click", doStop);

    btnCollapse.addEventListener("click", () => {
      collapsed = !collapsed;
      config.setCollapsed(collapsed);
      paintCollapse();
      render(getEngine().getState());
    });

    btnSoundTest.addEventListener("click", async () => {
      sound.unlock();
      const res = await sound.play();
      setNotice(res.ok ? "🔔 Звук проигран" : "⚠ Не удалось воспроизвести звук", res.ok ? "ok" : "error");
    });

    btnSettings.addEventListener("click", () => {
      settingsOpen = !settingsOpen;
      settingsBox.classList.toggle("hidden", !settingsOpen);
      btnSettings.classList.toggle("active", settingsOpen);
    });

    const commitTopic = () => {
      const normalized = normalizeNtfyTopic(inpTopic.value) || DEFAULT_NTFY_TOPIC;
      inpTopic.value = normalized;
      config.setTopic(normalized);
      setNotice(`Топик сохранён: ${normalized}`, "ok");
    };
    inpTopic.addEventListener("change", commitTopic);
    inpTopic.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        inpTopic.blur();
        commitTopic();
      }
    });

    chkSound.addEventListener("change", () => {
      config.setSoundEnabled(chkSound.checked);
    });

    chkPush.addEventListener("change", () => {
      config.setPushEnabled(chkPush.checked);
    });

    btnTestPush.addEventListener("click", async () => {
      btnTestPush.disabled = true;
      setNotice("Отправляю тестовый пуш…", "");
      try {
        const res = await sendNtfyPush({
          topic: config.getTopic(),
          title: "🔔 Arena AI Monitor: тест пуша",
          message: `Громкий пуш работает! Топик: ${config.getTopic()}`,
          priority: 5,
          tags: ["rotating_light", "bell"],
          clickUrl: typeof location !== "undefined" ? location.href : "",
        });
        setNotice(`✓ Тест пуша отправлен (${res.status})`, "ok");
      } catch (e) {
        setNotice(`⚠ Ошибка пуша: ${(e && e.message) || "сбой"}`, "error");
      } finally {
        setTimeout(() => {
          btnTestPush.disabled = false;
        }, 2000);
      }
    });

    paintCollapse();
    return { render, setNotice };
  }

  // ─── Запуск ─────────────────────────────────────────────────────────────────
  function boot() {
    const config = {
      getCollapsed: () => Boolean(storeGet(STORAGE_KEYS.collapsed, false)),
      setCollapsed: (v) => storeSet(STORAGE_KEYS.collapsed, Boolean(v)),
      getTopic: () => normalizeNtfyTopic(storeGet(STORAGE_KEYS.ntfyTopic, DEFAULT_NTFY_TOPIC)) || DEFAULT_NTFY_TOPIC,
      setTopic: (v) => storeSet(STORAGE_KEYS.ntfyTopic, normalizeNtfyTopic(v) || DEFAULT_NTFY_TOPIC),
      getSoundEnabled: () => Boolean(storeGet(STORAGE_KEYS.soundEnabled, true)),
      setSoundEnabled: (v) => storeSet(STORAGE_KEYS.soundEnabled, Boolean(v)),
      getPushEnabled: () => Boolean(storeGet(STORAGE_KEYS.pushEnabled, true)),
      setPushEnabled: (v) => storeSet(STORAGE_KEYS.pushEnabled, Boolean(v)),
      getCustomSoundUrl: () => String(storeGet(STORAGE_KEYS.customSoundUrl, "") || ""),
    };

    const sound = createSoundPlayer(() => config.getCustomSoundUrl());
    let widget = null;

    const handleAlert = async ({ content, clickUrl }) => {
      const results = await Promise.allSettled([
        config.getSoundEnabled() ? sound.play() : Promise.resolve({ ok: false, skipped: true }),
        config.getPushEnabled()
          ? sendNtfyPush({
              topic: config.getTopic(),
              title: content.title,
              message: content.message,
              priority: 5,
              tags: content.tags,
              clickUrl,
            })
          : Promise.resolve({ ok: false, skipped: true }),
      ]);
      const soundRes = results[0].status === "fulfilled" ? results[0].value : { ok: false };
      const pushRes = results[1].status === "fulfilled" ? results[1].value : null;
      const pushErr = results[1].status === "rejected" ? results[1].reason : null;
      return {
        soundOk: Boolean(soundRes && soundRes.ok),
        pushOk: Boolean(pushRes && pushRes.ok),
        pushSkipped: Boolean(pushRes && pushRes.skipped),
        pushError: pushErr ? (pushErr.message || String(pushErr)) : "",
      };
    };

    const engine = createMonitorEngine({
      doc: document,
      win: window,
      config: CFG,
      sound,
      onStateChange: (st) => {
        if (widget) widget.render(st);
      },
      onAlert: handleAlert,
    });

    widget = mountWidget({ config, sound, getEngine: () => engine });
    if (widget) widget.render(engine.getState());

    // Восстановление активного мониторинга после перезагрузки страницы (F5)
    const saved = sessionRead();
    if (saved && saved.active && Date.now() - Number(saved.startedAt || 0) < CFG.maxSessionAgeMs) {
      const curPath = location.pathname;
      if (saved.path === curPath || (saved.path === "/" && /^\/(?:agent|chat)\//.test(curPath))) {
        engine.start({ resumed: true, saved });
      } else {
        sessionWrite(null);
      }
    }

    // Мгновенная проверка при возврате на вкладку / фокус / восстановление сети
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (!document.getElementById(WIDGET_ID)) {
          widget = mountWidget({ config, sound, getEngine: () => engine });
          if (widget) widget.render(engine.getState());
        }
        engine.tick();
      }
    });
    window.addEventListener("focus", () => engine.tick());
    window.addEventListener("online", () => engine.tick());

    // Удобная отладка в консоли (не мешает странице Arena)
    try {
      Object.defineProperty(window, "__aim", {
        configurable: true,
        value: {
          version: SCRIPT_VERSION,
          state: () => engine.getState(),
          start: () => engine.start(),
          stop: () => engine.stop(),
          tick: () => engine.tick(),
        },
      });
    } catch {
      /* ignore */
    }
  }

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }

  // Экспорт для юнит-тестов в Node.js (в браузере не срабатывает)
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      CFG,
      DEFAULT_NTFY_TOPIC,
      EMBEDDED_SOUND_DATA_URI,
      isArenaHost,
      formatDuration,
      normalizeNtfyTopic,
      buildNtfyPayload,
      sendNtfyPush,
      buildAlertContent,
      detectBusy,
      detectToolCallLimit,
      detectAgentPoll,
      detectArenaError,
      detectCaptchaChallenge,
      findCompletionPlaque,
      isReplyEnded,
      isArenaPageReady,
      captureBaseline,
      createMonitorEngine,
    };
  }
})();
