/**
 * content.js
 *
 * 页面 UI 层：
 * 1. 划词后显示渐变浅蓝气泡按钮；
 * 2. 点击气泡调用 background.js 解析，并显示结果卡片；
 * 3. 右下角常驻玻璃液态像素悬浮球；
 * 4. 点击悬浮球打开输入面板，手动输入解析；
 * 5. 结果卡片和输入面板里都可以“加入生词本”。
 *
 * 所有 UI 都放在 Shadow DOM 中，避免网页原有 CSS 污染。
 */

(() => {
  "use strict";

  if (window.__DSV_CONTENT_SCRIPT_LOADED__) {
    return;
  }

  if (document.getElementById("dsv-extension-host")) {
    return;
  }

  window.__DSV_CONTENT_SCRIPT_LOADED__ = true;

  const HOST_ID = "dsv-extension-host";
  const MAX_SELECTION_LENGTH = 2_000;
  const PANEL_HIDE_DELAY = 180;

  const state = {
    host: null,
    shadow: null,
    layer: null,
    orb: null,
    bubble: null,
    card: null,
    cardBadge: null,
    cardTitle: null,
    cardBody: null,
    cardFooter: null,
    panel: null,
    panelInput: null,
    panelSubmit: null,
    panelBody: null,
    toast: null,

    selectedText: "",
    selectionRect: null,
    bubbleVisible: false,

    cardOpen: false,
    cardText: "",
    cardAnchor: null,
    cardResult: null,
    cardRequestId: 0,

    panelOpen: false,
    panelRequestId: 0,
    panelResult: null,
    panelHideTimer: null,

    toastTimer: null,
    toastHideTimer: null
  };

  init();

  function init() {
    if (!document.documentElement) {
      window.addEventListener("DOMContentLoaded", init, { once: true });
      return;
    }

    buildUI();
    bindPageEvents();
    bindBackgroundMessages();
  }

  // ============================================================
  // 构建 UI
  // ============================================================
  function buildUI() {
    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "top: 0",
      "left: 0",
      "right: 0",
      "bottom: 0",
      "width: 100%",
      "height: 100%",
      "display: block",
      "overflow: visible",
      "pointer-events: none",
      "z-index: 2147483647",
      "direction: ltr",
      "color-scheme: light"
    ]
      .map((rule) => `${rule} !important`)
      .join("; ");

    const shadow = host.attachShadow({ mode: "open" });

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = chrome.runtime.getURL("styles.css");
    shadow.appendChild(stylesheet);

    const layer = document.createElement("div");
    layer.className = "dsv-layer";
    shadow.appendChild(layer);

    state.host = host;
    state.shadow = shadow;
    state.layer = layer;

    state.orb = buildOrb();
    state.bubble = buildBubble();
    state.card = buildResultCard();
    state.panel = buildPanel();
    state.toast = buildToast();

    layer.append(state.orb, state.bubble, state.card, state.panel, state.toast);

    document.documentElement.appendChild(host);

    // 事件隔离：内部控件的点击、键盘、滚轮事件不冒泡到网页
    isolateEvents(layer);
  }

  function buildOrb() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dsv-orb";
    button.setAttribute("aria-label", "打开 DeepSeek 查词面板");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "dsv-panel");
    button.title = "输入英文查词";

    const surface = document.createElement("span");
    surface.className = "dsv-orb__surface";

    const blobA = document.createElement("span");
    blobA.className = "dsv-orb__blob dsv-orb__blob--a";

    const blobB = document.createElement("span");
    blobB.className = "dsv-orb__blob dsv-orb__blob--b";

    const grid = document.createElement("span");
    grid.className = "dsv-orb__grid";

    const glyph = document.createElement("span");
    glyph.className = "dsv-orb__glyph";
    glyph.textContent = "Aa";

    const status = document.createElement("span");
    status.className = "dsv-orb__status";

    surface.append(blobA, blobB, grid, glyph, status);

    const tooltip = document.createElement("span");
    tooltip.className = "dsv-orb__tooltip";
    tooltip.textContent = "输入查词";

    button.append(surface, tooltip);

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      togglePanel();
    });

    return button;
  }

  function buildBubble() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dsv-bubble";
    button.hidden = true;
    button.setAttribute("aria-label", "解析选中的英文内容");

    const spark = document.createElement("span");
    spark.className = "dsv-bubble__spark";
    spark.textContent = "✦";

    const label = document.createElement("span");
    label.className = "dsv-bubble__label";
    label.textContent = "解析";

    button.append(spark, label);

    // 阻止点击气泡时浏览器清除选区
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onBubbleClick();
    });

    return button;
  }

  function buildResultCard() {
    const card = document.createElement("section");
    card.className = "dsv-card";
    card.hidden = true;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "DeepSeek 解析结果");

    const header = document.createElement("header");
    header.className = "dsv-card__header";

    const heading = document.createElement("div");
    heading.className = "dsv-card__heading";

    const badge = document.createElement("span");
    badge.className = "dsv-card__badge";
    badge.textContent = "AI";

    const title = document.createElement("h2");
    title.className = "dsv-card__title";
    title.textContent = "解析结果";

    heading.append(badge, title);

    const close = iconButton("×", "关闭解析结果");
    close.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeResultCard();
    });

    header.append(heading, close);

    const body = document.createElement("div");
    body.className = "dsv-card__body";
    body.setAttribute("aria-live", "polite");

    const footer = document.createElement("footer");
    footer.className = "dsv-card__footer";
    footer.hidden = true;

    card.append(header, body, footer);

    state.cardBadge = badge;
    state.cardTitle = title;
    state.cardBody = body;
    state.cardFooter = footer;

    return card;
  }

  function buildPanel() {
    const panel = document.createElement("section");
    panel.id = "dsv-panel";
    panel.className = "dsv-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "DeepSeek 查词输入面板");

    const header = document.createElement("header");
    header.className = "dsv-panel__header";

    const brand = document.createElement("div");
    brand.className = "dsv-brand";

    const mark = document.createElement("span");
    mark.className = "dsv-brand__mark";
    mark.textContent = "✦";

    const brandText = document.createElement("div");
    brandText.className = "dsv-brand__text";

    const brandTitle = document.createElement("div");
    brandTitle.className = "dsv-brand__title";
    brandTitle.textContent = "DeepSeek 查词";

    const brandSubtitle = document.createElement("div");
    brandSubtitle.className = "dsv-brand__subtitle";
    brandSubtitle.textContent = "单词 · 长难句解析";

    brandText.append(brandTitle, brandSubtitle);
    brand.append(mark, brandText);

    const close = iconButton("×", "关闭查词面板");
    close.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      closePanel();
    });

    header.append(brand, close);

    const composer = document.createElement("div");
    composer.className = "dsv-panel__composer";

    const textarea = document.createElement("textarea");
    textarea.className = "dsv-panel__input";
    textarea.rows = 2;
    textarea.placeholder = "输入英文单词或句子，按 Enter 解析…";
    textarea.setAttribute("aria-label", "输入要解析的英文");

    const composerFooter = document.createElement("div");
    composerFooter.className = "dsv-composer__footer";

    const hint = document.createElement("span");
    hint.className = "dsv-composer__hint";
    hint.textContent = "Enter 解析 · Shift + Enter 换行";

    const submit = document.createElement("button");
    submit.type = "button";
    submit.className = "dsv-submit";
    submit.textContent = "解析";

    composerFooter.append(hint, submit);
    composer.append(textarea, composerFooter);

    const body = document.createElement("div");
    body.className = "dsv-panel__body";
    body.setAttribute("aria-live", "polite");
    body.appendChild(renderPanelEmpty());

    panel.append(header, composer, body);

    state.panelInput = textarea;
    state.panelSubmit = submit;
    state.panelBody = body;

    textarea.addEventListener("input", autoGrowPanelInput);

    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        submitPanel();
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePanel();
      }
    });

    submit.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      submitPanel();
    });

    return panel;
  }

  function buildToast() {
    const toast = document.createElement("div");
    toast.className = "dsv-toast";
    toast.hidden = true;
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    return toast;
  }

  function iconButton(label, ariaLabel) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dsv-icon-btn";
    button.textContent = label;
    button.setAttribute("aria-label", ariaLabel);
    return button;
  }

  function isolateEvents(root) {
    const events = [
      "pointerdown",
      "mousedown",
      "mouseup",
      "click",
      "dblclick",
      "keydown",
      "keyup",
      "input",
      "wheel"
    ];

    events.forEach((type) => {
      root.addEventListener(type, (event) => {
        event.stopPropagation();
      });
    });

    // 在 Shadow DOM 内按 Esc 时关闭最上层 UI
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") {
        return;
      }

      if (state.panelOpen) {
        event.preventDefault();
        closePanel();
        return;
      }

      if (state.cardOpen) {
        event.preventDefault();
        closeResultCard();
      }
    });
  }

  // ============================================================
  // 与 background.js 的消息
  // ============================================================
  function bindBackgroundMessages() {
    if (!chrome?.runtime?.onMessage?.addListener) {
      return;
    }

    chrome.runtime.onMessage.addListener((message) => {
      if (!message || message.type !== "TOGGLE_PANEL") {
        return;
      }

      togglePanel();
    });
  }

  // ============================================================
  // 页面事件
  // ============================================================
  function bindPageEvents() {
    document.addEventListener("mouseup", onPageMouseUp, true);
    document.addEventListener("keyup", onPageKeyUp, true);
    document.addEventListener("pointerdown", onPagePointerDown, true);
    document.addEventListener("keydown", onPageKeyDown, true);

    window.addEventListener("scroll", onPageScroll, true);
    window.addEventListener("resize", onPageResize);
  }

  function onPageMouseUp(event) {
    if (isInsideHost(event)) {
      return;
    }

    window.setTimeout(() => {
      updateSelectionBubble();
    }, 0);
  }

  function onPageKeyUp(event) {
    if (isInsideHost(event) || isEditableElement(event.target)) {
      return;
    }

    window.setTimeout(() => {
      updateSelectionBubble();
    }, 0);
  }

  function onPagePointerDown(event) {
    if (isInsideHost(event)) {
      return;
    }

    hideBubble();

    if (state.cardOpen) {
      closeResultCard();
    }

    if (state.panelOpen) {
      closePanel();
    }
  }

  function onPageKeyDown(event) {
    if (event.key !== "Escape" || isInsideHost(event)) {
      return;
    }

    if (state.panelOpen) {
      event.stopPropagation();
      closePanel();
      return;
    }

    if (state.cardOpen) {
      event.stopPropagation();
      closeResultCard();
      return;
    }

    if (state.bubbleVisible) {
      event.stopPropagation();
      hideBubble();
    }
  }

  function onPageScroll(event) {
    if (!isInsideHost(event)) {
      hideBubble();
    }
  }

  function onPageResize() {
    hideBubble();

    if (state.cardOpen) {
      positionResultCard(state.cardAnchor);
    }
  }

  function updateSelectionBubble() {
    if (state.panelOpen || state.cardOpen) {
      hideBubble();
      return;
    }

    const selection = window.getSelection();

    if (
      !selection ||
      selection.rangeCount === 0 ||
      selection.isCollapsed ||
      selectionInsideHost(selection)
    ) {
      hideBubble();
      return;
    }

    const text = normalizeSelectedText(selection.toString());

    if (!isValidSelection(text)) {
      hideBubble();
      return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideBubble();
      return;
    }

    state.selectedText = text;
    state.selectionRect = copyRect(rect);
    showBubble(rect);
  }

  function showBubble(anchorRect) {
    state.bubbleVisible = true;
    state.bubble.hidden = false;
    state.bubble.style.visibility = "hidden";

    window.requestAnimationFrame(() => {
      positionBubble(anchorRect);
      state.bubble.style.visibility = "visible";
      state.bubble.classList.add("is-visible");
    });
  }

  function positionBubble(anchorRect) {
    const bubbleRect = state.bubble.getBoundingClientRect();
    const width = bubbleRect.width || 76;
    const height = bubbleRect.height || 38;
    const margin = 8;

    let left = anchorRect.left + anchorRect.width / 2 - width / 2;
    let top = anchorRect.top - height - 8;

    if (top < margin) {
      top = anchorRect.bottom + 8;
    }

    left = clamp(left, margin, window.innerWidth - width - margin);
    top = clamp(top, margin, window.innerHeight - height - margin);

    state.bubble.style.left = `${Math.round(left)}px`;
    state.bubble.style.top = `${Math.round(top)}px`;
  }

  function hideBubble() {
    if (!state.bubbleVisible) {
      return;
    }

    state.bubbleVisible = false;
    state.bubble.classList.remove("is-visible");
    state.bubble.hidden = true;
  }

  function onBubbleClick() {
    const text = state.selectedText;
    const anchor = state.selectionRect;

    if (!text) {
      return;
    }

    hideBubble();
    openResultCard(text, anchor);
  }

  // ============================================================
  // 划词结果卡片
  // ============================================================
  async function openResultCard(text, anchor) {
    const requestId = ++state.cardRequestId;

    state.cardOpen = true;
    state.cardText = text;
    state.cardAnchor = anchor || null;
    state.cardResult = null;

    state.cardBadge.textContent = "AI";
    state.cardBadge.classList.remove("is-sentence");
    state.cardTitle.textContent = "正在解析";
    state.cardBody.replaceChildren(renderLoading("DeepSeek 正在分析…"));
    state.cardFooter.hidden = true;
    state.cardFooter.replaceChildren();

    state.card.hidden = false;
    state.card.classList.remove("is-visible");
    state.card.style.visibility = "hidden";

    window.requestAnimationFrame(() => {
      positionResultCard(anchor);
      state.card.style.visibility = "visible";
      state.card.classList.add("is-visible");
    });

    try {
      const result = await requestParse(text);

      if (requestId !== state.cardRequestId || !state.cardOpen) {
        return;
      }

      state.cardResult = result;
      updateResultCardHeader(result);
      state.cardBody.replaceChildren(renderResult(result));

      state.cardFooter.replaceChildren(createSaveActions(text, result));
      state.cardFooter.hidden = false;

      window.requestAnimationFrame(() => {
        positionResultCard(anchor);
      });
    } catch (error) {
      if (requestId !== state.cardRequestId || !state.cardOpen) {
        return;
      }

      state.cardBadge.textContent = "!";
      state.cardBadge.classList.remove("is-sentence");
      state.cardTitle.textContent = "解析失败";
      state.cardBody.replaceChildren(
        renderError(error.message || "解析失败，请稍后重试。", () => {
          openResultCard(text, anchor);
        })
      );
      state.cardFooter.hidden = true;
      state.cardFooter.replaceChildren();

      window.requestAnimationFrame(() => {
        positionResultCard(anchor);
      });
    }
  }

  function closeResultCard() {
    if (!state.cardOpen) {
      return;
    }

    state.cardOpen = false;
    state.cardRequestId += 1;
    state.cardText = "";
    state.cardResult = null;
    state.card.classList.remove("is-visible");
    state.card.hidden = true;
    state.card.style.visibility = "";
    state.cardBody.replaceChildren();
    state.cardFooter.replaceChildren();
    state.cardFooter.hidden = true;
  }

  function updateResultCardHeader(result) {
    const isSentence = result.type === "sentence";
    state.cardBadge.textContent = isSentence ? "SENTENCE" : "WORD";
    state.cardBadge.classList.toggle("is-sentence", isSentence);
    state.cardTitle.textContent = isSentence ? "长句解析" : "单词解析";
  }

  function positionResultCard(anchorRect) {
    if (!state.cardOpen) {
      return;
    }

    const cardRect = state.card.getBoundingClientRect();
    const width = cardRect.width || 420;
    const height = cardRect.height || 300;
    const margin = 12;
    const gap = 10;

    let left;
    let top;

    if (anchorRect) {
      left = anchorRect.left + anchorRect.width / 2 - width / 2;
      top = anchorRect.top - height - gap;

      if (top < margin) {
        top = anchorRect.bottom + gap;
      }
    } else {
      left = (window.innerWidth - width) / 2;
      top = (window.innerHeight - height) / 2;
    }

    left = clamp(left, margin, window.innerWidth - width - margin);
    top = clamp(top, margin, window.innerHeight - height - margin);

    state.card.style.left = `${Math.round(left)}px`;
    state.card.style.top = `${Math.round(top)}px`;
  }

  // ============================================================
  // 输入面板
  // ============================================================
  function togglePanel() {
    if (state.panelOpen) {
      closePanel();
    } else {
      openPanel();
    }
  }

  function openPanel() {
    if (state.panelOpen) {
      return;
    }

    window.clearTimeout(state.panelHideTimer);
    closeResultCard();
    hideBubble();

    state.panelOpen = true;
    state.panel.hidden = false;
    state.panel.classList.remove("is-open");

    state.orb.classList.add("is-active");
    state.orb.setAttribute("aria-expanded", "true");

    window.requestAnimationFrame(() => {
      state.panel.classList.add("is-open");
    });

    window.setTimeout(() => {
      if (!state.panelOpen) {
        return;
      }

      autoGrowPanelInput();
      state.panelInput.focus();
      const length = state.panelInput.value.length;
      state.panelInput.setSelectionRange(length, length);
    }, 60);
  }

  function closePanel() {
    if (!state.panelOpen) {
      return;
    }

    state.panelOpen = false;
    state.panelRequestId += 1;
    state.panel.classList.remove("is-open");

    state.orb.classList.remove("is-active");
    state.orb.setAttribute("aria-expanded", "false");

    state.panelSubmit.disabled = false;
    state.panelSubmit.textContent = "解析";
    state.panelInput.blur();

    window.clearTimeout(state.panelHideTimer);
    state.panelHideTimer = window.setTimeout(() => {
      if (!state.panelOpen) {
        state.panel.hidden = true;
      }
    }, PANEL_HIDE_DELAY);
  }

  async function submitPanel() {
    if (!state.panelOpen) {
      return;
    }

    const text = state.panelInput.value.replace(/\s+/g, " ").trim();

    if (!text) {
      state.panelBody.replaceChildren(
        renderError("请先输入英文单词或句子。", null, "提示")
      );
      state.panelInput.focus();
      return;
    }

    if (!/[A-Za-z]/.test(text)) {
      state.panelBody.replaceChildren(
        renderError("请输入包含英文字母的内容。", null, "提示")
      );
      state.panelInput.focus();
      return;
    }

    if (text.length > MAX_SELECTION_LENGTH) {
      state.panelBody.replaceChildren(
        renderError(
          `内容太长，最多支持 ${MAX_SELECTION_LENGTH} 个字符。`,
          null,
          "提示"
        )
      );
      return;
    }

    const requestId = ++state.panelRequestId;

    state.panelResult = null;
    state.panelSubmit.disabled = true;
    state.panelSubmit.textContent = "解析中…";
    state.panelBody.replaceChildren(renderLoading("DeepSeek 正在解析…"));
    state.panelBody.scrollTop = 0;

    try {
      const result = await requestParse(text);

      if (requestId !== state.panelRequestId || !state.panelOpen) {
        return;
      }

      state.panelResult = result;
      state.panelBody.replaceChildren(
        renderResult(result),
        createSaveActions(text, result)
      );
      state.panelBody.scrollTop = 0;
    } catch (error) {
      if (requestId !== state.panelRequestId || !state.panelOpen) {
        return;
      }

      state.panelBody.replaceChildren(
        renderError(error.message || "解析失败，请稍后重试。", () => {
          submitPanel();
        })
      );
    } finally {
      if (requestId === state.panelRequestId) {
        state.panelSubmit.disabled = false;
        state.panelSubmit.textContent = "解析";
      }
    }
  }

  function autoGrowPanelInput() {
    const input = state.panelInput;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
  }

  // ============================================================
  // 解析结果渲染
  // ============================================================
  function renderResult(result) {
    if (result.type === "sentence") {
      return renderSentenceResult(result);
    }

    return renderWordResult(result);
  }

  function renderWordResult(result) {
    const root = document.createElement("div");
    root.className = "dsv-result dsv-result--word";

    const head = document.createElement("div");
    head.className = "dsv-word-head";

    const title = document.createElement("h3");
    title.className = "dsv-word-title";
    title.textContent = result.text || "—";
    head.appendChild(title);

    const meta = document.createElement("div");
    meta.className = "dsv-word-meta";

    if (result.phonetic) {
      const phonetic = document.createElement("span");
      phonetic.className = "dsv-phonetic";
      phonetic.textContent = result.phonetic;
      meta.appendChild(phonetic);
    }

    if (result.partOfSpeech) {
      const pos = document.createElement("span");
      pos.className = "dsv-pos-pill";
      pos.textContent = result.partOfSpeech;
      meta.appendChild(pos);
    }

    if (meta.childNodes.length) {
      head.appendChild(meta);
    }

    root.appendChild(head);

    if (result.meanings.length) {
      const section = makeSection("释义");
      const list = document.createElement("div");
      list.className = "dsv-meanings";

      result.meanings.forEach((meaning, index) => {
        const item = document.createElement("div");
        item.className = "dsv-meaning";

        const top = document.createElement("div");
        top.className = "dsv-meaning__top";

        const number = document.createElement("span");
        number.className = "dsv-meaning__index";
        number.textContent = String(index + 1).padStart(2, "0");

        top.appendChild(number);

        if (meaning.partOfSpeech) {
          const pos = document.createElement("span");
          pos.className = "dsv-meaning__pos";
          pos.textContent = meaning.partOfSpeech;
          top.appendChild(pos);
        }

        const definition = document.createElement("span");
        definition.className = "dsv-meaning__definition";
        definition.textContent = meaning.definition || "—";
        top.appendChild(definition);

        item.appendChild(top);

        if (meaning.example) {
          const example = document.createElement("div");
          example.className = "dsv-meaning__example";
          example.textContent = meaning.example;
          item.appendChild(example);
        }

        list.appendChild(item);
      });

      section.appendChild(list);
      root.appendChild(section);
    }

    if (result.examples.length) {
      const section = makeSection("例句");
      const list = document.createElement("div");
      list.className = "dsv-examples";

      result.examples.forEach((example) => {
        const item = document.createElement("div");
        item.className = "dsv-example";

        if (example.en) {
          const en = document.createElement("div");
          en.className = "dsv-example__en";
          en.textContent = example.en;
          item.appendChild(en);
        }

        if (example.zh) {
          const zh = document.createElement("div");
          zh.className = "dsv-example__zh";
          zh.textContent = example.zh;
          item.appendChild(zh);
        }

        list.appendChild(item);
      });

      section.appendChild(list);
      root.appendChild(section);
    }

    if (result.notes) {
      const notes = document.createElement("div");
      notes.className = "dsv-notes";
      notes.textContent = result.notes;
      root.appendChild(notes);
    }

    return root;
  }

  function renderSentenceResult(result) {
    const root = document.createElement("div");
    root.className = "dsv-result dsv-result--sentence";

    const quote = document.createElement("blockquote");
    quote.className = "dsv-sentence-quote";
    quote.textContent = result.text || "—";
    root.appendChild(quote);

    if (result.translation) {
      const translation = document.createElement("div");
      translation.className = "dsv-translation";

      const label = document.createElement("div");
      label.className = "dsv-translation__label";
      label.textContent = "中文翻译";

      const text = document.createElement("p");
      text.className = "dsv-translation__text";
      text.textContent = result.translation;

      translation.append(label, text);
      root.appendChild(translation);
    }

    if (result.breakdown.length) {
      const section = makeSection("长难句拆解");
      const list = document.createElement("div");
      list.className = "dsv-breakdown";

      result.breakdown.forEach((item, index) => {
        const block = document.createElement("div");
        block.className = "dsv-breakdown-item";

        const head = document.createElement("div");
        head.className = "dsv-breakdown__head";

        if (item.role) {
          const role = document.createElement("span");
          role.className = "dsv-role";
          role.textContent = item.role;
          head.appendChild(role);
        }

        const number = document.createElement("span");
        number.className = "dsv-breakdown__index";
        number.textContent = String(index + 1).padStart(2, "0");
        head.appendChild(number);

        block.appendChild(head);

        if (item.part) {
          const part = document.createElement("div");
          part.className = "dsv-part";
          part.textContent = item.part;
          block.appendChild(part);
        }

        if (item.explanation) {
          const explanation = document.createElement("div");
          explanation.className = "dsv-explanation";
          explanation.textContent = item.explanation;
          block.appendChild(explanation);
        }

        list.appendChild(block);
      });

      section.appendChild(list);
      root.appendChild(section);
    }

    if (result.grammar.length) {
      const section = makeSection("语法点");
      const list = document.createElement("div");
      list.className = "dsv-grammar";

      result.grammar.forEach((item, index) => {
        const block = document.createElement("div");
        block.className = "dsv-grammar-item";

        const head = document.createElement("div");
        head.className = "dsv-grammar__head";

        const number = document.createElement("span");
        number.className = "dsv-grammar__index";
        number.textContent = String(index + 1).padStart(2, "0");

        const point = document.createElement("span");
        point.className = "dsv-grammar__point";
        point.textContent = item.point || "语法点";

        head.append(number, point);
        block.appendChild(head);

        if (item.explanation) {
          const explanation = document.createElement("div");
          explanation.className = "dsv-explanation";
          explanation.textContent = item.explanation;
          block.appendChild(explanation);
        }

        list.appendChild(block);
      });

      section.appendChild(list);
      root.appendChild(section);
    }

    if (result.keyWords.length) {
      const section = makeSection("关键词");
      const chips = document.createElement("div");
      chips.className = "dsv-keywords";

      result.keyWords.forEach((item) => {
        const chip = document.createElement("div");
        chip.className = "dsv-keyword";

        if (item.word) {
          const word = document.createElement("span");
          word.className = "dsv-keyword__word";
          word.textContent = item.word;
          chip.appendChild(word);
        }

        if (item.meaning) {
          const meaning = document.createElement("span");
          meaning.className = "dsv-keyword__meaning";
          meaning.textContent = item.meaning;
          chip.appendChild(meaning);
        }

        chips.appendChild(chip);
      });

      section.appendChild(chips);
      root.appendChild(section);
    }

    return root;
  }

  function makeSection(title) {
    const section = document.createElement("section");
    section.className = "dsv-section";

    const heading = document.createElement("div");
    heading.className = "dsv-section-title";

    const dot = document.createElement("span");
    dot.className = "dsv-section-title__dot";

    const text = document.createElement("span");
    text.textContent = title;

    heading.append(dot, text);
    section.appendChild(heading);

    return section;
  }

  function renderLoading(message) {
    const root = document.createElement("div");
    root.className = "dsv-loading";
    root.setAttribute("role", "status");

    const row = document.createElement("div");
    row.className = "dsv-loading__row";

    const spinner = document.createElement("span");
    spinner.className = "dsv-spinner";

    const text = document.createElement("span");
    text.textContent = message;

    row.append(spinner, text);
    root.appendChild(row);

    [88, 72, 58].forEach((width) => {
      const skeleton = document.createElement("div");
      skeleton.className = "dsv-skeleton";
      skeleton.style.width = `${width}%`;
      root.appendChild(skeleton);
    });

    return root;
  }

  function renderError(message, onRetry, title = "解析失败") {
    const root = document.createElement("div");
    root.className = "dsv-error";

    const icon = document.createElement("span");
    icon.className = "dsv-error__icon";
    icon.textContent = "!";

    const content = document.createElement("div");
    content.className = "dsv-error__content";

    const heading = document.createElement("div");
    heading.className = "dsv-error__title";
    heading.textContent = title;

    const text = document.createElement("div");
    text.className = "dsv-error__message";
    text.textContent = message;

    content.append(heading, text);
    root.append(icon, content);

    if (onRetry) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "dsv-retry";
      retry.textContent = "重试";
      retry.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onRetry();
      });
      root.appendChild(retry);
    }

    return root;
  }

  function renderPanelEmpty() {
    const root = document.createElement("div");
    root.className = "dsv-panel-empty";

    const icon = document.createElement("div");
    icon.className = "dsv-panel-empty__icon";
    icon.textContent = "✦";

    const title = document.createElement("div");
    title.className = "dsv-panel-empty__title";
    title.textContent = "输入英文开始解析";

    const text = document.createElement("div");
    text.className = "dsv-panel-empty__text";
    text.textContent = "支持单词、短语和长难句，结果可以直接加入生词本。";

    root.append(icon, title, text);
    return root;
  }

  // ============================================================
  // 保存到生词本
  // ============================================================
  function createSaveActions(text, result) {
    const wrap = document.createElement("div");
    wrap.className = "dsv-actions";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "dsv-save-btn";

    const icon = document.createElement("span");
    icon.className = "dsv-save-btn__icon";
    icon.textContent = "＋";

    const label = document.createElement("span");
    label.textContent = "加入生词本";

    button.append(icon, label);

    const status = document.createElement("div");
    status.className = "dsv-save-status";
    status.setAttribute("aria-live", "polite");

    let saving = false;
    let saved = false;

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (saving || saved) {
        return;
      }

      saving = true;
      button.disabled = true;
      button.classList.add("is-loading");
      button.replaceChildren(
        createSpinner("dsv-spinner--white"),
        document.createTextNode("保存中…")
      );
      status.textContent = "";
      status.className = "dsv-save-status";

      try {
        const response = await sendRuntimeMessage({
          type: "SAVE_VOCAB",
          text,
          result,
          url: window.location.href,
          title: document.title
        });

        if (!response) {
          throw new Error("后台没有响应，请刷新页面后重试。");
        }

        if (!response.ok) {
          throw new Error(response.error?.message || "保存失败，请重试。");
        }

        saved = true;
        button.classList.remove("is-loading");
        button.classList.add("is-saved");
        button.replaceChildren(
          textNodeSpan("✓", "dsv-save-btn__icon"),
          document.createTextNode("已加入生词本")
        );
        button.disabled = true;

        status.textContent = "已保存到 Firestore";
        status.classList.add("is-success");
        showToast("已加入生词本");
      } catch (error) {
        saving = false;
        button.disabled = false;
        button.classList.remove("is-loading");
        button.replaceChildren(
          textNodeSpan("＋", "dsv-save-btn__icon"),
          document.createTextNode("重新保存")
        );

        status.textContent = error.message || "保存失败，请重试。";
        status.classList.add("is-error");
      }
    });

    wrap.append(button, status);
    return wrap;
  }

  function createSpinner(extraClass) {
    const spinner = document.createElement("span");
    spinner.className = `dsv-spinner ${extraClass || ""}`.trim();
    return spinner;
  }

  function textNodeSpan(text, className) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
  }

  // ============================================================
  // 通信
  // ============================================================
  async function requestParse(text) {
    const response = await sendRuntimeMessage({
      type: "PARSE_TEXT",
      text
    });

    if (!response) {
      throw new Error("后台没有返回结果，请刷新页面后重试。");
    }

    if (!response.ok) {
      throw new Error(response.error?.message || "解析失败，请稍后重试。");
    }

    const result = response.result;

    if (
      !result ||
      (result.type !== "word" && result.type !== "sentence")
    ) {
      throw new Error("解析结果格式异常，请重试。");
    }

    return result;
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      if (!chrome?.runtime?.id) {
        reject(new Error("扩展已更新，请刷新页面后重试。"));
        return;
      }

      try {
        chrome.runtime.sendMessage(message, (response) => {
          const error = chrome.runtime.lastError;

          if (error) {
            reject(new Error(error.message || "无法连接扩展后台。"));
            return;
          }

          resolve(response);
        });
      } catch {
        reject(new Error("无法连接扩展后台，请刷新页面后重试。"));
      }
    });
  }

  // ============================================================
  // Toast
  // ============================================================
  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    window.clearTimeout(state.toastHideTimer);

    state.toast.textContent = message;
    state.toast.hidden = false;
    state.toast.classList.remove("is-visible");

    window.requestAnimationFrame(() => {
      state.toast.classList.add("is-visible");
    });

    state.toastTimer = window.setTimeout(() => {
      state.toast.classList.remove("is-visible");
      state.toastHideTimer = window.setTimeout(() => {
        state.toast.hidden = true;
      }, 220);
    }, 2_200);
  }

  // ============================================================
  // 工具函数
  // ============================================================
  function normalizeSelectedText(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isValidSelection(text) {
    return (
      text.length > 0 &&
      text.length <= MAX_SELECTION_LENGTH &&
      /[A-Za-z]/.test(text)
    );
  }

  function copyRect(rect) {
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height
    };
  }

  function selectionInsideHost(selection) {
    const node = selection.anchorNode;

    if (!node) {
      return false;
    }

    const root = typeof node.getRootNode === "function"
      ? node.getRootNode()
      : null;

    return root === state.shadow;
  }

  function isInsideHost(event) {
    const path = typeof event.composedPath === "function"
      ? event.composedPath()
      : [];

    return path.includes(state.host);
  }

  function isEditableElement(target) {
    if (!(target instanceof Element)) {
      return false;
    }

    return Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'
      )
    );
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }
})();
