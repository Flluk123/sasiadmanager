// ==UserScript==
// @name         Dyktator manager – Margonem
// @namespace    moj-motyw-margonem
// @version      5.1.0
// @description  Ciemny motyw dla nowego interfejsu Margonem (wybór koloru, układ HUD) + dodatki: wołacz na kolosy, notyfikator legend, klepanie łupów z tytanów. Ustawienia w oknie gry (przycisk na pasku lub Alt+T).
// @match        https://*.margonem.pl/*
// @match        https://*.margonem.com/*
// @exclude      https://www.margonem.pl/*
// @exclude      https://forum.margonem.pl/*
// @exclude      https://www.margonem.com/*
// @exclude      https://forum.margonem.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      discord.com
// @connect      discordapp.com
// ==/UserScript==

(function () {
  'use strict';

  // Engine gry żyje w kontekście strony – w Tampermonkey dostajemy się do niego przez unsafeWindow.
  const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  /* ===================== USTAWIENIA ===================== */

  const STORAGE_KEY = 'mojMotyw.settings';
  const WIDGET_NAME = 'mmtheme';
  const WINDOW_NAME = 'MM_THEME_SETTINGS';

  const DEFAULTS = {
    enabled: true,
    accent: '#e0a33a',   // kolor akcentu: ramki, nagłówki, ozdoby
    bg: '#141416',       // kolor tła paneli
    opacity: 0.94,       // krycie okien (0.6 – 1)
    radius: 6,           // zaokrąglenie rogów (px)
    tintOrnaments: true, // przebarwianie ozdób gry na kolor akcentu
    lootlog: true,       // kolorowanie okien Lootloga
    hudLayout: 'classic',// 'classic' = HUD gry, 'card' = Karta postaci
  };

  const HUD_LAYOUTS = [
    { id: 'classic', name: 'Klasyczny', desc: 'Kula życia i paski gry na dole mapy' },
    { id: 'card',    name: 'Karta postaci', desc: 'Strój i paski Życie / Doświadczenie / Wyczerpanie nad statystykami' },
  ];

  const PRESETS = [
    { name: 'Złoto',    accent: '#e0a33a', bg: '#141416' },
    { name: 'Krew',     accent: '#d6343a', bg: '#150d0e' },
    { name: 'Lód',      accent: '#4fb6e8', bg: '#0d1218' },
    { name: 'Ametyst',  accent: '#a46cf0', bg: '#120e19' },
    { name: 'Szmaragd', accent: '#3fcf83', bg: '#0c1411' },
    { name: 'Róż',      accent: '#f06aa8', bg: '#170e14' },
    { name: 'Stal',     accent: '#9aa7b4', bg: '#121416' },
  ];

  /* Pamięć ustawień.
     Każdy świat Margonem to osobna domena (np. aldous.margonem.pl), a localStorage przeglądarki
     jest osobny dla każdej domeny – dlatego po przelogowaniu na postać z innego świata
     ustawienia (np. webhook) "znikały". Pamięć Tampermonkeya (GM_setValue) jest wspólna
     dla wszystkich światów i postaci. localStorage zostaje tylko jako kopia/zapas
     i do jednorazowego przeniesienia starych ustawień. */
  const store = {
    get(key) {
      try {
        if (typeof GM_getValue === 'function') {
          const v = GM_getValue(key);
          if (v !== undefined && v !== null) return typeof v === 'string' ? JSON.parse(v) : v;
        }
      } catch (e) { /* uszkodzony zapis – spróbujemy z localStorage */ }
      try {
        const s = localStorage.getItem(key);
        if (s) {
          // jednorazowe przeniesienie starych ustawień z tego świata do wspólnej pamięci
          try { if (typeof GM_setValue === 'function') GM_setValue(key, s); } catch (e) { /* ignore */ }
          return JSON.parse(s);
        }
      } catch (e) { /* brak */ }
      return null;
    },
    set(key, value) {
      try { if (typeof GM_setValue === 'function') GM_setValue(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* brak miejsca */ }
    },
    shared: () => typeof GM_setValue === 'function',
  };

  function loadSettings() {
    return Object.assign({}, DEFAULTS, store.get(STORAGE_KEY) || {});
  }
  function saveSettings() {
    store.set(STORAGE_KEY, settings);
  }
  let settings = loadSettings();

  /* ===================== KOLORY ===================== */

  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h, s, l };
  }

  // Filtr przebarwiający grafiki gry (złote/zielone ozdoby) na kolor akcentu:
  // sepia() daje odcień ok. 35°, potem obracamy go na odcień akcentu.
  function tintFilter(hex) {
    const { h, s, l } = hexToHsl(hex);
    const sat = (0.4 + s * 4.5).toFixed(2);
    const bri = (0.6 + l * 0.45).toFixed(2);
    return `grayscale(1) sepia(1) hue-rotate(${Math.round(h - 35)}deg) saturate(${sat}) brightness(${bri})`;
  }

  /* ===================== CSS MOTYWU ===================== */
  // Selektory sprawdzone na żywym nowym interfejsie (NI) Margonem.
  // Wszystko działa tylko, gdy <html> ma klasę .mm-on (przełącznik w ustawieniach).

  // ikona przycisku: salutujący ludzik w czapce (Dyktator manager)
  const SALUTE_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E"
    + "%3Cg fill='%23ece7dd'%3E"
    + "%3Cpath d='M6.3 5.2c.3-2.2 1.9-3.5 4-3.5s3.7 1.2 4.1 3.3l1.5.5-.2.9H5.1l-.2-.8z'/%3E"
    + "%3Ccircle cx='10.3' cy='8.2' r='2.5'/%3E"
    + "%3Cpath d='M6.3 11.6h8c1.1 0 1.9.8 1.9 1.9v4.4h-2v5.4h-2.5v-5.4h-.9v5.4H8.3v-5.4H4.4v-4.4c0-1.1.8-1.9 1.9-1.9z'/%3E"
    + "%3C/g%3E"
    + "%3Cpath d='M15.3 12.6l4.3-2.9-3.9-4.2' fill='none' stroke='%23ece7dd' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E"
    + "%3C/svg%3E";

  const THEME_CSS = `
  :root {
    --mm-accent: #e0a33a;
    --mm-bg: #141416;
    --mm-opacity: 0.94;
    --mm-radius: 6px;
    --mm-tint: none;

    --mm-panel: color-mix(in srgb, var(--mm-bg) calc(var(--mm-opacity) * 100%), transparent);
    --mm-bg-2: color-mix(in srgb, var(--mm-bg), white 6%);
    --mm-bg-3: color-mix(in srgb, var(--mm-bg), white 12%);
    --mm-border: color-mix(in srgb, var(--mm-accent) 60%, #000);
    --mm-border-soft: color-mix(in srgb, var(--mm-accent) 28%, transparent);
    --mm-glow: color-mix(in srgb, var(--mm-accent) 45%, transparent);
    --mm-text: #ece7dd;
    --mm-text-dim: #a59f95;
  }

  /* ========== Ikona przycisku motywu na pasku (działa też przy wyłączonym motywie) ========== */
  .widget-${WIDGET_NAME} .icon.${WIDGET_NAME} {
    background: url("${SALUTE_ICON}") center / 27px 27px no-repeat !important;
  }

  /* ========== Górny i dolny pasek (drewniane belki) ========== */
  html.mm-on .interface-layer > .positioner > .bg {
    background: linear-gradient(180deg, var(--mm-bg-2), var(--mm-bg)) !important;
  }
  html.mm-on .interface-layer > .top.positioner > .bg {
    box-shadow: inset 0 -1px 0 var(--mm-border), 0 1px 10px rgba(0,0,0,.6);
  }
  html.mm-on .interface-layer > .bottom.positioner > .bg {
    box-shadow: inset 0 1px 0 var(--mm-border), 0 -1px 10px rgba(0,0,0,.6);
  }

  /* ========== Kolumny boczne ========== */
  html.mm-on .interface-layer > .main-column {
    background: var(--mm-bg) !important;
  }
  html.mm-on .interface-layer > .left-column  { box-shadow: inset -1px 0 0 var(--mm-border); }
  html.mm-on .interface-layer > .right-column { box-shadow: inset 1px 0 0 var(--mm-border); }
  html.mm-on .main-column > .border,
  html.mm-on .extended-stats > .border {
    background: linear-gradient(90deg, var(--mm-bg), var(--mm-bg-2), var(--mm-bg)) !important;
    box-shadow: inset 1px 0 0 var(--mm-border-soft), inset -1px 0 0 var(--mm-border-soft);
  }
  html.mm-on .extended-stats { background-color: var(--mm-panel) !important; }

  /* ========== Ozdoby gry (HUD, kula życia, pasek EXP, rogi okien, ikony) ========== */
  html.mm-on.mm-tint .hud-container,
  html.mm-on.mm-tint .bottom-panel-graphic,
  html.mm-on.mm-tint .hp-indicator-wrapper .glass,
  html.mm-on.mm-tint .exp-progress .overlay,
  html.mm-on.mm-tint .pointer-exp-graphic,
  html.mm-on.mm-tint .pointer-ttl-graphic,
  html.mm-on.mm-tint .close-button-corner-decor,
  html.mm-on.mm-tint .header-label .left-decor,
  html.mm-on.mm-tint .header-label .right-decor,
  html.mm-on.mm-tint .interface-element-active-card-background-stretch,
  html.mm-on.mm-tint .interface-element-bag-eq-icon-background,
  html.mm-on.mm-tint .eq-cl,
  html.mm-on.mm-tint .c-slider__input,
  html.mm-on.mm-tint .c-checkbox__label::after {
    filter: var(--mm-tint);
  }
  html.mm-on .close-button-corner-decor .close-button { filter: none; }

  /* ========== Przyciski (na paskach i w oknach) – gradient w kolorze akcentu ========== */
  /* gra ma kolory green/violet/blue/red – wszystkie sprowadzamy do jednego stylu */
  html.mm-on .widget-button,
  html.mm-on .button {
    background: linear-gradient(to top,
      color-mix(in srgb, var(--mm-accent) 10%, var(--mm-bg)),
      color-mix(in srgb, var(--mm-accent) 42%, var(--mm-bg))) !important;
    border-color: var(--mm-border) !important;
    box-shadow: inset 0 0 0 1px var(--mm-border), inset 0 0 0 3px rgba(0,0,0,.85) !important;
    color: var(--mm-text) !important;
    transition: box-shadow .15s, filter .15s;
  }
  html.mm-on .widget-button { border-radius: calc(var(--mm-radius) * .7) !important; }
  html.mm-on .button { border-radius: calc(var(--mm-radius) * .6) !important; }
  /* wewnętrzna (zielona) poświata przycisku */
  html.mm-on .widget-button::before,
  html.mm-on .button::before {
    box-shadow: inset 0 0 1px 1px var(--mm-glow) !important;
  }
  html.mm-on .widget-button.window-is-open::before {
    background-color: color-mix(in srgb, var(--mm-accent) 18%, transparent) !important;
  }
  html.mm-on .widget-button:hover,
  html.mm-on .widget-button.window-is-open,
  html.mm-on .button:hover {
    filter: brightness(1.15);
    box-shadow: inset 0 0 0 1px var(--mm-accent), inset 0 0 0 3px rgba(0,0,0,.85), 0 0 8px var(--mm-glow) !important;
  }
  html.mm-on .widget-button.disabled,
  html.mm-on .button.disabled { opacity: .55; filter: grayscale(.6); }
  /* przyciski "usuń" (czerwone) zostawiamy rozpoznawalne */
  html.mm-on .button.red {
    background: linear-gradient(to top, #2a0c0c, #7a1f1f) !important;
  }
  html.mm-on .btn-min.gold-btn,
  html.mm-on .btn-min.credits-btn {
    background-color: color-mix(in srgb, var(--mm-accent) 45%, #000) !important;
  }

  /* ========== Okna ========== */
  html.mm-on .border-window:not(.transparent) {
    border-image: none !important;
    border-color: transparent !important;
    background: var(--mm-panel) !important;
    border-radius: var(--mm-radius);
    box-shadow:
      inset 0 0 0 1px var(--mm-border),
      inset 0 0 0 2px #000,
      0 10px 30px rgba(0,0,0,.65),
      0 0 16px var(--mm-border-soft) !important;
  }
  html.mm-on .border-window:not(.transparent) > .content {
    background-color: var(--mm-bg-2) !important;
    box-shadow: 0 0 0 1px var(--mm-border-soft);
  }
  /* tytuł okna: jedna zaokrąglona "pigułka" zamiast ozdobnych końcówek gry */
  html.mm-on .border-window .header-label {
    background: transparent !important;
    box-shadow: none !important;
  }
  html.mm-on .border-window:not(.transparent) .header-label .left-decor,
  html.mm-on .border-window:not(.transparent) .header-label .right-decor {
    display: none !important;
  }
  html.mm-on .border-window:not(.transparent) .header-label {
    height: 24px !important; margin-top: 2px; padding: 0 18px !important; box-sizing: border-box;
    border-radius: 12px !important; border: 1px solid var(--mm-accent) !important;
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 35%, var(--mm-bg)), var(--mm-bg)) !important;
    box-shadow: 0 0 10px var(--mm-glow), inset 0 1px 0 rgba(255,255,255,.08) !important;
  }
  html.mm-on .border-window:not(.transparent) .header-label .text {
    line-height: 22px !important;
    color: var(--mm-text) !important;
  }
  html.mm-on .border-window .header-label .text {
    color: var(--mm-accent) !important;
    text-shadow: 0 0 6px var(--mm-glow), 0 1px 0 #000 !important;
  }
  /* okna przezroczyste (Sortownik, Podręczna mapa, Obserwowane zadania) */
  html.mm-on .border-window.transparent > .border-image {
    background-color: color-mix(in srgb, var(--mm-bg) 75%, transparent) !important;
    border: 1px solid var(--mm-border-soft);
    border-radius: var(--mm-radius);
  }
  html.mm-on .border-window.transparent .header-label .text {
    text-shadow: 0 1px 2px #000, 0 0 6px var(--mm-glow) !important;
  }

  /* ========== Wspólne elementy okien (NI "interface-element-*") ========== */
  /* tła paneli: drewno (middle-1), pergamin (middle-2), szare (middle-3) */
  html.mm-on [class*="interface-element-middle-"][class*="-background"] {
    border-image-source: none !important;
    background-color: var(--mm-bg) !important;
    border-color: var(--mm-border-soft) !important;
  }
  html.mm-on [class*="interface-element-middle-2-background"],
  html.mm-on [class*="interface-element-middle-3-background"] {
    background-color: var(--mm-bg-2) !important;
  }
  /* tekst na dawnym pergaminie był czarny – rozjaśniamy go */
  html.mm-on [class*="interface-element-middle-2-background"] ~ * {
    color: var(--mm-text);
  }
  html.mm-on [class*="interface-element-middle-2-background"] ~ * .heading,
  html.mm-on [class*="interface-element-middle-2-background"] ~ * h2 {
    color: var(--mm-accent) !important;
  }
  /* nagłówki sekcji, tabel i dolne paski okien */
  html.mm-on [class*="interface-element-header-"],
  html.mm-on [class*="interface-element-table-header-"],
  html.mm-on .interface-element-bottom-bar-background-stretch {
    border-image-source: none !important;
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg-2)) !important;
    box-shadow: inset 0 -1px 0 var(--mm-border-soft), inset 0 1px 0 var(--mm-border-soft);
  }
  html.mm-on [class*="interface-element-header-"],
  html.mm-on [class*="interface-element-table-header-"] {
    color: var(--mm-text) !important;
  }
  html.mm-on .interface-element-green-box-background {
    background: linear-gradient(160deg, color-mix(in srgb, var(--mm-accent) 30%, var(--mm-bg)), var(--mm-bg)) !important;
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  html.mm-on .interface-element-active-card-border-image {
    border-image-source: none !important;
    border: 1px solid var(--mm-border-soft) !important;
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg-2));
    border-radius: calc(var(--mm-radius) * .6);
  }
  html.mm-on .interface-element-background-color-3 {
    background-color: var(--mm-bg-2) !important;
  }
  html.mm-on .interface-element-grid-border,
  html.mm-on .inventory-grid-bg {
    border-color: var(--mm-border-soft) !important;
  }
  html.mm-on .interface-element-one-black-tile {
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)) !important;
  }
  html.mm-on .interface-element-line-1-background {
    background: linear-gradient(90deg, transparent, var(--mm-border), transparent) !important;
  }
  html.mm-on .equipment-outline-2,
  html.mm-on .equipment-outline-3 {
    background-color: var(--mm-border) !important;
  }

  /* pionowe drewniane deski (np. Konfiguracja, Klany) i drewniane skrzynki */
  html.mm-on .interface-element-vertical-wood {
    border-image-source: none !important;
    background: linear-gradient(90deg, var(--mm-bg), var(--mm-bg-3), var(--mm-bg)) !important;
    box-shadow: inset 1px 0 0 var(--mm-border-soft), inset -1px 0 0 var(--mm-border-soft);
  }
  html.mm-on .interface-element-wood-box-background {
    border-image-source: none !important;
    background: var(--mm-bg-2) !important;
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  /* ramki w stylu okna (okno walki, panel umiejętności) */
  html.mm-on .interface-element-border-window-frame,
  html.mm-on .additional-skill-panel .graphics .additional-skill-panel-border,
  html.mm-on .battle-controller .graphics .battle-border {
    border-image-source: none !important;
    border-color: var(--mm-border) !important;
    border-radius: var(--mm-radius);
  }
  /* pergamin (#f1dca7) w różnych oknach – ciemne tło i jasny tekst */
  html.mm-on .interface-element-background-color-2,
  html.mm-on .border-window .paper-background,
  html.mm-on .shop-wrapper .shop-background .paper-1,
  html.mm-on .shop-wrapper .shop-background .paper-2,
  html.mm-on .mails-window .one-mail-wraper {
    background: var(--mm-bg-2) !important;
    color: var(--mm-text) !important;
  }
  html.mm-on .border-window:not(.transparent) > .content {
    color: var(--mm-text);
  }
  /* paski z zakładkami (Społeczność, Poczta, Battle Pass, Ranking) */
  html.mm-on .tabs-nav::before,
  html.mm-on .cards-header-wrapper .header-background-graphic {
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)) !important;
    border-image-source: none !important;
    border-color: transparent !important; /* inaczej zostaje jasna ramka 11px wokół zakładek */
    box-shadow: inset 0 -1px 0 var(--mm-border-soft);
  }
  html.mm-on .cards-header-wrapper .cards-header .card,
  html.mm-on [class*="interface-element-card-background"],
  html.mm-on .interface-element-active-card-background,
  html.mm-on .drop-down-menu-item {
    border-image-source: none !important;
  }
  html.mm-on [class*="interface-element-card-background"],
  html.mm-on .drop-down-menu-section .drop-down-menu-item {
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)) !important;
  }
  html.mm-on .interface-element-active-card-background,
  html.mm-on .drop-down-menu-section .drop-down-menu-item.selected {
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 45%, var(--mm-bg)), var(--mm-bg-2)) !important;
  }
  /* tła z grafiką zadań */
  html.mm-on .middle-graphics,
  html.mm-on .background-graphic {
    border-image-source: none !important;
    background-image: none !important;
    background-color: var(--mm-bg) !important;
  }

  /* Po zdjęciu grafiki z ramki (border-image) zostaje gruba ramka w kolorze tekstu –
     to były te jasne/białe paski. Robimy ją przezroczystą, a linię rysujemy cieniem. */
  html.mm-on [class*="interface-element-middle-"][class*="-background"],
  html.mm-on [class*="interface-element-header-"],
  html.mm-on [class*="interface-element-table-header-"],
  html.mm-on .interface-element-bottom-bar-background-stretch,
  html.mm-on .interface-element-bottom-bar-background,
  html.mm-on .interface-element-vertical-wood,
  html.mm-on .interface-element-wood-box-background,
  html.mm-on [class*="interface-element-card-background"],
  html.mm-on .interface-element-active-card-background,
  html.mm-on .interface-element-active-card-background-stretch,
  html.mm-on .cards-header-wrapper .cards-header .card,
  html.mm-on .middle-graphics,
  html.mm-on .background-graphic {
    border-color: transparent !important;
  }
  html.mm-on [class*="interface-element-middle-"][class*="-background"] {
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }

  /* sloty przy kuli życia (1–8) i inne pojedyncze sloty na przedmioty */
  html.mm-on .interface-element-one-item-slot,
  html.mm-on .interface-element-one-item-slot-2 {
    background: radial-gradient(circle, var(--mm-bg-2) 35%, var(--mm-bg) 100%) !important;
    border-color: var(--mm-border-soft) !important;
    box-shadow: inset 0 0 8px rgba(0,0,0,.8) !important;
    border-radius: 3px;
  }
  html.mm-on .interface-element-one-item-slot:hover,
  html.mm-on .interface-element-one-item-slot-2:hover {
    border-color: var(--mm-accent) !important;
  }
  html.mm-on.mm-tint .interface-element-one-item-slot-decor { filter: var(--mm-tint); }

  /* ===== Pozostałe elementy z "systemu" interfejsu gry (lista z CSS gry) ===== */
  html.mm-on .interface-element-background-color-1 { background: var(--mm-bg) !important; }
  html.mm-on .interface-element-green-box-background-stretch {
    background: linear-gradient(160deg, color-mix(in srgb, var(--mm-accent) 30%, var(--mm-bg)), var(--mm-bg)) !important;
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  /* szare potrójne obwódki ramek */
  html.mm-on .interface-element-grid-border {
    box-shadow: 0 0 0 1px var(--mm-border-soft), 0 0 0 2px #000, 0 0 0 3px color-mix(in srgb, var(--mm-accent) 18%, var(--mm-bg)) !important;
  }
  html.mm-on .interface-element-border-window-header-middle {
    background: var(--mm-bg) !important;
    box-shadow: inset 0 -1px 0 var(--mm-border) !important;
  }
  html.mm-on .interface-element-one-gray-tile {
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 25%, var(--mm-bg-3)), var(--mm-bg-2)) !important;
    border-color: var(--mm-border-soft) !important;
  }
  /* jasna obwódka okien przezroczystych */
  html.mm-on .interface-element-box-shadow-transparent-window {
    box-shadow: 0 0 0 1px #000, 0 0 0 2px var(--mm-border-soft), 0 0 0 3px #000, 2px 4px 10px rgba(0,0,0,.6) !important;
  }
  /* szare tabele i ich nagłówki (np. Filtr łupów, statystyki polowań, okno Świat) */
  html.mm-on .interface-element-header-3,
  html.mm-on .interface-element-table-header-3-background,
  html.mm-on .c-table table th,
  html.mm-on .hunting-statistics-table th,
  html.mm-on .hunting-statistics-table-header th,
  html.mm-on .world-window__info {
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg-2)) !important;
    border-color: var(--mm-border-soft) !important;
    color: var(--mm-text) !important;
  }
  html.mm-on .interface-element-table-3,
  html.mm-on .interface-element-table-td-3-border,
  html.mm-on .interface-element-table-header-3-border,
  html.mm-on .c-table table td {
    border-color: var(--mm-border-soft) !important;
  }
  html.mm-on .interface-element-table-3 { background: var(--mm-bg-2) !important; }
  html.mm-on .tabs-nav .card.active,
  html.mm-on .card-button-test.active {
    border-color: var(--mm-accent) !important;
  }
  /* dom aukcyjny ma własne brązowe tło */
  html.mm-on .auction-window,
  html.mm-on .auction-window .main-column-auction {
    background: var(--mm-bg) !important;
  }

  /* listy (np. lewa kolumna Konfiguracji, Rzemiosła) */
  html.mm-on .one-item-on-divide-list.active {
    background-color: color-mix(in srgb, var(--mm-accent) 22%, var(--mm-bg)) !important;
    box-shadow: inset 2px 0 0 var(--mm-accent);
  }
  html.mm-on .one-item-on-divide-list:hover {
    background-color: color-mix(in srgb, var(--mm-accent) 12%, var(--mm-bg));
  }
  html.mm-on .search-component {
    border-image-source: none !important;
    border: 1px solid var(--mm-border-soft) !important;
    background: rgba(0,0,0,.4);
    border-radius: calc(var(--mm-radius) * .6);
  }
  html.mm-on .c-checkbox__label::before {
    background-color: var(--mm-bg) !important;
    border-color: var(--mm-border) !important;
  }

  /* ========== Zakładki (karty) ========== */
  html.mm-on .card {
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)) !important;
  }
  html.mm-on .card.active {
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 45%, var(--mm-bg)), var(--mm-bg-2)) !important;
    box-shadow: inset 0 -2px 0 var(--mm-accent);
  }

  /* ========== Torby i ekwipunek ========== */
  /* siatka slotów: zamiast grafiki gry rysujemy własną (sloty co 33px) */
  html.mm-on .interface-element-item-slot-grid-stretch {
    background:
      linear-gradient(var(--mm-border-soft) 1px, transparent 1px) 0 0 / 33px 33px,
      linear-gradient(90deg, var(--mm-border-soft) 1px, transparent 1px) 0 0 / 33px 33px,
      radial-gradient(circle, var(--mm-bg-2) 35%, var(--mm-bg) 100%) 0 0 / 33px 33px !important;
  }
  html.mm-on .eq-slot.interface-element-one-item-slot-background-to-repeat {
    background: radial-gradient(circle, var(--mm-bg-2) 35%, var(--mm-bg) 100%) !important;
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
    border-radius: 3px;
  }
  html.mm-on .bag-slot-wrapper {
    border-radius: calc(var(--mm-radius) * .6);
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  html.mm-on .bag-slot-wrapper:hover {
    box-shadow: inset 0 0 0 1px var(--mm-accent), 0 0 6px var(--mm-glow);
  }

  /* ========== Czat ========== */
  html.mm-on .left-column,
  html.mm-on .new-chat-window,
  html.mm-on .chat-input-wrapper {
    background-color: var(--mm-bg) !important;
  }
  html.mm-on .new-chat-window .chat-message-wrapper {
    border-color: var(--mm-border-soft) !important;
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 4%, var(--mm-bg)), var(--mm-bg));
  }
  html.mm-on .new-chat-window .message-part {
    border-radius: 3px;
    transition: background-color .12s;
  }
  html.mm-on .new-chat-window .message-part:hover {
    background-color: color-mix(in srgb, var(--mm-accent) 10%, transparent);
  }
  html.mm-on .chat-input-wrapper {
    box-shadow: inset 0 1px 0 var(--mm-border-soft);
  }
  html.mm-on .chat-input-wrapper .menu-card,
  html.mm-on .chat-input-wrapper .chat-config-wrapper,
  html.mm-on .chat-input-wrapper .magic-input-wrapper {
    border-color: var(--mm-border-soft) !important;
    background-color: rgba(0,0,0,.35);
    border-radius: calc(var(--mm-radius) * .5);
  }
  html.mm-on .chat-input-wrapper .magic-input-wrapper:focus-within {
    border-color: var(--mm-accent) !important;
    box-shadow: 0 0 6px var(--mm-glow);
  }
  html.mm-on .chat-channel-card .chat-channel-not-read-counter {
    background-color: var(--mm-accent) !important;
    color: #000 !important;
  }

  /* ========== Pola tekstowe ========== */
  html.mm-on .interface-layer input[type="text"],
  html.mm-on .interface-layer input[type="number"],
  html.mm-on .interface-layer input[type="search"],
  html.mm-on .interface-layer textarea,
  html.mm-on .interface-layer select,
  html.mm-on .alerts-layer input[type="text"],
  html.mm-on .alerts-layer select {
    background-color: rgba(0,0,0,.45) !important;
    border-color: var(--mm-border-soft) !important;
    color: var(--mm-text) !important;
  }
  html.mm-on .scroll-wrapper { border-color: var(--mm-border-soft) !important; }

  /* ========== Dymki (tooltipy) ========== */
  html.mm-on .tip-wrapper > .content {
    background-color: color-mix(in srgb, var(--mm-bg) 94%, transparent) !important;
    border: 1px solid var(--mm-border-soft);
    border-radius: var(--mm-radius);
  }

  /* ========== Paski przewijania ========== */
  html.mm-on .game-window-positioner ::-webkit-scrollbar { width: 8px; height: 8px; }
  html.mm-on .game-window-positioner ::-webkit-scrollbar-track { background: var(--mm-bg); }
  html.mm-on .game-window-positioner ::-webkit-scrollbar-thumb { background: var(--mm-border); border-radius: 4px; }
  html.mm-on .game-window-positioner ::-webkit-scrollbar-thumb:hover { background: var(--mm-accent); }
  html.mm-on .game-window-positioner ::-webkit-scrollbar-corner { background: var(--mm-bg); }

  /* ========== Lootlog ========== */
  /* Lootlog rysuje okna ze zmiennych CSS (paleta shadcn), więc wystarczy je nadpisać. */
  html.mm-on.mm-lootlog #lootlog-root,
  html.mm-on.mm-lootlog .ll-theme-boundary {
    --radius: var(--mm-radius) !important;
    --background: var(--mm-bg) !important;
    --card: var(--mm-bg-2) !important;
    --popover: var(--mm-bg-2) !important;
    --secondary: var(--mm-bg-3) !important;
    --muted: var(--mm-bg-3) !important;
    --accent: color-mix(in srgb, var(--mm-accent) 22%, var(--mm-bg-2)) !important;
    --primary: var(--mm-accent) !important;
    --primary-foreground: #000 !important;
    --border: var(--mm-border-soft) !important;
    --input: var(--mm-border-soft) !important;
    --ring: var(--mm-accent) !important;
    --selected: var(--mm-accent) !important;
    --game-heading: var(--mm-accent) !important;
    --separator: var(--mm-border-soft) !important;
  }

  /* ========== Układ HUD: Karta postaci ========== */
  /* chowamy kulę życia, paski EXP/wyczerpania i ozdobną płytę – sloty 1–8 zostają */
  html.mm-hud-card .bottom-panel .bottom-panel-graphic,
  html.mm-hud-card .bottom-panel .hp-indicator-wrapper-template,
  html.mm-hud-card .bottom-panel .exp-bar-wrapper-template,
  html.mm-hud-card .bottom-panel .exp-bar,
  html.mm-hud-card .bottom-panel .gained-exp-indicator,
  html.mm-hud-card .bottom-panel .bottom-panel-pointer-bg {
    display: none !important;
  }

  /* karta stoi na górze prawej kolumny, nad ekwipunkiem i statystykami –
     resztę kolumny przesuwamy w dół o --mm-hud-h */
  html.mm-hud-card { --mm-hud-h: 100px; }
  html.mm-hud-card .right-main-column-wrapper > .character_wrapper { top: var(--mm-hud-h) !important; }
  html.mm-hud-card .right-main-column-wrapper > .inventory_wrapper { top: calc(200px + var(--mm-hud-h)) !important; }
  html.mm-hud-card .right-main-column-wrapper > .bottom-wrapper { top: calc(406px + var(--mm-hud-h)) !important; }
  /* Lootlog rozciąga dolną część kolumny na timery – skracamy ją o wysokość karty */
  html.mm-hud-card body.ll-mounted .inner-wrapper > .right-main-column-wrapper > .bottom-wrapper {
    height: calc(100% - 406px - var(--mm-hud-h)) !important;
  }

  .mm-hud {
    position: absolute; z-index: 2; top: 8px; left: 14px; width: 232px; height: 88px; box-sizing: border-box;
    display: flex; gap: 8px; padding: 6px 8px 6px 6px;
    background: linear-gradient(160deg, var(--mm-bg-2), var(--mm-bg));
    border: 1px solid var(--mm-border); border-radius: var(--mm-radius);
    box-shadow: 0 3px 10px rgba(0,0,0,.6), 0 0 10px var(--mm-border-soft), inset 0 1px 0 rgba(255,255,255,.04);
    color: var(--mm-text); font: 11px/1.2 Arial, sans-serif;
    user-select: none;
  }
  /* lewa część: poziom na górze, pod nim strój postaci */
  .mm-hud-left { flex: 0 0 48px; display: flex; flex-direction: column; align-items: center; gap: 3px; }
  .mm-hud-lvl {
    padding: 1px 6px; border-radius: 9px; font-weight: bold; font-size: 11px; line-height: 13px;
    background: var(--mm-bg); border: 1px solid var(--mm-accent); color: var(--mm-accent);
    white-space: nowrap; text-shadow: 0 0 6px var(--mm-glow);
  }
  .mm-hud-portrait {
    width: 48px; height: 58px; border-radius: calc(var(--mm-radius) * .8);
    background-color: rgba(0,0,0,.45);
    background-repeat: no-repeat; background-position: center 2px;
    image-rendering: pixelated;
    box-shadow: inset 0 0 0 1px var(--mm-border-soft), inset 0 0 12px rgba(0,0,0,.8);
  }
  .mm-hud-body { flex: 1; display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
  .mm-hud-nick {
    font-weight: bold; color: var(--mm-accent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    text-shadow: 0 0 6px var(--mm-glow); padding-right: 20px;
  }
  /* ping (lagmeter) przeniesiony z dolnego panelu – w prawym górnym rogu karty */
  .mm-hud > .lagmeter {
    position: absolute !important; left: auto !important; bottom: auto !important;
    top: 3px !important; right: 5px !important;
    transform: scale(.65); transform-origin: top right;
  }
  .mm-hud-row { display: flex; flex-direction: column; gap: 2px; }
  .mm-hud-label { display: flex; justify-content: space-between; font-size: 11px; color: var(--mm-text-dim); }
  .mm-hud-label b { color: var(--mm-text); font-weight: normal; }
  .mm-hud-bar {
    height: 6px; border-radius: 3px; overflow: hidden;
    background: rgba(0,0,0,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06);
  }
  .mm-hud-bar > i {
    display: block; height: 100%; width: 0; border-radius: 4px;
    transition: width .35s ease;
  }
  .mm-hud-hp  > i { background: linear-gradient(90deg, #7b1d11, #e0392b); box-shadow: 0 0 6px rgba(224,57,43,.6); }
  .mm-hud-exp > i { background: linear-gradient(90deg, var(--mm-border), var(--mm-accent)); box-shadow: 0 0 6px var(--mm-glow); }
  .mm-hud-ttl > i { background: linear-gradient(90deg, #1d5e3a, #3fcf83); box-shadow: 0 0 6px rgba(63,207,131,.5); }
  .mm-hud.mm-hud-low .mm-hud-hp > i { animation: mm-hud-pulse 1s ease-in-out infinite; }
  @keyframes mm-hud-pulse { 50% { filter: brightness(1.6); } }

  /* ========== Okno ustawień motywu ========== */
  .mm-settings { width: 300px; padding: 6px 8px 8px; color: var(--mm-text, #ddd); font-size: 12px; }
  .mm-settings .mm-pane { max-height: 430px; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
  .mm-settings .mm-h {
    margin: 8px 0 6px; padding: 4px 6px; font-weight: bold; text-align: center;
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg-2));
    box-shadow: inset 0 -1px 0 var(--mm-border-soft), inset 0 1px 0 var(--mm-border-soft);
    color: var(--mm-accent);
  }
  .mm-settings .mm-h:first-child { margin-top: 0; }
  .mm-settings .mm-presets { display: flex; justify-content: center; gap: 7px; margin: 4px 0 2px; }
  .mm-settings .mm-preset {
    width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
    border: 2px solid rgba(0,0,0,.6); box-sizing: border-box; transition: transform .12s;
  }
  .mm-settings .mm-preset:hover { transform: scale(1.12); }
  .mm-settings .mm-preset.active { border-color: #fff; }
  .mm-settings .mm-row {
    display: flex; justify-content: space-between; align-items: center;
    padding: 4px 4px; border-bottom: 1px solid var(--mm-border-soft);
  }
  .mm-settings .mm-row:last-of-type { border-bottom: 0; }
  .mm-settings input[type="color"] {
    width: 40px; height: 22px; padding: 0; cursor: pointer;
    border: 1px solid var(--mm-border); border-radius: 4px; background: none;
  }
  .mm-settings input[type="range"] { width: 120px; accent-color: var(--mm-accent); cursor: pointer; }
  .mm-settings .c-checkbox { padding: 3px 4px; }
  .mm-settings .mm-buttons { display: flex; justify-content: center; margin-top: 10px; }
  .mm-settings .mm-layouts { display: flex; gap: 6px; }
  .mm-settings .mm-layout {
    flex: 1; padding: 6px; cursor: pointer; text-align: center; border-radius: calc(var(--mm-radius) * .8);
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg));
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  .mm-settings .mm-layout:hover { box-shadow: inset 0 0 0 1px var(--mm-border); }
  .mm-settings .mm-layout.active {
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 35%, var(--mm-bg)), var(--mm-bg-2));
    box-shadow: inset 0 0 0 1px var(--mm-accent), 0 0 8px var(--mm-glow);
  }
  .mm-settings .mm-layout b { display: block; margin-bottom: 3px; color: var(--mm-text); }
  .mm-settings .mm-layout span { font-size: 10px; color: var(--mm-text-dim, #999); }
  .mm-settings .mm-hint { margin-top: 8px; text-align: center; color: var(--mm-text-dim, #999); font-size: 11px; }

  /* zakładki okna ustawień */
  .mm-settings .mm-tabs { display: flex; gap: 3px; margin-bottom: 8px; }
  .mm-settings .mm-tab {
    flex: 1 1 auto; padding: 5px 4px; text-align: center; cursor: pointer; font-weight: bold; font-size: 11px; white-space: nowrap;
    border-radius: calc(var(--mm-radius) * .6) calc(var(--mm-radius) * .6) 0 0;
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)); color: var(--mm-text-dim, #aaa);
    box-shadow: inset 0 0 0 1px var(--mm-border-soft);
  }
  .mm-settings .mm-tab:hover { color: var(--mm-text); }
  .mm-settings .mm-tab.active {
    color: var(--mm-text);
    background: linear-gradient(180deg, color-mix(in srgb, var(--mm-accent) 45%, var(--mm-bg)), var(--mm-bg-2));
    box-shadow: inset 0 -2px 0 var(--mm-accent), inset 0 0 0 1px var(--mm-border);
  }
  /* pola formularzy dodatków */
  .mm-settings .mm-field { display: flex; flex-direction: column; gap: 3px; margin: 6px 4px; }
  .mm-settings .mm-field span { color: var(--mm-text-dim, #aaa); font-size: 11px; }
  .mm-settings input[type="text"], .mm-settings .mm-num, .mm-select, .mm-dlg select {
    box-sizing: border-box; padding: 4px 6px; border-radius: 4px; font: 12px Arial, sans-serif;
    background: rgba(0,0,0,.45); color: var(--mm-text, #eee); border: 1px solid var(--mm-border-soft);
  }
  .mm-settings input[type="text"]:focus, .mm-settings .mm-num:focus, .mm-select:focus { outline: none; border-color: var(--mm-accent); }
  .mm-settings .mm-num { width: 56px; }
  .mm-select { max-width: 160px; }
  .mm-select option { background: #111; color: #eee; }
  .mm-settings .mm-roles { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; margin: 0 4px; }
  .mm-settings .mm-role { display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: var(--mm-text-dim, #aaa); }
  .mm-settings .mm-role input { width: 100%; }
  .mm-settings .mm-buttons { gap: 6px; flex-wrap: wrap; }
  .mm-settings .c-checkbox { padding: 3px 4px; }
  .mm-settings .mm-hook-buttons { margin-top: 2px; }
  .mm-settings .mm-hook-status { min-height: 14px; margin: 4px 4px 0; font-size: 11px; text-align: center; color: var(--mm-text-dim, #aaa); }
  .mm-settings .mm-hook-status.ok { color: #6fdc8c; }
  .mm-settings .mm-hook-status.bad { color: #ff7a7a; }

  /* okno wołacza kolosów */
  .mm-dlg { width: 270px; padding: 8px; color: var(--mm-text, #eee); font-size: 12px; }
  .mm-dlg-title { font-weight: bold; font-size: 14px; color: var(--mm-accent); margin-bottom: 3px; }
  .mm-dlg-map { color: var(--mm-text-dim, #aaa); font-size: 11px; margin-bottom: 8px; }
  .mm-dlg select { width: 100%; max-width: none; margin-bottom: 6px; }
  .mm-dlg-status { min-height: 15px; margin: 4px 0; color: var(--mm-accent); font-size: 11px; }
  .mm-dlg-buttons { display: flex; gap: 5px; justify-content: space-between; }
  .mm-dlg-buttons .button { flex: 1; min-width: 0; }
  .mm-dlg-buttons .button .label { white-space: nowrap; font-size: 11px; }

  /* panel klepania łupów (nad polem czatu) */
  /* warstwa interfejsu gry ma pointer-events:none – panel musi je włączyć sam;
     z-index ponad oknem czatu gry (ono ma 100) */
  .mm-loot {
    position: absolute; z-index: 120; pointer-events: auto; box-sizing: border-box; padding: 6px;
    background: linear-gradient(160deg, var(--mm-bg-2), var(--mm-bg)); color: var(--mm-text, #eee);
    border: 1px solid var(--mm-border); border-radius: var(--mm-radius, 6px);
    box-shadow: 0 4px 14px rgba(0,0,0,.6), 0 0 10px var(--mm-border-soft); font: 11px/1.25 Arial, sans-serif;
  }
  .mm-loot.mm-loot--map { bottom: 70px; width: 250px; }
  .mm-loot-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-weight: bold; color: var(--mm-accent); }
  .mm-loot-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mm-loot-btn {
    width: 20px; height: 20px; padding: 0; cursor: pointer; border-radius: 4px; font: bold 13px/18px Arial, sans-serif;
    background: var(--mm-bg-3); color: var(--mm-text); border: 1px solid var(--mm-border-soft);
  }
  .mm-loot.collapsed .mm-loot-body { display: none; }
  .mm-loot-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(42px, 1fr)); gap: 4px; margin-top: 6px; }
  .mm-loot-item {
    display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 4px 2px; cursor: pointer;
    background: linear-gradient(180deg, var(--mm-bg-3), var(--mm-bg)); color: var(--mm-text);
    border: 1px solid var(--mm-border-soft); border-radius: 5px; font: bold 10px/1.15 Arial, sans-serif; text-align: center;
    transition: transform .12s, border-color .12s, box-shadow .12s;
  }
  .mm-loot-item:hover, .mm-loot-item.selected { transform: translateY(-1px); border-color: var(--mm-accent); box-shadow: 0 0 8px var(--mm-glow); }
  .mm-loot-icon {
    width: 32px; height: 32px; border-radius: 4px; background: rgba(0,0,0,.5) center / contain no-repeat;
    image-rendering: pixelated; box-shadow: inset 0 0 0 1px rgba(255,200,80,.35);
  }
  .mm-loot-status { margin-top: 5px; color: var(--mm-text-dim, #aaa); font-size: 10px; min-height: 12px; }

  /* efekt legendy na mapie */
  #mm-leg-fx { position: fixed; pointer-events: none; z-index: 9999; display: none; }
  #mm-leg-fx.on { display: block; animation: mm-legpulse 1.6s ease-in-out infinite; }
  #mm-leg-fx.crisp { border: 2px solid var(--fxb, #fff); box-sizing: border-box; }
  #mm-leg-fx canvas { position: absolute; left: 0; top: 0; }
  @keyframes mm-legpulse {
    0%, 100% { box-shadow: inset 0 0 var(--gb1, 90px) var(--gs1, 8px) var(--fx); }
    50%      { box-shadow: inset 0 0 var(--gb2, 40px) var(--gs2, 1px) var(--fx); }
  }
  /* "Pokaz łupu": przedmiot na środku mapy ze złotymi promieniami */
  #mm-leg-fx .mm-showcase {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
    animation: mm-sc-in .5s cubic-bezier(.2, 1.6, .4, 1) both;
  }
  #mm-leg-fx .mm-showcase.out { animation: mm-sc-out .6s ease forwards; }
  #mm-leg-fx .mm-sc-items { display: flex; gap: 34px; }
  #mm-leg-fx .mm-sc-card { position: relative; width: 84px; height: 84px; }
  #mm-leg-fx .mm-sc-rays {
    position: absolute; left: 50%; top: 50%; width: 320px; height: 320px; margin: -160px 0 0 -160px; border-radius: 50%;
    background: repeating-conic-gradient(from 0deg, rgba(255, 214, 90, .8) 0deg 4deg, rgba(255, 214, 90, 0) 4deg 13deg);
    -webkit-mask: radial-gradient(circle, #000 10%, transparent 68%); mask: radial-gradient(circle, #000 10%, transparent 68%);
    animation: mm-sc-spin 10s linear infinite;
  }
  #mm-leg-fx .mm-sc-rays::after {
    content: ""; position: absolute; inset: 28%; border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 250, 220, .95), rgba(255, 196, 60, .55) 45%, transparent 72%);
    animation: mm-sc-glow 1.4s ease-in-out infinite;
  }
  #mm-leg-fx .mm-sc-frame {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border-radius: 9px;
    border: 3px solid #ffd76a; background: radial-gradient(circle, #6a3312, #2a1206);
    box-shadow: 0 0 22px #ffc93a, 0 0 4px #fff, inset 0 0 14px rgba(0, 0, 0, .75);
    animation: mm-sc-pulse 1.2s ease-in-out infinite;
  }
  #mm-leg-fx .mm-sc-frame img { width: 64px; height: 64px; object-fit: contain; image-rendering: pixelated; filter: drop-shadow(0 0 4px #ffd76a); }
  #mm-leg-fx .mm-sc-text {
    font: bold 15px/1.55 Arial, sans-serif; color: #ffe9a8; text-align: center;
    text-shadow: 0 0 6px #ff9d00, 0 0 14px rgba(255, 150, 0, .6), 0 1px 2px #000;
  }
  #mm-leg-fx .mm-sc-text b { color: #ffb347; }
  @keyframes mm-sc-in { from { opacity: 0; transform: scale(.3); } to { opacity: 1; transform: scale(1); } }
  @keyframes mm-sc-out { to { opacity: 0; transform: scale(1.15); } }
  @keyframes mm-sc-spin { to { transform: rotate(360deg); } }
  @keyframes mm-sc-glow { 50% { opacity: .65; transform: scale(1.12); } }
  @keyframes mm-sc-pulse { 50% { box-shadow: 0 0 34px #ffd76a, 0 0 6px #fff, inset 0 0 14px rgba(0, 0, 0, .75); transform: scale(1.04); } }

  .loot-wnd:has([data-item-type="t-leg"]) { outline: 2px solid #ffffffcc; animation: mm-legloot 1.3s ease-in-out infinite alternate; }
  @keyframes mm-legloot {
    from { box-shadow: 0 0 6px 2px #fff, 0 0 20px 6px var(--mm-legc, #b44cff), 0 0 42px 10px var(--mm-legc, #b44cff); }
    to   { box-shadow: 0 0 10px 3px #fff, 0 0 32px 10px var(--mm-legc, #b44cff), 0 0 64px 18px var(--mm-legc, #b44cff); }
  }
  `;

  /* ===================== LOGIKA ===================== */

  function addStyle(id, css) {
    const el = document.createElement('style');
    el.id = id;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  function applySettings() {
    const root = document.documentElement;
    root.style.setProperty('--mm-accent', settings.accent);
    root.style.setProperty('--mm-bg', settings.bg);
    root.style.setProperty('--mm-opacity', settings.opacity);
    root.style.setProperty('--mm-radius', settings.radius + 'px');
    root.style.setProperty('--mm-tint', tintFilter(settings.accent));
    root.classList.toggle('mm-on', settings.enabled);
    root.classList.toggle('mm-tint', settings.tintOrnaments);
    root.classList.toggle('mm-lootlog', settings.lootlog);
    root.classList.toggle('mm-hud-card', settings.hudLayout === 'card');
    hud.sync();
  }

  /* ---------- HUD: Karta postaci ---------- */

  const hud = (() => {
    let el = null;
    let timer = null;
    let lastImg = '';

    const heroData = () => W.Engine && W.Engine.hero && W.Engine.hero.d;
    // karta siedzi w prawej kolumnie, nad ekwipunkiem i statystykami
    const column = () => document.querySelector('.interface-layer > .right-column .right-main-column-wrapper');

    function build() {
      el = document.createElement('div');
      el.className = 'mm-hud';
      el.innerHTML = `
        <div class="mm-hud-left">
          <span class="mm-hud-lvl"></span>
          <div class="mm-hud-portrait"></div>
        </div>
        <div class="mm-hud-body">
          <div class="mm-hud-nick"></div>
          <div class="mm-hud-row">
            <div class="mm-hud-label">Życie <b data-v="hp"></b></div>
            <div class="mm-hud-bar mm-hud-hp"><i></i></div>
          </div>
          <div class="mm-hud-row">
            <div class="mm-hud-label">Doświadczenie <b data-v="exp"></b></div>
            <div class="mm-hud-bar mm-hud-exp"><i></i></div>
          </div>
          <div class="mm-hud-row">
            <div class="mm-hud-label">Wyczerpanie <b data-v="ttl"></b></div>
            <div class="mm-hud-bar mm-hud-ttl"><i></i></div>
          </div>
        </div>`;
      lastImg = '';
      column().appendChild(el);
    }

    function setBar(cls, frac) {
      el.querySelector(cls + ' > i').style.width = (Math.max(0, Math.min(frac, 1)) * 100).toFixed(1) + '%';
    }
    function setText(key, txt) {
      const b = el.querySelector(`[data-v="${key}"]`);
      if (b.textContent !== txt) b.textContent = txt;
    }
    const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

    function update() {
      const d = heroData();
      if (!d || !column()) return;
      if (!el || !document.body.contains(el)) build();

      // Życie
      const ws = d.warrior_stats || {};
      const hp = ws.hp != null ? ws.hp : d.hp;
      const maxhp = ws.maxhp || d.maxhp || 1;
      setBar('.mm-hud-hp', hp / maxhp);
      setText('hp', `${fmt(hp)} / ${fmt(maxhp)}`);
      el.classList.toggle('mm-hud-low', hp / maxhp < 0.3);

      // Doświadczenie – ten sam wzór co w kodzie gry (Hero.js)
      const lvl = d.lvl || 1;
      const next = Math.round(Math.pow(lvl, 4) + 10);
      const prev = lvl === 1 ? 0 : Math.round(Math.pow(lvl - 1, 4) + 10);
      const expFrac = Math.min(Math.max((d.exp - prev) / ((next - prev) || 1), 0), 1);
      setBar('.mm-hud-exp', expFrac);
      setText('exp', (expFrac * 100).toFixed(2).replace('.', ',') + '%');

      // Wyczerpanie (minuty, pełny pasek = 360 min)
      const ttl = Math.max(d.ttl || 0, 0);
      setBar('.mm-hud-ttl', ttl / 360);
      setText('ttl', ttl + ' min');

      // Ping: przenosimy element gry do karty (gra trzyma do niego odwołanie, więc dalej go aktualizuje)
      const lag = document.querySelector('.interface-layer .lagmeter');
      if (lag && lag.parentElement !== el) el.appendChild(lag);

      // Nick, poziom, strój (pierwsza klatka – postać przodem)
      el.querySelector('.mm-hud-nick').textContent = d.nick || '';
      el.querySelector('.mm-hud-lvl').textContent = lvl + (d.prof || '');
      // gra trzyma gotowy, wczytany obrazek stroju w Engine.hero.sprite (4×4 klatki po 32×48);
      // gdyby go nie było, składamy adres z danych postaci
      const sprite = W.Engine.hero.sprite;
      const img = sprite && sprite.src ? sprite.src
        : (d.img ? (d.mpath || '') + 'obrazki/postacie' + d.img : '');
      if (img !== lastImg) {
        lastImg = img;
        const p = el.querySelector('.mm-hud-portrait');
        p.style.backgroundImage = img ? `url("${img}")` : 'none';
        const fw = (sprite && sprite.naturalWidth / 4) || 32;
        const fh = (sprite && sprite.naturalHeight / 4) || 48;
        // pokazujemy pierwszą klatkę, wyśrodkowaną w ramce 48×58
        p.style.backgroundPosition = `${Math.round((48 - fw) / 2)}px ${Math.max(0, Math.round((58 - fh) / 2))}px`;
      }
    }

    function enable() {
      if (!timer) timer = setInterval(update, 300);
      update();
    }
    function disable() {
      if (timer) { clearInterval(timer); timer = null; }
      if (el) {
        // oddajemy ping na jego miejsce w dolnym panelu
        const lag = el.querySelector('.lagmeter');
        const panel = document.querySelector('.interface-layer .bottom-panel');
        if (lag && panel) panel.appendChild(lag);
        el.remove();
        el = null;
      }
    }
    function sync() {
      if (settings.hudLayout === 'card') enable();
      else disable();
    }
    return { sync };
  })();

  /* ---------- zawartość okna ustawień ---------- */

  /* ===================================================================
     DODATKI: wołacz na kolosy, notyfikator legend, klepanie łupów
     =================================================================== */

  const ADDONS_KEY = 'mojMotyw.addons';

  // Domyślne ID ról Discorda dla kolosów (z Twojego dodatku "Heroes on Discord")
  const COLOSSI = ['Drakolisz', 'Reuzen', 'Pająk', 'Kruk', 'Hydra', 'Ważka', 'Umibozu', 'Sopel', 'Regulus'];
  const COLOSSUS_DEFAULT_ROLES = {
    Drakolisz: '1353429309477486622', Reuzen: '1456741019830714428', 'Pająk': '1456741016995627092',
    Kruk: '1456741012645875783', Hydra: '1456741007054864617', 'Ważka': '1451282042141671495',
    Umibozu: '1456740156802469908', Sopel: '1507797466487980052', Regulus: '1507798168438571119',
  };

  const ADDON_DEFAULTS = {
    colossus: {
      enabled: true,       // pytaj automatycznie w przedsionkach kolosów
      webhook: '',         // webhook kanału z kolosami
      nick: '',            // podpis organizatora (puste = nick postaci)
      cooldown: 10,        // minuty między wezwaniami na tego samego kolosa
      roles: Object.assign({}, COLOSSUS_DEFAULT_ROLES),
      maps: {},            // zapamiętane: nazwa mapy -> kolos
      ignored: {},         // mapy, na których nie pytać
    },
    legend: {
      enabled: true,
      effect: 'purple',    // purple | electric | gold | promo | sparkle | lightning | neon | glow | all | random
      useAccent: false,    // kolor efektu z koloru akcentu motywu
      color: '#b44cff',
      duration: 8,         // sekundy
      alert: true,         // komunikat w grze
      alertText: '[color=#ff8c00]LEGENDA![/color] {leg}',
      sound: false,
      soundUrl: '',
      volume: 0.5,
    },
    loot: {
      enabled: true,
      prefix: 'Klepię: ',
      collapsed: false,
      selected: {},        // ostatnio kliknięty przedmiot dla tytana
    },
  };

  function loadAddons() {
    const saved = store.get(ADDONS_KEY) || {};
    const out = {};
    for (const k of Object.keys(ADDON_DEFAULTS)) {
      out[k] = Object.assign({}, ADDON_DEFAULTS[k], saved[k] || {});
    }
    out.colossus.roles = Object.assign({}, COLOSSUS_DEFAULT_ROLES, (saved.colossus && saved.colossus.roles) || {});
    return out;
  }
  let addons = loadAddons();
  const saveAddons = () => store.set(ADDONS_KEY, addons);

  /* ---------- wspólne pomocniki ---------- */

  const gameMsg = (text) => { try { if (typeof W.message === 'function') W.message(text); } catch (e) { /* ignore */ } };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const currentMap = () => {
    const m = W.Engine && W.Engine.map && W.Engine.map.d;
    return m && m.name ? { id: String(m.id || ''), name: String(m.name) } : null;
  };
  const heroData = () => (W.Engine && W.Engine.hero && W.Engine.hero.d) || null;
  const worldName = () => {
    try {
      const n = W.Engine.worldConfig.getWorldName();
      return n.charAt(0).toUpperCase() + n.slice(1);
    } catch (e) { return location.hostname.split('.')[0]; }
  };

  // Zapytania do Discorda idą przez Tampermonkey (GM_xmlhttpRequest) – omija ograniczenia strony gry.
  function postJson(url, body) {
    return new Promise((resolve, reject) => {
      const data = JSON.stringify(body);
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'POST', url, data,
          headers: { 'Content-Type': 'application/json' },
          onload: (r) => (r.status >= 200 && r.status < 300 ? resolve(r) : reject(new Error('HTTP ' + r.status))),
          onerror: () => reject(new Error('błąd sieci')),
          ontimeout: () => reject(new Error('przekroczono czas')),
          timeout: 15000,
        });
      } else {
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data })
          .then((r) => (r.ok ? resolve(r) : reject(new Error('HTTP ' + r.status)))).catch(reject);
      }
    });
  }

  // Wysyłka na czat grupowy przez API czatu gry (działa na .pl i .com, niezależnie od skrótu /p czy /g)
  function sendToParty(text) {
    const E = W.Engine;
    if (!E) return 'Gra jeszcze się ładuje.';
    if (!E.party) return 'Nie jesteś w grupie – nie ma gdzie wysłać.';
    try {
      const ciw = E.chatController && E.chatController.getChatInputWrapper && E.chatController.getChatInputWrapper();
      if (ciw && typeof ciw.sendMessageGhostMessageProcedure === 'function') {
        ciw.sendMessageGhostMessageProcedure(text, 'GROUP');
        return '';
      }
      if (typeof W._g === 'function') { W._g('chat&channel=party', false, { c: text }); return ''; }
    } catch (e) { return 'Nie udało się wysłać: ' + e.message; }
    return 'Nie znaleziono czatu gry.';
  }

  /* Zapamiętywanie pozycji okien (wspólne dla wszystkich światów).
     Gra przesuwa okno, ustawiając mu style left/top; po puszczeniu myszy zapisujemy je,
     a przy otwarciu przywracamy (z poprawką, gdyby okno wyszło poza ekran). */
  const WINDOWS_KEY = 'mojMotyw.windows';
  function placeWindow(wnd, key) {
    const el = wnd.$[0];
    const saved = (store.get(WINDOWS_KEY) || {})[key];
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
      const parent = el.parentElement;
      const maxL = Math.max(0, (parent ? parent.clientWidth : innerWidth) - el.offsetWidth);
      const maxT = Math.max(0, (parent ? parent.clientHeight : innerHeight) - el.offsetHeight);
      el.style.left = Math.min(Math.max(0, saved.left), maxL) + 'px';
      el.style.top = Math.min(Math.max(0, saved.top), maxT) + 'px';
    } else if (wnd.center) {
      wnd.center();
    }
  }
  function rememberWindowPosition(wnd, key) {
    const el = wnd.$[0];
    let dragging = false;
    const handle = el.querySelector('.draggable-window-element') || el;
    ['pointerdown', 'mousedown', 'touchstart'].forEach((t) => handle.addEventListener(t, () => { dragging = true; }, true));
    const save = () => {
      if (!dragging) return;
      dragging = false;
      setTimeout(() => { // po tym, jak gra skończy przesuwanie
        const all = store.get(WINDOWS_KEY) || {};
        all[key] = { left: el.offsetLeft, top: el.offsetTop };
        store.set(WINDOWS_KEY, all);
      }, 50);
    };
    ['pointerup', 'mouseup', 'touchend'].forEach((t) => document.addEventListener(t, save, true));
  }

  // Okno w stylu gry (jak okno motywu) – używane przez wołacza kolosów
  function openGameDialog(name, title, el, onClose) {
    const E = W.Engine;
    if (!engineReady()) return null;
    const wnd = E.windowManager.add({
      content: el, title, nameWindow: name,
      managePosition: { position: E.windowsData.position.CENTER },
      onclose() { wnd.$.remove(); if (onClose) onClose(); },
    });
    E.interface.get$alertsLayer().append(wnd.$);
    placeWindow(wnd, name);
    rememberWindowPosition(wnd, name);
    if (wnd.setWndOnPeak) wnd.setWndOnPeak(true);
    ['keydown', 'keyup', 'keypress'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));
    return { close() { wnd.$.remove(); if (onClose) onClose(); } };
  }

  /* ---------- 1. WOŁACZ NA KOLOSY ---------- */

  const colossus = (() => {
    // fragmenty nazw map (EN i PL) -> kolos; reszta map przez wybór i "zapamiętaj"
    const HINTS = [
      [['catacombs of ancient wrath'], 'Drakolisz'],
      [['marshy lair', 'abyss of cursed waves'], 'Umibozu'],
      [['insidious spider', 'insidious arach', 'arachin', 'podstepn'], 'Pająk'],
      [['amaimon', 'iciclehand', 'soplorek'], 'Sopel'],
      [['chimeric', 'chimeryczn', 'hydrokor'], 'Hydra'],
      [['regulus', 'metnook', 'murky-eyed', 'cloudyeye'], 'Regulus'],
      [['vashkar'], 'Ważka'],
      [['lulukav'], 'Kruk'],
      [['reuzen', 'reusen'], 'Reuzen'],
    ];
    const KNOWN = [
      'Madmen Cavern - Vestibule', 'Marshy Lair - Vestibule', 'Permafrost of Amaimon the Iciclehand - Vestibule',
      'Abyss of Chimeric Nature - Vestibule', 'Abyss of Reverie - Vestibule', 'Tomb of Cursed Croak - Vestibule',
      'Grotto of Insidious Spider - Vestibule', 'Grotto of Deadwood - Vestibule', 'Catacombs of Ancient Wrath - Vestibule',
    ].map(norm);
    const VESTIBULE = /vestibule|antechamber|przedsionek/;

    const lastSent = {};   // kolos -> czas ostatniego wezwania (blokada spamu)
    let lastMapKey = '';
    let dialog = null;

    function guess(mapName) {
      const n = norm(mapName);
      for (const [frags, c] of HINTS) if (frags.some((f) => n.includes(f))) return c;
      return '';
    }

    function isColossusMap(mapName) {
      const cfg = addons.colossus;
      if (cfg.ignored[mapName]) return false;
      if (cfg.maps[mapName]) return true;
      const n = norm(mapName);
      if (KNOWN.includes(n)) return true;
      if (VESTIBULE.test(n) && guess(mapName)) return true;
      // grota pająka bywa bez słowa "przedsionek" – byle nie komnata główna
      if (/insidious (spider|arach)/.test(n) && !/(main chamber|\b\d+(st|nd|rd|th) chamber\b)/.test(n)) return true;
      return false;
    }

    async function send(colossusName, mapName) {
      const cfg = addons.colossus;
      const hook = String(cfg.webhook || '').trim();
      if (!/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\//.test(hook)) {
        return 'Ustaw poprawny webhook Discorda w zakładce Kolosy.';
      }
      const key = colossusName + '|' + worldName();
      const cd = Math.max(0, Number(cfg.cooldown) || 0) * 60000;
      if (cd && lastSent[key] && Date.now() - lastSent[key] < cd) {
        const left = Math.ceil((cd - (Date.now() - lastSent[key])) / 60000);
        return `Wezwanie na ${colossusName} było przed chwilą – spróbuj za ${left} min.`;
      }
      const roleId = String(cfg.roles[colossusName] || '').replace(/\D/g, '');
      const h = heroData() || {};
      const payload = {
        content: `${roleId ? `<@&${roleId}> ` : ''}📣 **Zbieramy grupę na kolosa ${colossusName}!**`,
        allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] },
        username: 'Sąsiad',
        avatar_url: 'https://samequizy.pl/wp-content/uploads/2019/02/filing_images_952825540c11-18.jpg',
        embeds: [{
          color: 12320855,
          title: `Grupa na kolosa: ${colossusName}`,
          description: `Kto chętny na wspólne bicie?\n\n📍 **${mapName}**`,
          fields: [
            { name: '🌐 Świat', value: worldName(), inline: true },
            { name: '👤 Organizuje', value: String(cfg.nick || h.nick || '?'), inline: true },
            { name: '🧭 Pozycja', value: h.x != null ? `\`${h.x}, ${h.y}\`` : '—', inline: true },
          ],
          footer: { text: 'Dyktator manager • wezwanie na kolosa' },
          timestamp: new Date().toISOString(),
        }],
      };
      try {
        await postJson(hook, payload);
        lastSent[key] = Date.now();
        return '';
      } catch (e) {
        return 'Discord odrzucił wiadomość (' + e.message + '). Sprawdź webhook.';
      }
    }

    function prompt(mapName) {
      if (dialog) dialog.close();
      const cfg = addons.colossus;
      const preselected = cfg.maps[mapName] || guess(mapName);
      const el = document.createElement('div');
      el.className = 'mm-dlg';
      el.innerHTML = `
        <div class="mm-dlg-title">📣 Zbieramy grupę na kolosa?</div>
        <div class="mm-dlg-map">${esc(mapName)}</div>
        <select class="mm-select">
          <option value="">— wybierz kolosa —</option>
          ${COLOSSI.map((c) => `<option value="${esc(c)}"${c === preselected ? ' selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <div class="checkbox-custom c-checkbox">
          <input type="checkbox" id="mm-col-remember" checked>
          <label for="mm-col-remember" class="c-checkbox__label">Zapamiętaj kolosa dla tej mapy</label>
        </div>
        <div class="mm-dlg-status"></div>
        <div class="mm-dlg-buttons">
          <div class="button small mm-ignore"><div class="label">Nie pytaj tu</div></div>
          <div class="button small mm-later"><div class="label">Później</div></div>
          <div class="button small green mm-send"><div class="label">Wyślij na Discorda</div></div>
        </div>`;
      const status = el.querySelector('.mm-dlg-status');
      const select = el.querySelector('select');
      el.querySelector('.mm-later').addEventListener('click', () => dialog && dialog.close());
      el.querySelector('.mm-ignore').addEventListener('click', () => {
        cfg.ignored[mapName] = 1; delete cfg.maps[mapName]; saveAddons();
        gameMsg('Wołacz kolosów: nie będę pytać na tej mapie.');
        if (dialog) dialog.close();
      });
      el.querySelector('.mm-send').addEventListener('click', async () => {
        if (!select.value) { status.textContent = 'Najpierw wybierz kolosa.'; return; }
        if (el.querySelector('#mm-col-remember').checked) { cfg.maps[mapName] = select.value; delete cfg.ignored[mapName]; saveAddons(); }
        status.textContent = 'Wysyłam…';
        const err = await send(select.value, mapName);
        if (err) { status.textContent = err; return; }
        gameMsg(`Wysłano wezwanie na kolosa ${select.value} na Discorda.`);
        if (dialog) dialog.close();
      });
      dialog = openGameDialog('MM_COLOSSUS_CALL', 'Wołacz kolosów', el, () => { dialog = null; });
    }

    function check() {
      if (!addons.colossus.enabled) return;
      const m = currentMap();
      if (!m) return;
      const key = m.id + '|' + m.name;
      if (key === lastMapKey) return;
      lastMapKey = key;
      if (isColossusMap(m.name)) prompt(m.name);
    }

    return {
      start() { setInterval(check, 1500); },
      callHere() { const m = currentMap(); if (m) prompt(m.name); },
    };
  })();

  /* ---------- 2. NOTYFIKATOR LEGEND (efekty na mapie) ---------- */

  const legendFx = (() => {
    let overlay, canvas, ctx, raf = 0, stopAt = 0, startAt = 0, burstAt = 0, tick = 0, seenLoot = false;
    let particles = [], bolts = [], streaks = [], dots = [], elecPaths = [], comet = null, sprite = null;
    let parts = new Set(), effect = 'purple', fxColor = '#b44cff', cx = 0, cy = 0, lootR = 90, lastElec = 0;

    const EFFECTS = {
      glow: [], sparkle: ['sparkle', 'comet'], lightning: ['bolts'], neon: ['neon'],
      all: ['sparkle', 'comet', 'bolts', 'neon'],
      purple: ['crisp', 'sparkle', 'dots', 'orbit'],
      electric: ['elec', 'cglow', 'neon', 'stars', 'radial'],
      gold: ['crisp', 'rise', 'sparkle', 'stars'],
      promo: ['crisp', 'promoReveal', 'rise', 'sparkle', 'stars'],
      // nowe (wzorowane na animacjach z filmów)
      showcase: ['showcase', 'stars'],                                  // pokaz łupu na środku mapy
      galaxy: ['crisp', 'galaxy', 'sparkle'],                           // spiralne ramiona wokół okna łupów
      fireballs: ['fireballs', 'sparkle', 'stars'],                     // kule ognia krążące wokół okna łupów
      halloween: ['crisp', 'galaxy', 'fireballs', 'dots', 'sparkle'],   // wszystko z filmu naraz
    };
    const THEME_COLORS = { // [iskry, ramka, poświata]
      purple: ['#d02bff', '#ff4cff', '#d02bff99'],
      electric: ['#7fd0ff', '#ffffff', '#6fb8ff88'],
      gold: ['#ffc933', '#fff0a0', '#ffc93399'],
      promo: ['#ffd34e', '#fff3b0', '#ffc933bb'],
      showcase: ['#ffd34e', '#fff3b0', '#ffc93366'],
      galaxy: ['#c44dff', '#e07bff', '#b03cff99'],
      fireballs: ['#ffae42', '#ffd27a', '#ff8a1f66'],
      halloween: ['#c44dff', '#ff4cff', '#c44dff99'],
    };
    const RANDOM_POOL = ['purple', 'electric', 'gold', 'promo', 'showcase', 'galaxy', 'fireballs', 'halloween'];
    let fireSprite = null, whiteSprite = null, fireballs = [], showcaseEl = null, showcaseItems = [];

    const iconUrl = (icon) => (/^https?:/.test(icon) ? icon : ((W.CFG && W.CFG.a_ipath) || ITEM_CDN) + String(icon).replace(/^\//, ''));

    /* --- Galaktyka: 3 spiralne ramiona z iskier kręcące się wokół okna łupów --- */
    function drawGalaxy(now) {
      const t = (now - startAt) / 1000, fade = fadeAt(now, 900, 500);
      const R = Math.min(canvas.width, canvas.height) * 0.5, r0 = lootR * 0.8;
      const arm = (a, f) => {
        const th = t * 1.15 + a * (Math.PI * 2 / 3) + f * 3.3;
        const r = r0 + f * (R - r0);
        return [cx + Math.cos(th) * r * 1.4, cy + Math.sin(th) * r * 0.78];
      };
      for (let a = 0; a < 3; a++) {
        for (let k = 0; k < 140; k++) {
          const f = k / 140, [x, y] = arm(a, f);
          // ramię jest "chmurką": kilka przesuniętych punktów na każdy krok
          const spread = 4 + f * 14;
          const jx = Math.sin(k * 12.9898 + a) * spread, jy = Math.cos(k * 78.233 + a) * spread * 0.6;
          const sz = (1 - f) * 18 + 5 + Math.sin(k * 1.7 + t * 6) * 2;
          ctx.globalAlpha = fade * (1 - f * 0.85) * 0.55;
          ctx.drawImage(k % 5 === 0 ? whiteSprite : sprite, x + jx - sz / 2, y + jy - sz / 2, sz, sz);
        }
      }
      // migoczące iskry wzdłuż ramion
      if (now < stopAt - 1200 && particles.length < 3000) {
        for (let i = 0; i < 7; i++) {
          const [x, y] = arm((Math.random() * 3) | 0, Math.random());
          particles.push({ x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
            life: 1, decay: 0.02 + Math.random() * 0.03, r: 0.6 + Math.random() * 1.4, glint: Math.random() < 0.06 });
        }
      }
      ctx.globalAlpha = 1;
    }

    /* --- Ogniste kule: złote kule z ognistymi ogonami krążące po elipsach --- */
    function initFireballs() {
      fireballs = Array.from({ length: 4 }, (_, i) => ({
        ph: i * Math.PI / 2 + Math.random() * 0.4, sp: (i % 2 ? -1 : 1) * (1.4 + Math.random() * 0.5),
        rx: 1.55 + Math.random() * 0.35, ry: 0.85 + Math.random() * 0.25, tilt: (Math.random() - 0.5) * 0.6, trail: [],
      }));
    }
    function drawFireballs(now) {
      const t = (now - startAt) / 1000, fade = fadeAt(now, 700, 400), R = lootR * 1.2;
      fireballs.forEach((b) => {
        const th = b.ph + t * b.sp;
        const x0 = Math.cos(th) * R * b.rx, y0 = Math.sin(th) * R * b.ry;
        const x = cx + x0 * Math.cos(b.tilt) - y0 * Math.sin(b.tilt), y = cy + x0 * Math.sin(b.tilt) + y0 * Math.cos(b.tilt);
        b.trail.unshift([x, y]);
        if (b.trail.length > 34) b.trail.pop();
        // ogon: między zapisanymi punktami dorysowujemy pośrednie, żeby był gładki, a nie kropkowany
        for (let i = 0; i < b.trail.length - 1; i++) {
          const [ax, ay] = b.trail[i], [bx, by] = b.trail[i + 1];
          for (let s = 0; s < 3; s++) {
            const u = s / 3, f = 1 - (i + u) / b.trail.length, sz = 4 + f * 22;
            ctx.globalAlpha = fade * f * 0.6;
            ctx.drawImage(fireSprite, ax + (bx - ax) * u - sz / 2, ay + (by - ay) * u - sz / 2, sz, sz);
          }
        }
        ctx.globalAlpha = fade;
        ctx.drawImage(fireSprite, x - 18, y - 18, 36, 36);
        ctx.drawImage(whiteSprite, x - 8, y - 8, 16, 16);
        if (Math.random() < 0.35) particles.push({ x, y, vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.5) * 1.2 - 0.3,
          life: 1, decay: 0.04 + Math.random() * 0.04, r: 0.8 + Math.random() * 1.2 });
      });
      ctx.globalAlpha = 1;
    }

    /* --- Pokaz łupu: przedmiot na środku mapy, złote promienie, fale i napis "Zdobywasz" --- */
    function buildShowcase() {
      removeShowcase();
      const list = (showcaseItems.length ? showcaseItems : [{ name: 'Legenda', icon: '' }]).slice(0, 4);
      showcaseEl = document.createElement('div');
      showcaseEl.className = 'mm-showcase';
      showcaseEl.innerHTML = `
        <div class="mm-sc-items">${list.map(() => '<div class="mm-sc-card"><div class="mm-sc-rays"></div><div class="mm-sc-frame"></div></div>').join('')}</div>
        <div class="mm-sc-text">${list.map((it) => `<div>Zdobywasz: <b>[${esc(it.name)}]</b></div>`).join('')}</div>`;
      showcaseEl.querySelectorAll('.mm-sc-frame').forEach((fr, i) => {
        if (!list[i].icon) return;
        const img = document.createElement('img');
        img.addEventListener('error', () => img.remove());
        img.src = iconUrl(list[i].icon);
        fr.appendChild(img);
      });
      overlay.appendChild(showcaseEl);
    }
    function removeShowcase() { if (showcaseEl) { showcaseEl.remove(); showcaseEl = null; } }
    function drawShowcase(now) {
      const e = now - startAt, sx = canvas.width / 2, sy = canvas.height / 2 - 20;
      // dwie białe fale uderzeniowe na wejściu
      for (let i = 0; i < 2; i++) {
        const p = Math.max(0, Math.min(1, (e - i * 260) / 1100));
        if (!p || p >= 1) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 40 + p * Math.max(canvas.width, canvas.height) * 0.55, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5 * (1 - p) + 1;
        ctx.globalAlpha = (1 - p) * 0.8; ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 20;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      // złote błyski (gwiazdki z krzyżykiem) wokół przedmiotów
      if (now < stopAt - 900 && Math.random() < 0.5) {
        particles.push({ x: sx + (Math.random() - 0.5) * 360, y: sy + (Math.random() - 0.5) * 220, vx: 0, vy: -0.2,
          life: 1, decay: 0.015 + Math.random() * 0.02, r: 1.5 + Math.random() * 2, glint: true });
      }
      if (showcaseEl && now > stopAt - 700) showcaseEl.classList.add('out');
      ctx.globalAlpha = 1;
    }
    const GLOW = { purple: [45, 3, 25, 0], electric: [55, 4, 30, 1], gold: [60, 4, 30, 1] };
    const NEON = [
      { c: '#00e5ff', rx: 0.52, ry: 0.15, w: 3, s: 0.00035, p: 0.3 },
      { c: '#ff4cf0', rx: 0.60, ry: 0.18, w: 3, s: -0.00028, p: 2.1 },
      { c: '#ffe94c', rx: 0.48, ry: 0.12, w: 3, s: 0.00045, p: 4.0 },
      { c: '#ffffff', rx: 0.66, ry: 0.07, w: 16, s: 0.00022, p: 1.2, a: 0.3 },
    ];
    const ORB = [{ rot: 0.3, ph: 0, dir: 1 }, { rot: -0.3, ph: 2, dir: -1 }];

    const hexA = (hex, a) => {
      const n = parseInt(String(hex).slice(1, 7), 16) || 0;
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    };

    function ensureOverlay() {
      if (overlay && document.body.contains(overlay)) return;
      overlay = document.createElement('div');
      overlay.id = 'mm-leg-fx';
      canvas = document.createElement('canvas');
      overlay.appendChild(canvas);
      document.body.appendChild(overlay);
      ctx = canvas.getContext('2d');
    }

    // efekt rysujemy tylko na obszarze mapy gry
    function fitOverlay() {
      let r = { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const el = document.getElementById('GAME_CANVAS') || document.querySelector('.game-layer');
      if (el) { const b = el.getBoundingClientRect(); if (b.width > 100 && b.height > 100) r = b; }
      Object.assign(overlay.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      canvas.width = Math.max(1, Math.round(r.width));
      canvas.height = Math.max(1, Math.round(r.height));
    }

    function makeSprite(color) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.2, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.4, hexA(color, 0.6));
      gr.addColorStop(1, hexA(color, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return c;
    }

    function borderPoint(w, h) {
      const side = (Math.random() * 4) | 0;
      if (side === 0) return [Math.random() * w, 0];
      if (side === 1) return [w, Math.random() * h];
      if (side === 2) return [Math.random() * w, h];
      return [0, Math.random() * h];
    }

    function updateCenter() {
      const el = document.querySelector('.loot-wnd');
      if (el && overlay) {
        const b = el.getBoundingClientRect(), o = overlay.getBoundingClientRect();
        cx = b.left + b.width / 2 - o.left;
        cy = b.top + b.height / 2 - o.top;
        lootR = Math.hypot(b.width, b.height) / 2 + 10;
      } else {
        cx = canvas.width / 2; cy = canvas.height / 2; lootR = 90;
      }
    }

    function spawnSparkle(w, h) {
      const [x, y] = borderPoint(w, h);
      const a = Math.atan2(h / 2 - y, w / 2 - x) + (Math.random() - 0.5);
      const s = 0.5 + Math.random() * 1.5, big = Math.random() < 0.07;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: 0.008 + Math.random() * 0.012,
        r: big ? 2.4 + Math.random() * 1.2 : 0.7 + Math.random() * 1.7, glint: big });
    }
    function spawnRise(w, h) {
      const big = Math.random() < 0.1;
      particles.push({ x: Math.random() * w, y: h + 6, vx: (Math.random() - 0.5) * 0.6, vy: -(0.7 + Math.random() * 1.6),
        life: 1, decay: 0.004 + Math.random() * 0.006, r: big ? 2.4 + Math.random() * 1.2 : 0.8 + Math.random() * 1.6, glint: big });
    }
    function spawnStar(w, h) {
      particles.push({ x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, life: 1, decay: 0.01 + Math.random() * 0.02, r: 0.6 + Math.random() * 1.2 });
    }
    function spawnBurst() {
      const count = Math.min(110, Math.max(64, Math.round(Math.min(canvas.width, canvas.height) / 10)));
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, sp = 1.8 + Math.random() * 8.5, big = Math.random() < 0.18;
        particles.push({ x: cx + (Math.random() - 0.5) * 14, y: cy + (Math.random() - 0.5) * 14, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 1, decay: 0.022 + Math.random() * 0.026, r: big ? 2.5 + Math.random() * 2 : 1 + Math.random() * 1.8, glint: big });
      }
    }

    function drawParticles() {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx; p.y += p.vy; p.life -= p.decay;
        if (p.life <= 0) { particles[i] = particles[particles.length - 1]; particles.pop(); continue; }
        const sz = p.r * 5 * (0.45 + 0.55 * p.life);
        ctx.globalAlpha = Math.min(1, p.life * 1.2);
        ctx.drawImage(sprite, p.x - sz / 2, p.y - sz / 2, sz, sz);
        if (p.glint && p.life > 0.3) {
          const len = sz * 1.3;
          ctx.globalAlpha = p.life * 0.8;
          ctx.fillRect(p.x - len, p.y - 0.5, len * 2, 1);
          ctx.fillRect(p.x - 0.5, p.y - len, 1, len * 2);
        }
      }
      ctx.globalAlpha = 1;
    }

    function cometStep() {
      if (!comet) return;
      comet.t += 0.012;
      if (comet.t > 1) { comet = null; return; }
      const { t, w, y0, y1, amp } = comet;
      const x = t * w, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 3) * amp;
      for (let i = 0; i < 4; i++) {
        particles.push({ x, y, vx: (Math.random() - 0.5) * 0.8, vy: (Math.random() - 0.5) * 0.8, life: 1, decay: 0.015 + Math.random() * 0.02, r: 0.8 + Math.random() * 2 });
      }
    }

    function jag(x1, y1, x2, y2, disp, out) {
      if (disp < 3) { out.push([x2, y2]); return; }
      const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * disp, my = (y1 + y2) / 2 + (Math.random() - 0.5) * disp;
      jag(x1, y1, mx, my, disp / 2, out);
      jag(mx, my, x2, y2, disp / 2, out);
    }
    function makeBolt(w, h) {
      const [x1, y1] = borderPoint(w, h);
      const pts = [[x1, y1]];
      jag(x1, y1, w * (0.25 + Math.random() * 0.5), h * (0.25 + Math.random() * 0.5), Math.min(w, h) * 0.35, pts);
      return { pts, life: 1 };
    }
    function strokePath(pts) {
      ctx.beginPath();
      pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    function drawBolts() {
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= 0.08;
        if (b.life <= 0) { bolts.splice(i, 1); continue; }
        ctx.globalAlpha = b.life;
        ctx.lineJoin = 'round';
        [[6, '#7fd0ff', 18], [2, '#ffffff', 0]].forEach(([lw, col, blur]) => {
          ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.shadowColor = '#7fd0ff'; ctx.shadowBlur = blur;
          strokePath(b.pts);
        });
      }
      ctx.globalAlpha = 1;
    }

    function fadeAt(now, outMs, inMs) { return Math.max(0, Math.min(1, (stopAt - now) / outMs, (now - startAt) / inMs)); }

    function drawBurst(now) {
      const elapsed = now - burstAt;
      if (elapsed < 0 || elapsed > 1450) return;
      const t = elapsed / 1450, ease = 1 - Math.pow(1 - t, 3);
      const maxR = Math.max(lootR * 2.4, Math.min(canvas.width, canvas.height) * 0.48);
      const flash = Math.max(0, 1 - elapsed / 190);
      if (flash > 0) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.72);
        g.addColorStop(0, `rgba(255,255,255,${0.72 * flash})`);
        g.addColorStop(0.18, hexA(fxColor, 0.48 * flash));
        g.addColorStop(1, hexA(fxColor, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      for (let i = 0; i < 2; i++) {
        const local = Math.max(0, Math.min(1, (elapsed - i * 135) / 950));
        if (!local) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, lootR * 0.42 + (maxR - lootR * 0.42) * (1 - Math.pow(1 - local, 2)), 0, Math.PI * 2);
        ctx.strokeStyle = i === 0 ? '#ffffff' : fxColor;
        ctx.lineWidth = (i === 0 ? 4 : 2) * (1 - local) + 0.8;
        ctx.globalAlpha = (1 - local) * 0.9;
        ctx.shadowColor = fxColor; ctx.shadowBlur = 22 * (1 - local);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      for (let i = 0; i < 30; i++) {
        const a = (Math.PI * 2 * i / 30) + 0.04 * Math.sin(i * 13.2);
        const inner = lootR * (0.32 + ease * 0.32), outer = inner + (maxR - lootR) * (0.2 + 0.8 * ease);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        ctx.strokeStyle = i % 5 === 0 ? '#ffffff' : fxColor;
        ctx.lineWidth = i % 5 === 0 ? 2.2 : 1;
        ctx.globalAlpha = Math.max(0, 0.72 * (1 - t) * (0.65 + 0.35 * Math.sin(elapsed / 38 + i)));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function drawPromo(now) {
      const elapsed = now - burstAt;
      if (elapsed < 0 || elapsed > 5400) return;
      const fade = Math.min(1, elapsed / 90) * Math.pow(Math.max(0, 1 - elapsed / 5400), 1.25);
      const maxR = Math.hypot(canvas.width, canvas.height) * 0.78, pulse = 1 - Math.exp(-elapsed / 110);
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 48; i++) {
        const a = i * Math.PI * 2 / 48 + elapsed * 0.00011;
        const inner = lootR * (0.7 + 0.16 * pulse), outer = maxR * (0.78 + 0.22 * Math.sin(i * 7.1) ** 2), half = i % 4 === 0 ? 0.042 : 0.022;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a - half) * outer, Math.sin(a - half) * outer);
        ctx.lineTo(Math.cos(a + half) * outer, Math.sin(a + half) * outer);
        ctx.closePath();
        const ray = ctx.createLinearGradient(Math.cos(a) * inner, Math.sin(a) * inner, Math.cos(a) * outer, Math.sin(a) * outer);
        ray.addColorStop(0, 'rgba(255,255,230,0.52)');
        ray.addColorStop(0.18, i % 4 === 0 ? 'rgba(255,218,96,0.46)' : 'rgba(255,206,70,0.24)');
        ray.addColorStop(1, 'rgba(255,190,40,0)');
        ctx.fillStyle = ray;
        ctx.globalAlpha = fade * (i % 3 === 0 ? 0.9 : 0.68);
        ctx.fill();
      }
      for (let i = 0; i < 3; i++) {
        const p = ((elapsed / 1450) + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, lootR * (0.9 + p * 4.4), 0, Math.PI * 2);
        ctx.strokeStyle = i === 0 ? '#fff3b0' : '#ffc943';
        ctx.lineWidth = 2.5 * (1 - p) + 0.5;
        ctx.globalAlpha = fade * (1 - p) * 0.72;
        ctx.shadowColor = '#ffc943'; ctx.shadowBlur = 18;
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }

    function orbitStep(now) {
      if (particles.length > 3500) return;
      const t = Math.max(0, now - startAt) / 1000, rx = canvas.width * 0.30, ry = canvas.height * 0.16;
      ORB.forEach((o) => {
        for (let h = 0; h < 6; h++) {
          const a = t * 1.5 * o.dir + h * (Math.PI * 2 / 6) + o.ph;
          const x0 = Math.cos(a) * rx, y0 = Math.sin(a) * ry;
          const x = cx + x0 * Math.cos(o.rot) - y0 * Math.sin(o.rot), y = cy + x0 * Math.sin(o.rot) + y0 * Math.cos(o.rot);
          for (let i = 0; i < 4; i++) {
            const big = Math.random() < 0.08;
            particles.push({ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6,
              life: 1, decay: 0.012 + Math.random() * 0.02, r: big ? 2.4 + Math.random() * 1.4 : 0.8 + Math.random() * 1.7, glint: big });
          }
        }
      });
    }
    function drawRing(now) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.45 * fadeAt(now, 600, 300);
      ctx.beginPath(); ctx.arc(cx, cy, lootR, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function dotStep(w, h, live) {
      for (let i = dots.length - 1; i >= 0; i--) {
        const c = dots[i], ca = Math.cos(c.a), sa = Math.sin(c.a);
        c.x += ca * c.sp; c.y += sa * c.sp; c.acc += c.sp;
        while (c.acc >= 7) {
          c.acc -= 7;
          particles.push({ x: c.x - ca * c.acc, y: c.y - sa * c.acc, vx: 0, vy: 0, life: 1, decay: 0.014, r: 1 + Math.random() * 0.8 });
        }
        if (c.x < -40 || c.y < -40 || c.x > w + 40 || c.y > h + 40) dots.splice(i, 1);
      }
      if (live && dots.length < 2 && Math.random() < 0.012) {
        const [x, y] = borderPoint(w, h);
        const tx = cx + (Math.random() - 0.5) * w * 0.5, ty = cy + (Math.random() - 0.5) * h * 0.5;
        dots.push({ x, y, a: Math.atan2(ty - y, tx - x), sp: 9 + Math.random() * 8, acc: 0 });
      }
    }
    function drawStreaks(live) {
      if (live) for (let k = 0; k < 2; k++) if (Math.random() < 0.45) {
        const a = Math.random() * Math.PI * 2, r0 = lootR + Math.random() * 40;
        streaks.push({ x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0, a, len: 12 + Math.random() * 30, sp: 5 + Math.random() * 9, life: 1 });
      }
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#ffffff'; ctx.shadowColor = '#bfe8ff'; ctx.shadowBlur = 6;
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        s.x += Math.cos(s.a) * s.sp; s.y += Math.sin(s.a) * s.sp; s.life -= 0.025;
        if (s.life <= 0) { streaks.splice(i, 1); continue; }
        ctx.globalAlpha = s.life * 0.9;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(s.a) * s.len, s.y + Math.sin(s.a) * s.len); ctx.stroke();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    function drawCenterGlow(now) {
      const t = Math.max(0, now - startAt) / 1000, fade = fadeAt(now, 800, 300), R = canvas.height * 0.55;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, 'rgba(210,240,255,0.75)'); g.addColorStop(0.35, 'rgba(90,170,255,0.38)'); g.addColorStop(1, 'rgba(60,120,255,0)');
      ctx.globalAlpha = fade * (0.75 + 0.25 * Math.sin(t * 5));
      ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#cfeaff'; ctx.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const ph = ((t * 0.45) + k / 3) % 1;
        ctx.globalAlpha = fade * (1 - ph) * 0.35;
        ctx.beginPath(); ctx.arc(cx, cy, ph * R, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function jagLine(x1, y1, x2, y2, disp) {
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 110)), pts = [[x1, y1]];
      for (let i = 0; i < n; i++) jag(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, x1 + (x2 - x1) * (i + 1) / n, y1 + (y2 - y1) * (i + 1) / n, disp, pts);
      return pts;
    }
    function drawElectricBorder(now) {
      const w = canvas.width, h = canvas.height;
      if (now - lastElec > 60) {
        lastElec = now;
        const E = [[0, 0, w, 0, 0, 1], [w, 0, w, h, -1, 0], [w, h, 0, h, 0, -1], [0, h, 0, 0, 1, 0]];
        elecPaths = E.map(([x1, y1, x2, y2]) => jagLine(x1, y1, x2, y2, 34));
        for (let k = 0; k < 4; k++) {
          const [x1, y1, x2, y2, nx, ny] = E[(Math.random() * 4) | 0];
          const t = Math.random(), sx = x1 + (x2 - x1) * t, sy = y1 + (y2 - y1) * t, L = 50 + Math.random() * 70;
          elecPaths.push(jagLine(sx, sy, sx + nx * L + (Math.random() - 0.5) * 40, sy + ny * L + (Math.random() - 0.5) * 40, 26));
        }
      }
      const fade = fadeAt(now, 600, 200);
      [[5, '#7fd0ff', 16, 0.8], [1.5, '#ffffff', 0, 1]].forEach(([lw, col, blur, al]) => {
        ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.shadowColor = '#7fd0ff'; ctx.shadowBlur = blur; ctx.globalAlpha = al * fade;
        elecPaths.forEach(strokePath);
      });
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    function drawNeon(now) {
      const w = canvas.width, h = canvas.height, fade = fadeAt(now, 800, 400);
      NEON.forEach((n) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(n.p + (now - startAt) * n.s);
        ctx.globalAlpha = (n.a || 0.9) * fade;
        ctx.strokeStyle = n.c; ctx.shadowColor = n.c; ctx.shadowBlur = 18; ctx.lineWidth = n.w;
        ctx.beginPath(); ctx.ellipse(0, 0, w * n.rx, h * n.ry, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      });
    }

    function frame(now) {
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      if (now - startAt < 500 || (tick++ & 15) === 0) {
        updateCenter();
        const present = !!document.querySelector('.loot-wnd');
        if (present) seenLoot = true;
        else if (seenLoot && stopAt - now > 800) stopAt = now + 800; // okno łupów zamknięte – wygaszamy
      }
      const live = now < stopAt - 1200;
      if (parts.has('promoReveal')) drawPromo(now);
      if (parts.has('showcase')) drawShowcase(now);
      else drawBurst(now);
      if (parts.has('galaxy')) drawGalaxy(now);
      if (parts.has('fireballs')) drawFireballs(now);
      if (parts.has('cglow')) drawCenterGlow(now);
      if (parts.has('neon')) drawNeon(now);
      if (parts.has('elec')) drawElectricBorder(now);
      if (parts.has('orbit')) { if (live) orbitStep(now); drawRing(now); }
      if (parts.has('dots')) dotStep(w, h, live);
      if (parts.has('radial')) drawStreaks(live);
      if (parts.has('stars') && live) for (let k = 0; k < 2; k++) if (Math.random() < (effect === 'electric' ? 0.55 : 0.15)) spawnStar(w, h);
      if (parts.has('rise') && live) for (let k = 0; k < 2; k++) if (Math.random() < 0.5) spawnRise(w, h);
      if (parts.has('sparkle') && live && Math.random() < (effect === 'gold' ? 0.25 : 0.6)) spawnSparkle(w, h);
      if (parts.has('comet')) {
        if (live && !comet && Math.random() < 0.01) comet = { t: 0, w, y0: Math.random() * h, y1: Math.random() * h, amp: 40 + Math.random() * 80 };
        cometStep();
      }
      if (parts.has('bolts') && now < stopAt - 800 && Math.random() < 0.1) {
        bolts.push(makeBolt(w, h));
        if (Math.random() < 0.4) bolts.push(makeBolt(w, h));
      }
      drawParticles();
      drawBolts();
      if (now < stopAt) raf = requestAnimationFrame(frame);
      else stop();
    }

    function stop() {
      cancelAnimationFrame(raf);
      particles = []; bolts = []; streaks = []; dots = []; comet = null; fireballs = [];
      removeShowcase();
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (overlay) overlay.classList.remove('on');
    }

    // items: [{ name, icon }] – zdobyte legendy (używa ich "Pokaz łupu")
    function play(name, items) {
      const cfg = addons.legend;
      ensureOverlay();
      fitOverlay();
      showcaseItems = Array.isArray(items) ? items : [];
      let e = name || cfg.effect;
      if (e === 'random') e = RANDOM_POOL[(Math.random() * RANDOM_POOL.length) | 0];
      if (!EFFECTS[e]) e = 'purple';
      effect = e;
      parts = new Set(EFFECTS[e]);
      let th = THEME_COLORS[e];
      const custom = cfg.useAccent ? settings.accent : cfg.color;
      if (cfg.useAccent) th = [custom, custom, custom + '99'];
      fxColor = th ? th[0] : custom;
      sprite = makeSprite(fxColor);
      fireSprite = makeSprite(cfg.useAccent ? fxColor : '#ff9a2e');
      whiteSprite = makeSprite('#ffffff');
      particles = []; bolts = []; streaks = []; dots = []; comet = null; elecPaths = []; lastElec = 0;
      if (parts.has('fireballs')) initFireballs();
      removeShowcase();
      const g = GLOW[e] || [90, 8, 40, 1];
      overlay.style.setProperty('--gb1', g[0] + 'px');
      overlay.style.setProperty('--gs1', g[1] + 'px');
      overlay.style.setProperty('--gb2', g[2] + 'px');
      overlay.style.setProperty('--gs2', g[3] + 'px');
      overlay.style.setProperty('--fx', th ? th[2] : (e === 'lightning' ? '#7fd0ff' : custom));
      overlay.style.setProperty('--fxb', th ? th[1] : custom);
      document.documentElement.style.setProperty('--mm-legc', fxColor);
      overlay.classList.toggle('crisp', parts.has('crisp'));
      overlay.classList.add('on');
      cancelAnimationFrame(raf);
      startAt = performance.now();
      burstAt = startAt + 65;
      stopAt = startAt + Math.max(3, Number(cfg.duration) || 8) * 1000;
      tick = 0; seenLoot = false;
      updateCenter();
      if (parts.has('showcase')) buildShowcase();
      else spawnBurst();
      raf = requestAnimationFrame(frame);
    }

    // podgląd z konsoli przeglądarki (F12), np. mmLegendTest('galaxy')
    W.mmLegendTest = (name) => play(name, [{ name: 'Testowa Legenda', icon: 'hel/helm771.gif' }]);

    return { play, stop };
  })();

  const legend = (() => {
    let pending = [];
    let hooked = false;

    function playSound() {
      const cfg = addons.legend;
      if (!cfg.sound || !cfg.soundUrl) return;
      try {
        const a = new Audio(cfg.soundUrl);
        a.volume = Math.max(0, Math.min(1, Number(cfg.volume) || 0.5));
        a.play().catch(() => {});
      } catch (e) { /* zły adres */ }
    }

    // items: [{ name, icon }]
    function notify(items) {
      const cfg = addons.legend;
      if (cfg.alert) items.forEach((it) => gameMsg(String(cfg.alertText || '{leg}').replace('{leg}', it.name)));
      playSound();
      legendFx.play(null, items);
    }

    // wywoływane przez grę dla każdego nowego przedmiotu w oknie łupów
    function onItem(personal, item, finish) {
      if (!addons.legend.enabled || !item) return;
      const h = heroData();
      if (personal && h && item.own != null && String(item.own) !== String(h.id)) return;
      const legendary = item.itemTypeName === 'legendary' || /rarity=legendary/.test(String(item.stat || ''));
      if (legendary) pending.push({ name: item.name || 'Legenda', icon: item.icon || '' });
      if (finish && pending.length) { notify(pending); pending = []; }
    }

    // zapas: gdyby gra nie miała Engine.items.fetch – czytamy pakiety jak w starym dodatku
    function hookPackets() {
      const comm = W.Engine && W.Engine.communication;
      if (!comm || comm.__mmLegHooked || typeof comm.parseJSON !== 'function') return false;
      const orig = comm.parseJSON;
      comm.parseJSON = function (data) {
        const res = orig.apply(this, arguments);
        try {
          if (addons.legend.enabled && data && data.loot && data.item) {
            const legs = Object.values(data.item).filter((i) => /rarity=legendary/.test(String(i.stat || '')));
            if (legs.length) notify(legs.map((i) => ({ name: i.name, icon: i.icon || '' })));
          }
        } catch (e) { /* ignore */ }
        return res;
      };
      comm.__mmLegHooked = true;
      return true;
    }

    function hook() {
      if (hooked) return true;
      const E = W.Engine;
      if (!E || !E.items) return false;
      if (typeof E.items.fetch === 'function' && E.itemsFetchData) {
        const loot = E.itemsFetchData.FETCH_NEW_LOOT_ITEM || { loc: 'l' };
        const ploot = E.itemsFetchData.FETCH_NEW_PERSONAL_LOOT_ITEM || { loc: 'k' };
        // własne klucze – nie podmieniamy wbudowanego notyfikatora gry
        E.items.fetch({ loc: loot.loc, k: 'MM_LEGEND_LOOT' }, (item, finish) => onItem(false, item, finish));
        E.items.fetch({ loc: ploot.loc, k: 'MM_LEGEND_PLOOT' }, (item, finish) => onItem(true, item, finish));
        hooked = true;
        return true;
      }
      hooked = hookPackets();
      return hooked;
    }

    return {
      start() {
        const t = setInterval(() => { if (hook()) clearInterval(t); }, 1000);
        setTimeout(() => clearInterval(t), 120000);
      },
      // Pełny test – tak samo jak test wbudowany w grę (LnNotifier.test): otwiera prawdziwe okno łupów
      // z testową legendą, a ta przechodzi całą drogę wykrywania (Engine.items.fetch -> efekt -> dźwięk).
      // Wszystko dzieje się tylko w przeglądarce; okno samo zniknie po ~15 s.
      test() {
        const E = W.Engine;
        try {
          if (!hooked) hook();
          const d = E && E.communication && E.communication.dispatcher;
          const eq = E && E.heroEquipment;
          const t = eq && typeof eq.getItemBySt === 'function' ? (eq.getItemBySt(20) || eq.getItemBySt(1) || eq.getItemBySt(2)) : null;
          if (!d || typeof d.on_loot !== 'function' || typeof d.on_item !== 'function' || !t) throw new Error('brak API');
          const h = heroData() || {};
          const item = { 1: {
            id: 1, hid: t.hid, tpl: t.tpl, name: 'Testowa Legenda', own: t.own != null ? t.own : h.id, loc: 'l',
            icon: t.icon, x: t.x, y: t.y, cl: t.cl, pr: t.pr, st: t.st, prc: 'zl',
            stat: 'bag=42;permbound;soulbound;rarity=legendary',
          } };
          const loot = { endTs: parseInt(E.getEv(), 10) + 15, init: 1, source: 'fight', states: { 1: 1 } };
          const wasEnabled = addons.legend.enabled;
          addons.legend.enabled = true; // test działa też przy wyłączonym dodatku
          d.on_loot(loot, { item });
          d.on_item(item);
          setTimeout(() => { addons.legend.enabled = wasEnabled; }, 1500);
        } catch (e) {
          // starsza wersja gry albo brak ekwipunku – sam efekt i komunikat
          notify([{ name: 'Testowa Legenda', icon: 'hel/helm771.gif' }]);
        }
      },
    };
  })();

  /* ---------- 3. KLEPANIE ŁUPÓW Z TYTANÓW ---------- */

  const TITAN_LOOT = [
    { id: 'orlica', name: 'Dziewicza Orlica', mapId: 1800, aliases: ['migotliwa pieczara', 'glimmering cave'], items: [
      ['hel/helm788.gif', 'Czapka m', 'Korona z ptasiego pierza'], ['hel/helm786.gif', 'Czapka p/w', 'Przesłona złotych skrzydeł'],
      ['hel/helm787.gif', 'Czapka b/h/t', 'Czerep powietrznej dominacji'], ['pie/pierscien890.gif', 'Pierek p/w', 'Złote Pisklę'],
      ['pie/pierscien889.gif', 'Pierek b/h', 'Bursztynowy sygnet harpii'], ['pie/pierscien891.gif', 'Pierek m/t', 'Błyskotka z Ventum Avem'],
      ['nas/harpiat_amulet3.gif', 'Naszyj', 'Klejnot północnego sztormu'] ] },
    { id: 'krolik', name: 'Zabójczy Królik', mapId: 1745, aliases: ['grota caerbannoga - leze bestii', 'caerbannog cave'], items: [
      ['but/kbunny_buty2.gif', 'Buty', 'Bambosze z Zabójczego Królika'], ['pie/pierscien885.gif', 'Pierek w', 'Para zabójczych zębów'],
      ['pie/pierscien883.gif', 'Pierek b/h/t', 'Sygnet króliczej przemiany'], ['pie/pierscien884.gif', 'Pierek m/p', 'Puszysty ogonek'],
      ['sur/krolik_craft_01.gif', 'Pomka b/m', 'Przemoc właściwa systemowi'], ['sur/krolik_craft_03.gif', 'Tarcza p/w', 'Końskie kokosy'],
      ['sur/krolik_craft_02.gif', 'Strzały h/t', 'Para morderczych uszu'] ] },
    { id: 'baulus', name: 'Renegat Baulus', mapId: 6950, aliases: ['bandyckie chowisko - skarbiec', 'bandit camp - treasury'], items: [
      ['but/buty982.gif', 'Buty', 'Obuwie władcy olbrzymów'], ['nas/naszyjnik978.gif', 'Naszyj b/w', 'Symbol zakazanej miłości'],
      ['nas/naszyjnik977.gif', 'Naszyj m/p/t', 'Wyrok boskiego sądu'], ['nas/naszyjnik979.gif', 'Naszyj h', 'Skurczona czaszka olbrzyma'],
      ['sur/renegat_craft_03.gif', 'Tarcza p/w', 'Metalowa powieka Anariel'], ['sur/renegat_craft_01.gif', 'Pomka b/t', 'Zawiniątko z ery bogów'],
      ['sur/renegat_craft_02.gif', 'Pomka m/h', 'Niezniszczalne łańcuchy'] ] },
    { id: 'arcymag', name: 'Piekielny Arcymag', mapId: 7061, aliases: ['wulkan politraki - piekielne czelusci', 'politraki volcano - infernal depths'], items: [
      ['hel/helm972.gif', 'Czapka b/h/t', 'Czerep toczącej się lawy'], ['hel/helm974.gif', 'Czapka m', 'Kaptur ognia piekielnego'],
      ['hel/helm973.gif', 'Czapka p/w', 'Kask władcy feniksów'], ['but/buty1002.gif', 'Buty', 'Krok gniewnych erupcji'],
      ['nas/naszyjnik1014.gif', 'Naszyj m/p/t', 'Magmowa pieczęć kreatora'], ['nas/naszyjnik1013.gif', 'Naszyj b/h', 'Kolczatka więźnia wulkanu'],
      ['nas/naszyjnik1015.gif', 'Naszyj w', 'Pięć kryształów mocy'] ] },
    { id: 'versus', name: 'Versus Zoons', mapId: 7478, aliases: ['lokum zlych goblinow - pracownia', "evil goblins' lair - workshop"], items: [
      ['hel/helm1342.gif', 'Czapka b/w', 'Spalinowy kask goblina'], ['hel/helm1343.gif', 'Czapka m/p', 'Maska z systemem chłodzenia'],
      ['hel/helm1344.gif', 'Czapka h/t', 'Hełm antyiperytowy'], ['but/buty1182.gif', 'Buty p/w', 'Ciężkie zawieszenie maszyny'],
      ['but/buty1183.gif', 'Buty b/h', 'Proteza gładkolufowa'], ['but/buty1181.gif', 'Buty m/t', 'Mobilne agregatory prądotwórcze'],
      ['nas/naszyjnik1226.gif', 'Naszyj', 'Minutowy zapalnik bombowy'] ] },
    { id: 'lowczyni', name: 'Łowczyni Wspomnień', mapId: 6058, aliases: ['zrodlo wspomnien', 'source of memories'], items: [
      ['but/buty730.gif', 'Buty m/p', 'Pamięć śnieżnych władców'], ['but/buty728.gif', 'Buty b/h/t', 'Krwawe echo wojny'],
      ['but/buty729.gif', 'Buty w', 'Wspomnienie starożytnych'], ['rek/rekawice804.gif', 'Łapy p/w', 'Atrybut pani wspomnień'],
      ['rek/rekawice811.gif', 'Łapy b/h', 'Kajdany zapomnienia'], ['rek/rekawice810.gif', 'Łapy m/t', 'Palce przeszłości'],
      ['nas/naszyjnik735.gif', 'Naszyj', 'Uwięziona świadomość półolbrzymki'] ] },
    { id: 'przyzywacz', name: 'Przyzywacz Demonów', mapId: 5947, aliases: ['komnata krwawych obrzedow', 'chamber of blood rituals'], items: [
      ['hel/helm586.gif', 'Czapka m', 'Czarna maska bachanalii'], ['hel/helm587.gif', 'Czapka b/h/t', 'Demoniczne tabernakulum'],
      ['hel/helm585.gif', 'Czapka p/w', 'Klatka niezwykłej rozkoszy'], ['pie/pierscien810.gif', 'Pierek', 'Symbol demonicznego oddania'],
      ['nas/naszyjnik1268.gif', 'Naszyj m', 'Serce Thinkusa'], ['nas/naszyjnik1267.gif', 'Naszyj p/t', 'Dwulicowość Bestii'],
      ['nas/naszyjnik1269.gif', 'Naszyj t/h/w', 'Więzienie Demonów'] ] },
    { id: 'maddok', name: 'Maddok Magua', mapId: 7849, aliases: ['nora jaszczurzych koszmarow - zrodlo', 'lizard nightmares den - source'], items: [
      ['but/buty1346.gif', 'Buty p/w', 'Obuwie jedności z naturą'], ['but/buty1344.gif', 'Buty b/h', 'Krok torfowego dywanu'],
      ['but/buty1345.gif', 'Buty m/t', 'Trzcinowe pantofle Maddoka'], ['rek/rekawice1360.gif', 'Łapy', 'Oczeretowe pazury Maddoka'],
      ['nas/naszyjnik1321.gif', 'Naszyj m/p', 'Kłącza i wodorosty'], ['nas/naszyjnik1322.gif', 'Naszyj w', 'Amulet bagiennych rybaków'],
      ['nas/naszyjnik1320.gif', 'Naszyj b/h/t', 'Oko aligatora'] ] },
    { id: 'tezcatlipoca', name: 'Tezcatlipoca', mapId: 5710, aliases: ['teotihuacan'], items: [
      ['hel/helm728.gif', 'Czapka', 'Boska korona Tezcatlipoki'], ['rek/rekawice472.gif', 'Łapy m', 'Szpony pożeracza serc'],
      ['rek/rekawice473.gif', 'Łapy b/h/t', 'Łapy boskiego jaguara'], ['rek/rekawice471.gif', 'Łapy p/w', 'Pazury Tzayanatl'],
      ['pie/maho_pier03.gif', 'Pierek b/h', 'Kościany sygnet szamana'], ['pie/maho_pier01.gif', 'Pierek p/w', 'Szmaragdowe serce demona'],
      ['pie/maho_pier02.gif', 'Pierek m/t', 'Lodowe oko bogów'] ] },
    { id: 'barbatos', name: 'Barbatos Smoczy Strażnik', mapId: 3313, aliases: ['sala zrujnowanej swiatyni', 'hall of the ruined temple'], items: [
      ['but/buty835.gif', 'Buty p/w', 'Stalowe podeszwy Hebrehotha'], ['but/buty837.gif', 'Buty m', 'Piaskowe szpony smoka'],
      ['but/buty836.gif', 'Buty b/h/t', 'Parszywe obuwie świętokradcy'], ['pie/pierscien848.gif', 'Pierek', 'Perła Pustyni'],
      ['nas/naszyjnik824.gif', 'Naszyj w', 'Medalion gadziej mutacji'], ['nas/naszyjnik823.gif', 'Naszyj m/p', 'Kolia smoczego kapłana'],
      ['nas/naszyjnik822.gif', 'Naszyj b/h/t', 'Ognista pieczęć Barbatosa'] ] },
    { id: 'tanroth', name: 'Tanroth', mapId: 2758, aliases: ['sala tronowa', 'ice throne room'], items: [
      ['hel/helm771.gif', 'Czapka p/w', 'Czarna stal Tanrotha'], ['hel/helm769.gif', 'Czapka m/t', 'Kaptur szronowych miraży'],
      ['hel/helm770.gif', 'Czapka b/h', 'Kask mroźnego nieboskłonu'], ['rek/rekawice848.gif', 'Łapy b/w', 'Chwyt głębokiej martwicy'],
      ['rek/rekawice846.gif', 'Łapy m/p', 'Dłonie śnieżnych lawin'], ['rek/rekawice847.gif', 'Łapy h/t', 'Dotyk nagłej krystalizacji'],
      ['nas/naszyjnik836.gif', 'Naszyj', 'Artefakt minionej ery'] ] },
  ];
  const ITEM_CDN = 'https://micc.garmory-cdn.cloud/obrazki/itemy/';

  const lootPanel = (() => {
    let el = null;
    let shownTitan = null;
    let previewTitan = null; // podgląd z zakładki ustawień (poza mapą tytana)
    let previewMapKey = '';

    function findTitan() {
      const m = currentMap();
      if (!m) return null;
      const n = norm(m.name);
      return TITAN_LOOT.find((t) => String(t.mapId) === m.id || t.aliases.some((a) => n.includes(norm(a)))) || null;
    }

    // Panel wisi w warstwie interfejsu, tuż nad polem wpisywania czatu (gdziekolwiek ono jest).
    // Okno czatu gry ma z-index 100, więc panel nie może siedzieć w jego kolumnie – byłby pod spodem.
    // Gdy czat jest schowany – panel stoi w lewym dolnym rogu mapy.
    function place() {
      const layer = document.querySelector('.interface-layer');
      if (!layer) return;
      if (el.parentElement !== layer) layer.appendChild(el);
      const lr = layer.getBoundingClientRect();
      const scale = (lr.width / layer.offsetWidth) || 1; // gra potrafi skalować interfejs
      const input = [...document.querySelectorAll('.new-chat-window .chat-input-wrapper')].find((x) => x.offsetWidth > 100);
      if (input) {
        const r = input.getBoundingClientRect();
        el.classList.remove('mm-loot--map');
        el.style.left = ((r.left - lr.left) / scale + 4) + 'px';
        el.style.width = (r.width / scale - 8) + 'px';
        el.style.bottom = ((lr.bottom - r.top) / scale + 4) + 'px';
      } else {
        el.classList.add('mm-loot--map');
        const gl = layer.querySelector('.game-layer');
        el.style.left = ((gl ? gl.offsetLeft : 0) + 8) + 'px';
        el.style.width = '';
        el.style.bottom = '';
      }
    }

    function render(titan) {
      const cfg = addons.loot;
      el.innerHTML = `
        <div class="mm-loot-head">
          <span class="mm-loot-title">Łup: ${esc(titan.name)}</span>
          <button type="button" class="mm-loot-btn mm-loot-toggle" title="Zwiń / rozwiń">${cfg.collapsed ? '+' : '−'}</button>
        </div>
        <div class="mm-loot-body">
          <div class="mm-loot-grid">
            ${titan.items.map(([icon, label, name], i) => `
              <button type="button" class="mm-loot-item${cfg.selected[titan.id] === i ? ' selected' : ''}" data-i="${i}" title="${esc(name)} (legendarny)">
                <span class="mm-loot-icon" style="background-image:url('${ITEM_CDN}${icon}')"></span>
                <span class="mm-loot-label">${esc(label)}</span>
              </button>`).join('')}
          </div>
          <div class="mm-loot-status">Kliknij przedmiot, aby zgłosić go na czacie grupowym.</div>
        </div>`;
      el.classList.toggle('collapsed', !!cfg.collapsed);
      el.querySelector('.mm-loot-toggle').addEventListener('click', () => {
        cfg.collapsed = !cfg.collapsed; saveAddons();
        el.classList.toggle('collapsed', cfg.collapsed);
        el.querySelector('.mm-loot-toggle').textContent = cfg.collapsed ? '+' : '−';
      });
      const status = el.querySelector('.mm-loot-status');
      el.querySelectorAll('.mm-loot-item').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.dataset.i);
        const [, label] = titan.items[i];
        el.querySelectorAll('.mm-loot-item').forEach((x) => x.classList.toggle('selected', x === b));
        cfg.selected[titan.id] = i; saveAddons();
        const err = sendToParty(String(cfg.prefix || '') + label);
        status.textContent = err || `Wysłano na czat grupowy: ${cfg.prefix || ''}${label}`;
      }));
      // klik w panel nie może ruszać postaci ani czatu
      ['mousedown', 'mouseup', 'click', 'wheel'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));
    }

    function update() {
      const m = currentMap();
      const mapKey = m ? m.id + '|' + m.name : '';
      if (previewTitan && mapKey !== previewMapKey) previewTitan = null; // podgląd znika po zmianie mapy
      const titan = addons.loot.enabled ? (findTitan() || previewTitan) : previewTitan;
      if (!titan) {
        if (el) { el.remove(); el = null; shownTitan = null; }
        return;
      }
      if (!el) { el = document.createElement('div'); el.className = 'mm-loot'; }
      if (shownTitan !== titan.id) { render(titan); shownTitan = titan.id; }
      place();
    }

    return {
      start() { setInterval(update, 1000); window.addEventListener('resize', () => { if (el) place(); }); },
      preview(id) {
        const m = currentMap();
        previewMapKey = m ? m.id + '|' + m.name : '';
        previewTitan = TITAN_LOOT.find((t) => t.id === id) || null;
        shownTitan = null;
        update();
      },
      refresh() { shownTitan = null; update(); },
    };
  })();

  /* ---------- zakładki dodatków w oknie ustawień ---------- */

  function cbx(id, label) {
    return `<div class="checkbox-custom c-checkbox"><input type="checkbox" id="${id}"><label for="${id}" class="c-checkbox__label">${label}</label></div>`;
  }

  function buildColossusPane() {
    const cfg = addons.colossus;
    const el = document.createElement('div');
    el.innerHTML = `
      <div class="mm-h">Wołacz na kolosy</div>
      ${cbx('mm-col-on', 'Pytaj automatycznie w przedsionkach kolosów')}
      <label class="mm-field"><span>Webhook Discorda (kanał kolosów)</span><input type="text" class="mm-col-hook" placeholder="https://discord.com/api/webhooks/..."></label>
      <div class="mm-buttons mm-hook-buttons">
        <div class="button small green mm-col-save"><div class="label">Zapisz webhook</div></div>
        <div class="button small mm-col-test"><div class="label">Testuj webhook</div></div>
      </div>
      <div class="mm-hook-status"></div>
      <label class="mm-field"><span>Podpis organizatora (puste = nick postaci)</span><input type="text" class="mm-col-nick"></label>
      <div class="mm-row">Przerwa między wezwaniami (min) <input type="number" class="mm-num mm-col-cd" min="0" max="120"></div>
      <div class="mm-h">ID ról do pingowania</div>
      <div class="mm-roles">${COLOSSI.map((c) => `<label class="mm-role"><span>${esc(c)}</span><input type="text" data-col="${esc(c)}" placeholder="ID roli"></label>`).join('')}</div>
      <div class="mm-buttons">
        <div class="button small green mm-col-call"><div class="label">Wezwij z tej mapy</div></div>
        <div class="button small mm-col-forget"><div class="label">Zapomnij mapy</div></div>
      </div>
      <div class="mm-hint">Nie znalazło przedsionka? „Wezwij z tej mapy” i zaznacz „Zapamiętaj” – następnym razem okno pojawi się samo.</div>`;
    const on = el.querySelector('#mm-col-on');
    const hook = el.querySelector('.mm-col-hook');
    const nick = el.querySelector('.mm-col-nick');
    const cd = el.querySelector('.mm-col-cd');
    const sync = () => {
      on.checked = !!cfg.enabled; hook.value = cfg.webhook; nick.value = cfg.nick; cd.value = cfg.cooldown;
      el.querySelectorAll('[data-col]').forEach((i) => { i.value = cfg.roles[i.dataset.col] || ''; });
    };
    on.addEventListener('change', () => { cfg.enabled = on.checked; saveAddons(); });
    const hookStatus = el.querySelector('.mm-hook-status');
    const HOOK_RE = /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/;
    const where = store.shared() ? 'dla wszystkich postaci i światów' : 'tylko na tym świecie (brak pamięci Tampermonkeya)';
    const saveHook = () => {
      const v = hook.value.trim();
      if (v && !HOOK_RE.test(v)) { hookStatus.textContent = '✖ To nie wygląda na webhook Discorda.'; hookStatus.className = 'mm-hook-status bad'; return false; }
      cfg.webhook = v; saveAddons();
      hookStatus.textContent = v ? `✔ Zapisano ${where}.` : 'Webhook usunięty.';
      hookStatus.className = 'mm-hook-status ok';
      return true;
    };
    hook.addEventListener('change', saveHook);
    el.querySelector('.mm-col-save').addEventListener('click', saveHook);
    el.querySelector('.mm-col-test').addEventListener('click', async () => {
      if (!saveHook() || !cfg.webhook) { if (!cfg.webhook) { hookStatus.textContent = 'Najpierw wklej webhook.'; hookStatus.className = 'mm-hook-status bad'; } return; }
      hookStatus.textContent = 'Wysyłam wiadomość testową…'; hookStatus.className = 'mm-hook-status';
      try {
        await postJson(cfg.webhook, {
          username: 'Sąsiad',
          content: `✅ Test webhooka z **Dyktator manager** (${worldName()}, ${(heroData() || {}).nick || 'postać'}). Wezwania na kolosy trafią tutaj.`,
          allowed_mentions: { parse: [] },
        });
        hookStatus.textContent = '✔ Działa – sprawdź kanał na Discordzie.'; hookStatus.className = 'mm-hook-status ok';
      } catch (e) {
        hookStatus.textContent = '✖ Discord odrzucił wiadomość (' + e.message + ').'; hookStatus.className = 'mm-hook-status bad';
      }
    });
    nick.addEventListener('change', () => { cfg.nick = nick.value.trim(); saveAddons(); });
    cd.addEventListener('change', () => { cfg.cooldown = Math.max(0, Number(cd.value) || 0); saveAddons(); });
    el.querySelectorAll('[data-col]').forEach((i) => i.addEventListener('change', () => {
      cfg.roles[i.dataset.col] = i.value.replace(/\D/g, ''); i.value = cfg.roles[i.dataset.col]; saveAddons();
    }));
    el.querySelector('.mm-col-call').addEventListener('click', () => colossus.callHere());
    el.querySelector('.mm-col-forget').addEventListener('click', () => {
      cfg.maps = {}; cfg.ignored = {}; saveAddons(); gameMsg('Wołacz kolosów: zapomniano zapamiętane mapy.');
    });
    sync();
    return { el, sync };
  }

  function buildLegendPane() {
    const cfg = addons.legend;
    const el = document.createElement('div');
    const EFFECT_NAMES = [['showcase', 'Pokaz łupu (nowy)'], ['galaxy', 'Galaktyka (nowy)'], ['fireballs', 'Ogniste kule (nowy)'],
      ['halloween', 'Halloweenowy wir (nowy)'],
      ['purple', 'Fioletowy wir'], ['electric', 'Elektryczny'], ['gold', 'Złoty'], ['promo', 'Złoty rozbłysk'],
      ['sparkle', 'Iskry + kometa'], ['lightning', 'Błyskawice'], ['neon', 'Neonowe pierścienie'], ['all', 'Wszystko naraz'],
      ['glow', 'Sama poświata'], ['random', 'Losowy']];
    el.innerHTML = `
      <div class="mm-h">Notyfikator legend</div>
      ${cbx('mm-leg-on', 'Włączony')}
      <div class="mm-row">Efekt <select class="mm-select mm-leg-effect">${EFFECT_NAMES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
      ${cbx('mm-leg-accent', 'Kolor efektu z koloru motywu')}
      <div class="mm-row mm-leg-color-row">Własny kolor <input type="color" class="mm-leg-color"></div>
      <div class="mm-row">Czas: <b class="mm-leg-dur-v"></b>s <input type="range" class="mm-leg-dur" min="3" max="30"></div>
      ${cbx('mm-leg-alert', 'Komunikat w grze')}
      <label class="mm-field"><span>Treść ({leg} = nazwa przedmiotu)</span><input type="text" class="mm-leg-text"></label>
      ${cbx('mm-leg-sound', 'Dźwięk')}
      <label class="mm-field"><span>Adres pliku MP3</span><input type="text" class="mm-leg-url" placeholder="https://..."></label>
      <div class="mm-row">Głośność <input type="range" class="mm-leg-vol" min="0" max="100"></div>
      <div class="mm-buttons">
        <div class="button small green mm-leg-test"><div class="label">Test efektu</div></div>
        <div class="button small mm-leg-test2"><div class="label">Test dropu</div></div>
      </div>
      <div class="mm-hint">Działa obok wbudowanego notyfikatora gry – nie wyłącza go.</div>`;
    const q = (s) => el.querySelector(s);
    const sync = () => {
      q('#mm-leg-on').checked = !!cfg.enabled; q('.mm-leg-effect').value = cfg.effect;
      q('#mm-leg-accent').checked = !!cfg.useAccent; q('.mm-leg-color').value = cfg.color;
      q('.mm-leg-color-row').style.opacity = cfg.useAccent ? '.4' : '1';
      q('.mm-leg-dur').value = cfg.duration; q('.mm-leg-dur-v').textContent = cfg.duration;
      q('#mm-leg-alert').checked = !!cfg.alert; q('.mm-leg-text').value = cfg.alertText;
      q('#mm-leg-sound').checked = !!cfg.sound; q('.mm-leg-url').value = cfg.soundUrl;
      q('.mm-leg-vol').value = Math.round((Number(cfg.volume) || 0) * 100);
    };
    const bind = (sel, ev, fn) => q(sel).addEventListener(ev, (e) => { fn(e.target); saveAddons(); sync(); });
    bind('#mm-leg-on', 'change', (t) => { cfg.enabled = t.checked; });
    bind('.mm-leg-effect', 'change', (t) => { cfg.effect = t.value; });
    bind('#mm-leg-accent', 'change', (t) => { cfg.useAccent = t.checked; });
    bind('.mm-leg-color', 'input', (t) => { cfg.color = t.value; });
    bind('.mm-leg-dur', 'input', (t) => { cfg.duration = Number(t.value); });
    bind('#mm-leg-alert', 'change', (t) => { cfg.alert = t.checked; });
    bind('.mm-leg-text', 'change', (t) => { cfg.alertText = t.value; });
    bind('#mm-leg-sound', 'change', (t) => { cfg.sound = t.checked; });
    bind('.mm-leg-url', 'change', (t) => { cfg.soundUrl = t.value.trim(); });
    bind('.mm-leg-vol', 'input', (t) => { cfg.volume = Number(t.value) / 100; });
    q('.mm-leg-test').addEventListener('click', () => legendFx.play(null, [{ name: 'Testowa Legenda', icon: 'hel/helm771.gif' }]));
    q('.mm-leg-test2').addEventListener('click', () => legend.test());
    sync();
    return { el, sync };
  }

  function buildLootPane() {
    const cfg = addons.loot;
    const el = document.createElement('div');
    el.innerHTML = `
      <div class="mm-h">Klepanie łupów z tytanów</div>
      ${cbx('mm-loot-on', 'Pokazuj panel na mapach tytanów')}
      <label class="mm-field"><span>Początek wiadomości</span><input type="text" class="mm-loot-prefix"></label>
      <div class="mm-row">Podgląd panelu <select class="mm-select mm-loot-prev">${TITAN_LOOT.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
      <div class="mm-buttons"><div class="button small green mm-loot-show"><div class="label">Pokaż podgląd</div></div></div>
      <div class="mm-hint">Panel pojawia się nad polem czatu. Klik w przedmiot wysyła wiadomość na czat grupowy (np. „Klepię: Czapka m”). Podgląd znika po zmianie mapy.</div>`;
    const on = el.querySelector('#mm-loot-on');
    const prefix = el.querySelector('.mm-loot-prefix');
    const sync = () => { on.checked = !!cfg.enabled; prefix.value = cfg.prefix; };
    on.addEventListener('change', () => { cfg.enabled = on.checked; saveAddons(); lootPanel.refresh(); });
    prefix.addEventListener('change', () => { cfg.prefix = prefix.value; saveAddons(); });
    el.querySelector('.mm-loot-show').addEventListener('click', () => lootPanel.preview(el.querySelector('.mm-loot-prev').value));
    sync();
    return { el, sync };
  }

  let contentEl = null;
  let syncInputs = () => {};

  function checkbox(key, label) {
    // ten sam znacznik co checkboxy w Konfiguracji gry – wygląda identycznie
    return `<div class="checkbox-custom c-checkbox">
      <input type="checkbox" id="mm-cb-${key}" data-k="${key}">
      <label for="mm-cb-${key}" class="c-checkbox__label">${label}</label>
    </div>`;
  }

  function buildContent() {
    if (contentEl) return contentEl;
    const el = document.createElement('div');
    el.className = 'mm-pane';
    el.innerHTML = `
      <div class="mm-h">Gotowe palety</div>
      <div class="mm-presets"></div>

      <div class="mm-h">Kolory</div>
      <div class="mm-row">Kolor akcentu <input type="color" data-k="accent"></div>
      <div class="mm-row">Kolor tła <input type="color" data-k="bg"></div>
      <div class="mm-row">Krycie okien <input type="range" data-k="opacity" min="0.6" max="1" step="0.01"></div>
      <div class="mm-row">Zaokrąglenie <input type="range" data-k="radius" min="0" max="14" step="1"></div>

      <div class="mm-h">Układ HUD</div>
      <div class="mm-layouts">
        ${HUD_LAYOUTS.map((l) => `<div class="mm-layout" data-layout="${l.id}"><b>${l.name}</b><span>${l.desc}</span></div>`).join('')}
      </div>

      <div class="mm-h">Opcje</div>
      ${checkbox('enabled', 'Motyw włączony')}
      ${checkbox('tintOrnaments', 'Barwienie ozdób gry')}
      ${checkbox('lootlog', 'Kolory w oknach Lootloga')}

      <div class="mm-buttons">
        <div class="button small green mm-reset"><div class="label">Przywróć domyślne</div></div>
      </div>
      <div class="mm-hint">Skrót: Alt+T</div>
    `;

    const presetsBox = el.querySelector('.mm-presets');
    PRESETS.forEach((p) => {
      const dot = document.createElement('div');
      dot.className = 'mm-preset';
      dot.title = p.name;
      dot.dataset.accent = p.accent;
      dot.style.background = `radial-gradient(circle at 35% 35%, ${p.accent}, ${p.bg} 120%)`;
      dot.addEventListener('click', () => { settings.accent = p.accent; settings.bg = p.bg; update(); });
      presetsBox.appendChild(dot);
    });

    const inputs = el.querySelectorAll('input[data-k]');

    syncInputs = () => {
      inputs.forEach((inp) => {
        const k = inp.dataset.k;
        if (inp.type === 'checkbox') inp.checked = !!settings[k];
        else inp.value = settings[k];
      });
      presetsBox.querySelectorAll('.mm-preset').forEach((d) =>
        d.classList.toggle('active', d.dataset.accent.toLowerCase() === settings.accent.toLowerCase()));
      el.querySelectorAll('.mm-layout').forEach((d) =>
        d.classList.toggle('active', d.dataset.layout === settings.hudLayout));
    };

    el.querySelectorAll('.mm-layout').forEach((d) => {
      d.addEventListener('click', () => { settings.hudLayout = d.dataset.layout; update(); });
    });

    function update() { applySettings(); saveSettings(); syncInputs(); }

    inputs.forEach((inp) => {
      inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
        const k = inp.dataset.k;
        settings[k] = inp.type === 'checkbox' ? inp.checked
          : inp.type === 'range' ? parseFloat(inp.value)
          : inp.value;
        update();
      });
    });

    el.querySelector('.mm-reset').addEventListener('click', () => {
      settings = Object.assign({}, DEFAULTS);
      update();
    });

    // zakładki: Motyw + trzy dodatki
    const panes = [
      { id: 'theme', name: 'Motyw', el, sync: () => {} },
      Object.assign({ id: 'colossus', name: 'Kolosy' }, buildColossusPane()),
      Object.assign({ id: 'legend', name: 'Notyfikator' }, buildLegendPane()),
      Object.assign({ id: 'loot', name: 'Klepanie' }, buildLootPane()),
    ];
    const root = document.createElement('div');
    root.className = 'mm-settings';
    const tabs = document.createElement('div');
    tabs.className = 'mm-tabs';
    root.appendChild(tabs);
    panes.forEach((p, i) => {
      p.el.classList.add('mm-pane');
      p.el.style.display = i === 0 ? '' : 'none';
      root.appendChild(p.el);
      const t = document.createElement('div');
      t.className = 'mm-tab' + (i === 0 ? ' active' : '');
      t.textContent = p.name;
      t.addEventListener('click', () => {
        panes.forEach((x, j) => { x.el.style.display = x === p ? '' : 'none'; tabs.children[j].classList.toggle('active', x === p); });
        p.sync();
      });
      tabs.appendChild(t);
    });

    const syncTheme = syncInputs;
    syncInputs = () => { syncTheme(); panes.forEach((p) => p.sync()); };

    // gra nasłuchuje klawiszy – nie przepuszczamy ich z okna do gry
    ['keydown', 'keyup', 'keypress'].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation()));

    syncInputs();
    contentEl = root;
    return root;
  }

  /* ---------- okno w stylu gry (Engine.windowManager) ---------- */

  let gameWnd = null;
  let fallbackWnd = null;

  function engineReady() {
    const E = W.Engine;
    return !!(E && E.windowManager && E.widgetManager && E.interface &&
      E.interface.get$alertsLayer && E.windowsData &&
      document.querySelector('.interface-layer .main-buttons-container'));
  }

  function setWidgetOpen(open) {
    const btn = document.querySelector('.widget-' + WIDGET_NAME);
    if (btn) btn.classList.toggle('window-is-open', open);
  }

  function createGameWindow() {
    const E = W.Engine;
    const wnd = E.windowManager.add({
      content: buildContent(),
      title: 'Dyktator manager',
      nameWindow: WINDOW_NAME,
      managePosition: { position: E.windowsData.position.CENTER },
      onclose() { hideWindow(); },
    });
    E.interface.get$alertsLayer().append(wnd.$);
    return wnd;
  }

  function isWindowShown() {
    if (gameWnd) return gameWnd.$.is(':visible');
    if (fallbackWnd) return fallbackWnd.style.display !== 'none';
    return false;
  }

  function showWindow() {
    syncInputs();
    if (engineReady()) {
      if (!gameWnd || !document.body.contains(gameWnd.$[0])) {
        gameWnd = createGameWindow();
        rememberWindowPosition(gameWnd, WINDOW_NAME);
      }
      gameWnd.$.show();
      placeWindow(gameWnd, WINDOW_NAME);
      if (gameWnd.setWndOnPeak) gameWnd.setWndOnPeak(true);
    } else {
      // gra jeszcze się ładuje albo zmieniła API – pokazujemy zwykłe okienko
      if (!fallbackWnd) {
        fallbackWnd = document.createElement('div');
        fallbackWnd.style.cssText = 'position:fixed;top:80px;right:280px;z-index:2147483000;' +
          'background:var(--mm-bg);border:1px solid var(--mm-accent);border-radius:8px;' +
          'box-shadow:0 12px 40px rgba(0,0,0,.7);padding:6px;';
        document.body.appendChild(fallbackWnd);
      }
      fallbackWnd.appendChild(buildContent());
      fallbackWnd.style.display = 'block';
    }
    setWidgetOpen(true);
  }

  function hideWindow() {
    if (gameWnd) gameWnd.$.hide();
    if (fallbackWnd) fallbackWnd.style.display = 'none';
    setWidgetOpen(false);
  }

  function toggleWindow() {
    if (isWindowShown()) hideWindow();
    else showWindow();
  }

  /* ---------- przycisk na pasku (Engine.widgetManager) ---------- */

  function addWidget() {
    if (document.querySelector('.widget-' + WIDGET_NAME)) return true;
    const wm = W.Engine.widgetManager;
    const slot = wm.getFirstEmptyWidgetSlot();
    if (!slot) return false; // brak wolnego miejsca na pasku – zostaje Alt+T
    wm.addKeyToDefaultWidgetSet(WIDGET_NAME, slot.slot, slot.container, 'Dyktator manager', 'green', toggleWindow);
    wm.createOneWidget(WIDGET_NAME, { [WIDGET_NAME]: [slot.slot, slot.container] }, true, []);
    if (isWindowShown()) setWidgetOpen(true);
    return true;
  }

  function initGameIntegration() {
    const started = Date.now();
    const timer = setInterval(() => {
      if (engineReady()) {
        clearInterval(timer);
        try { addWidget(); } catch (e) { console.warn('[Dyktator manager] nie udało się dodać przycisku', e); }
        // dodatki – każdy w osobnym try, żeby błąd jednego nie zatrzymał pozostałych
        [colossus, legend, lootPanel].forEach((a) => {
          try { a.start(); } catch (e) { console.warn('[Dyktator manager] dodatek nie wystartował', e); }
        });
        // gra przebudowuje paski (np. zmiana rozdzielczości) – co 3 s sprawdzamy, czy przycisk jest
        setInterval(() => {
          if (!document.querySelector('.widget-' + WIDGET_NAME) && engineReady()) {
            try { addWidget(); } catch (e) { /* spróbujemy za chwilę */ }
          }
        }, 3000);
      } else if (Date.now() - started > 120000) {
        clearInterval(timer);
      }
    }, 500);
  }

  // Alt+T – okno ustawień (działa zawsze, także bez przycisku)
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && e.code === 'KeyT') {
      e.preventDefault();
      e.stopPropagation();
      toggleWindow();
    }
  }, true);

  // Styl wstrzykujemy od razu (bez mignięcia starego wyglądu), resztę – gdy gra się załaduje.
  addStyle('mm-theme', THEME_CSS);
  applySettings();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initGameIntegration);
  else initGameIntegration();
})();
