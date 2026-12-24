// ==UserScript==
// @name         Arena AI Monitor
// @namespace    https://github.com/Creative36711/ai-monitor
// @version      1.2.0
// @description  Лёгкий мониторинг завершения работы ИИ на arena.ai: зацикленный сигнал таймера с настройкой громкости на устройстве и громкий пуш на телефон через ntfy.sh.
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
    (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) || "1.2.0";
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
    soundVolume: "aim-sound-volume",
    pushEnabled: "aim-push-enabled",
    customSoundUrl: "aim-custom-sound-url",
  };
  const SESSION_KEY = "aim-active-session-v1";

  // Встроенный звук-сигнал «таймера» (CC0-1.0, синтезирован tools/gen-alarm-mp3.py,
  // три писка + пауза, MP3 64kbps mono, в скрипте крутится в loop до выключения).
  const EMBEDDED_SOUND_DATA_URI = "data:audio/mpeg;base64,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9uW+/rmc23QwBAYuVlF7+H//////4qNNVMVQUJj0V/z/////3q0JAsBDTBRSu1vn///+vwgtihgM//OCxP9I09aGPZnoAwqLADYp+/3///////////whq3Tdx/H8f//////9yYtFKl1cxWogMCAUCgQCAUCAQBgIC/jGjO+HhAz+8DDiGADGYPMDIOqj8DH2aQDHGGsDCsJL8LJhHYpQpf4uYUKOSO0Ul/4ekK3EEQUACBg5CABgeEqAABP//EWJ8TcI+E8kNJYgRNf//mZ5RFhPIhKK1AwAARAwCAXCwgCoBRHI3v///8vKWpSRiYsTRPC4QDQGBZMKDE8f/+VFB9VMQU1FNC4wVVX/84LEnyVKmnZfk7ACVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAHAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OAxDwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zgsQ7AAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OCxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/84LEOwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ==";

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

  // ─── Звук на устройстве (MP3-сигнал «таймера» + Web Audio fallback) ─────────
  // Завершение работы ИИ — не одиночный «динь», а зацикленный сигнал таймера:
  // он крутится в loop, пока пользователь сам не выключит его (кнопка 🔕
  // в виджете, снятие галочки «Звук на ПК» или новый запуск мониторинга).
  function createSoundPlayer(getCustomUrl, getVolume) {
    let audioCtx = null;
    let primedAudio = null;
    let primedSrc = "";
    let alarmAudio = null;
    let alarmTimer = null;
    let alarmNodes = null;
    let alarmMaster = null;
    let alarmActive = false;
    let alarmVia = "";
    // Цикл встроенного сигнала (см. tools/gen-alarm-mp3.py):
    // 3 писка × 280 мс, пауза 140 мс между ними и 500 мс после группы = 1620 мс.
    const ALARM_CYCLE_MS = 1620;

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

    // Текущая громкость 0..1 из настройки «Громкость звука» (по умолчанию 100%).
    function currentVolume() {
      try {
        const v = typeof getVolume === "function" ? Number(getVolume()) : 1;
        if (!Number.isFinite(v)) return 1;
        return Math.min(1, Math.max(0, v));
      } catch {
        return 1;
      }
    }

    // Мгновенно применяет новую громкость к уже крутящемуся сигналу.
    function setVolume(v) {
      const n = Number(v);
      const val = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : currentVolume();
      if (alarmAudio) {
        try {
          alarmAudio.volume = val;
        } catch {
          /* ignore */
        }
      }
      if (alarmMaster) {
        try {
          alarmMaster.gain.value = val;
        } catch {
          /* ignore */
        }
      }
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
          const el = new Audio(currentSrc());
          primedAudio = el;
          primedSrc = currentSrc();
          el.volume = currentVolume();
          el.preload = "auto";
          el.muted = true;
          const p = el.play();
          if (p && typeof p.then === "function") {
            p.then(() => {
              try {
                // Звук перехвачен (play/startAlarm уже сняли mute) — не гасим его.
                if (el.muted) {
                  el.pause();
                  el.currentTime = 0;
                  el.muted = false;
                }
              } catch {
                /* ignore */
              }
            }).catch(() => {
              try {
                if (el.muted) el.muted = false;
              } catch {
                /* ignore */
              }
            });
          } else {
            try {
              el.pause();
              el.muted = false;
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* ignore */
      }
    }

    // ── Зацикленный сигнал таймера ────────────────────────────────────────────
    function stopWebAudioAlarm() {
      if (alarmTimer) {
        clearInterval(alarmTimer);
        alarmTimer = null;
      }
      if (alarmNodes) {
        for (const node of alarmNodes) {
          try {
            node.stop(0);
          } catch {
            /* уже остановлен */
          }
        }
        alarmNodes.clear();
        alarmNodes = null;
      }
      if (alarmMaster) {
        try {
          alarmMaster.disconnect();
        } catch {
          /* ignore */
        }
        alarmMaster = null;
      }
    }

    function scheduleWebAudioAlarmCycle() {
      try {
        const ctx = getAudioCtx();
        if (!ctx) return false;
        if (!alarmNodes) alarmNodes = new Set();
        const t0 = ctx.currentTime + 0.02;
        const freq = 1046.5; // C6 — тон встроенного сигнала
        const partials = [1, 3, 5, 7]; // «квадратная» волна из нечётных гармоник
        for (let b = 0; b < 3; b++) {
          const at = t0 + b * 0.42; // писк 280 мс + пауза 140 мс
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.linearRampToValueAtTime(0.5, at + 0.006);
          gain.gain.setValueAtTime(0.5, at + 0.268);
          gain.gain.linearRampToValueAtTime(0.0001, at + 0.28);
          gain.connect(alarmMaster || ctx.destination);
          for (const m of partials) {
            const osc = ctx.createOscillator();
            osc.type = "sine";
            osc.frequency.value = freq * m;
            const og = ctx.createGain();
            og.gain.value = 1 / m;
            osc.connect(og);
            og.connect(gain);
            osc.start(at);
            osc.stop(at + 0.3);
            alarmNodes.add(osc);
            osc.onended = () => alarmNodes.delete(osc);
          }
        }
        return true;
      } catch {
        return false;
      }
    }

    function startWebAudioAlarmLoop() {
      stopWebAudioAlarm();
      const ctx = getAudioCtx();
      if (!ctx) return false;
      const begin = () => {
        if (!alarmActive || alarmVia !== "webaudio") return;
        // Общий gain-узел: громкость меняется на лету через setVolume()
        alarmMaster = ctx.createGain();
        alarmMaster.gain.value = currentVolume();
        alarmMaster.connect(ctx.destination);
        if (!scheduleWebAudioAlarmCycle()) {
          try {
            alarmMaster.disconnect();
          } catch {
            /* ignore */
          }
          alarmMaster = null;
          return;
        }
        alarmTimer = setInterval(() => {
          if (!alarmActive || alarmVia !== "webaudio") {
            stopWebAudioAlarm();
            return;
          }
          scheduleWebAudioAlarmCycle();
        }, ALARM_CYCLE_MS);
        if (alarmTimer && typeof alarmTimer.unref === "function") alarmTimer.unref();
      };
      if (ctx.state === "suspended") ctx.resume().then(begin).catch(() => {});
      else begin();
      return true;
    }

    // Старт зацикленного сигнала: крутится, пока не вызван stopAlarm().
    async function startAlarm() {
      stopAlarm();
      const src = currentSrc();
      alarmActive = true;
      alarmVia = "audio";
      if (typeof Audio === "function") {
        try {
          const audio = primedAudio && primedSrc === src ? primedAudio : new Audio(src);
          try {
            audio.currentTime = 0;
          } catch {
            /* ignore */
          }
          audio.loop = true;
          audio.volume = currentVolume();
          audio.muted = false;
          audio.onerror = () => {
            // Файл не воспроизвёлся — пробуем Web Audio-цикл.
            if (alarmActive && alarmAudio === audio) {
              alarmAudio = null;
              alarmVia = "webaudio";
              startWebAudioAlarmLoop();
            }
          };
          alarmAudio = audio;
          await audio.play();
          return { ok: true, via: "audio" };
        } catch {
          alarmAudio = null;
        }
      }
      alarmVia = "webaudio";
      if (startWebAudioAlarmLoop()) return { ok: true, via: "webaudio" };
      alarmActive = false;
      alarmVia = "";
      return { ok: false, via: "none" };
    }

    function stopAlarm() {
      alarmActive = false;
      alarmVia = "";
      const audio = alarmAudio;
      alarmAudio = null;
      if (audio) {
        audio.onerror = null;
        try {
          audio.loop = false;
        } catch {
          /* ignore */
        }
        try {
          audio.pause();
        } catch {
          /* ignore */
        }
        try {
          audio.currentTime = 0;
        } catch {
          /* ignore */
        }
      }
      stopWebAudioAlarm();
    }

    function isAlarmActive() {
      return alarmActive;
    }

    return { unlock, startAlarm, stopAlarm, isAlarmActive, setVolume };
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
                state.lastOutcome.detail = res.soundOk
                  ? "🔔 Звук крутится + пуш отправлены"
                  : "⚠ Звук не запустился, пуш отправлен";
                state.lastOutcome.pushStatus = "ok";
              } else if (res && res.pushSkipped) {
                state.lastOutcome.detail = res.soundOk
                  ? "🔔 Звук крутится (пуш выключен)"
                  : "⚠ Не удалось воспроизвести звук";
                state.lastOutcome.pushStatus = "skipped";
              } else {
                const soundNote = res && res.soundOk ? " · 🔔 звук крутится" : "";
                state.lastOutcome.detail = `⚠ Пуш не ушёл: ${(res && res.pushError) || "ошибка"}${soundNote}`;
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
      if (!resumed && sound) {
        // Новый запуск гасит зацикленный сигнал прошлого завершения и
        // «прогревает» аудио внутри пользовательского клика (автоплей).
        if (typeof sound.stopAlarm === "function") sound.stopAlarm();
        if (typeof sound.unlock === "function") sound.unlock();
      }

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
    /* Зацикленный сигнал таймера: виджет «звенит», пока звук не выключат */
    .card.ringing {
      border-color: rgba(245, 158, 11, 0.85);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 0 0 3px rgba(245, 158, 11, 0.4);
      animation: aim-ring 1s ease-in-out infinite;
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
    .ibtn.alarm {
      background: rgba(245, 158, 11, 0.2);
      color: #fbbf24;
      border-color: rgba(245, 158, 11, 0.55);
      animation: aim-ring-btn 1s ease-in-out infinite;
    }
    .ibtn.alarm:hover {
      background: rgba(245, 158, 11, 0.32);
      color: #fcd34d;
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
    .field label b {
      color: #f3f4f6;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .field input[type="range"] {
      width: 100%;
      accent-color: #22c55e;
      cursor: pointer;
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
    /* Кнопка выключения звука видна даже в свёрнутом виде, пока сигнал крутится */
    .card.collapsed .ibtn.alarm { display: inline-flex; }
    @keyframes aim-pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }
    @keyframes aim-ring {
      0%, 100% { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 0 0 2px rgba(245, 158, 11, 0.3); }
      50% { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 0 0 6px rgba(245, 158, 11, 0.55); }
    }
    @keyframes aim-ring-btn {
      0%, 100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.5); }
      50% { box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.45); }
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
            <div class="field">
              <label for="rngVolume">Громкость звука <b id="volVal">100%</b></label>
              <input type="range" id="rngVolume" min="0" max="100" step="1" aria-label="Громкость звука в процентах" />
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
    const rngVolume = el("rngVolume");
    const volVal = el("volVal");
    const btnTestPush = el("btnTestPush");

    let collapsed = Boolean(config.getCollapsed());
    let settingsOpen = false;
    let liveStatusOverride = "";
    let liveStatusTone = "";

    let volumePct = config.getSoundVolume();

    inpTopic.value = config.getTopic();
    chkSound.checked = config.getSoundEnabled();
    chkPush.checked = config.getPushEnabled();
    rngVolume.value = String(volumePct);
    volVal.textContent = `${volumePct}%`;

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

      // Зацикленный сигнал таймера: кнопка и карточка «звенят» до выключения
      const ringing = typeof sound.isAlarmActive === "function" && sound.isAlarmActive();
      card.classList.toggle("ringing", ringing);
      btnSoundTest.classList.toggle("alarm", ringing);
      btnSoundTest.textContent = ringing ? "🔕" : "🔔";
      btnSoundTest.title = ringing
        ? "Звук крутится — нажмите, чтобы выключить"
        : "Проверить звук на ПК";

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
      // unlock + гашение крутящегося сигнала выполняются внутри engine.start()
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
      const ringing = typeof sound.isAlarmActive === "function" && sound.isAlarmActive();
      if (ringing) {
        sound.stopAlarm();
        setNotice("🔕 Звук выключен", "");
        return;
      }
      const res = await sound.startAlarm();
      setNotice(
        res.ok ? "🔔 Звук крутится — нажмите, чтобы выключить" : "⚠ Не удалось воспроизвести звук",
        res.ok ? "ok" : "error",
      );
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
      // Выключение звука в настройках сразу гасит крутящийся сигнал
      if (!chkSound.checked && typeof sound.stopAlarm === "function") sound.stopAlarm();
    });

    chkPush.addEventListener("change", () => {
      config.setPushEnabled(chkPush.checked);
    });

    rngVolume.addEventListener("input", () => {
      volumePct = Math.min(100, Math.max(0, Math.round(Number(rngVolume.value) || 0)));
      volVal.textContent = `${volumePct}%`;
      config.setSoundVolume(volumePct);
      // Громкость применяется сразу — даже пока сигнал уже крутится
      if (typeof sound.setVolume === "function") sound.setVolume(volumePct / 100);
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
      getSoundVolume: () => {
        const v = Number(storeGet(STORAGE_KEYS.soundVolume, 100));
        return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 100;
      },
      setSoundVolume: (v) => {
        const n = Math.round(Number(v));
        storeSet(STORAGE_KEYS.soundVolume, Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100);
      },
      getPushEnabled: () => Boolean(storeGet(STORAGE_KEYS.pushEnabled, true)),
      setPushEnabled: (v) => storeSet(STORAGE_KEYS.pushEnabled, Boolean(v)),
      getCustomSoundUrl: () => String(storeGet(STORAGE_KEYS.customSoundUrl, "") || ""),
    };

    const sound = createSoundPlayer(() => config.getCustomSoundUrl(), () => config.getSoundVolume() / 100);
    let widget = null;

    const handleAlert = async ({ content, clickUrl }) => {
      const results = await Promise.allSettled([
        // Звук завершения крутится в цикле, пока пользователь не выключит его.
        config.getSoundEnabled() ? sound.startAlarm() : Promise.resolve({ ok: false, skipped: true }),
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
      createSoundPlayer,
      createMonitorEngine,
    };
  }
})();
