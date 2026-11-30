(() => {
  "use strict";
  if (globalThis.__hanbridgeLoaded) return;
  globalThis.__hanbridgeLoaded = true;
  const HAN = /\p{Script=Han}/u;
  const excluded = "script,style,noscript,textarea,input,select,option,code,pre,kbd,samp,svg,math,canvas,[hidden],[aria-hidden='true'],[contenteditable]:not([contenteditable='false'])";
  const originals = new Map();
  let processed = new WeakMap();
  let pageRun = 0, selectionRun = 0, running = false, observer = null, scanTimer = null;
  let panel, ui, status, result, stopButton, restoreButton, dynamicToggle, copyButton;
  let translated = 0, unchanged = 0, failed = 0, completed = 0, total = 0, busy = false;
  let panelHidden = false, progressTimer = null;
  let panelMode = "page";
  function make(tag, text, parent, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    if (parent) parent.append(element);
    return element;
  }
  function ensurePanel() {
    if (panel?.isConnected) return;
    panel = document.createElement("div");
    panel.id = "hanbridge-panel";
    panel.style.setProperty("all", "initial", "important");
    // The all:initial rule overrides the browser's default [hidden] display rule.
    panel.style.setProperty("display", panelHidden ? "none" : "block", "important");
    panel.style.setProperty("position", "fixed", "important");
    panel.style.setProperty("right", "18px", "important");
    panel.style.setProperty("bottom", "18px", "important");
    panel.style.setProperty("z-index", "2147483647", "important");
    ui = panel.attachShadow({ mode: "open" });
    const style = make("style", "", ui);
    style.textContent = `
      :host { color-scheme: light; }
      * { box-sizing: border-box; } .card { width: min(370px, calc(100vw - 36px)); max-height: 75vh; overflow: auto; padding: 20px; border: 1px solid #d8e0d9; border-radius: 18px; box-shadow: 0 12px 50px #152f3433; background: #fffdf7; color: #183b34; font: 14px/1.5 system-ui, sans-serif; text-align: left; }
      header { display: flex; align-items: center; justify-content: space-between; gap: 20px; } strong { font-size: 17px; letter-spacing: -.5px; } .route { margin: 4px 0 16px; color: #6a786f; font-size: 12px; }
      button { font: inherit; cursor: pointer; border: 1px solid #ced7cc; border-radius: 9px; background: #f2f5ec; color: #183b34; padding: 7px 11px; } button:hover { background: #e3edd9; } button:focus-visible { outline: 3px solid #63904b; outline-offset: 2px; } .close { padding: 2px 9px; font-size: 20px; }
      .status { white-space: pre-wrap; overflow-wrap: anywhere; margin: 8px 0; } .error { color: #a12b2b; } .result { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 35vh; overflow: auto; font-size: 17px; margin: 12px 0; }
      footer { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; } label { display: flex; gap: 8px; align-items: center; font-size: 12px; margin-top: 12px; } input { accent-color: #215448; } [hidden] { display: none !important; }
    `;
    const card = make("section", "", ui, "card"); card.setAttribute("aria-label", "HanBridge — tradução");
    const header = make("header", "", card); make("strong", "HanBridge", header);
    const close = make("button", "×", header, "close"); close.setAttribute("aria-label", "Fechar painel");
    close.title = "Ocultar painel e continuar traduzindo";
    close.addEventListener("click", hidePanel);
    make("p", "CHINÊS → ENGLISH", card, "route");
    status = make("p", "", card, "status"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    result = make("div", "", card, "result");
    const dynamicLabel = make("label", "", card);
    dynamicToggle = make("input", "", dynamicLabel); dynamicToggle.type = "checkbox";
    make("span", "Traduzir novos textos enquanto esta página estiver aberta", dynamicLabel);
    dynamicToggle.addEventListener("change", () => {
      if (dynamicToggle.checked) {
        running = true; stopButton.hidden = false; observe(); queueScan();
      } else {
        observer?.disconnect(); stopButton.hidden = !busy;
        if (!busy) running = false;
      }
    });
    const footer = make("footer", "", card);
    stopButton = make("button", "Parar", footer); stopButton.hidden = true;
    stopButton.addEventListener("click", () => { stopPage(); show("Tradução interrompida. Você pode restaurar o original."); });
    restoreButton = make("button", "Restaurar original", footer); restoreButton.addEventListener("click", restore);
    copyButton = make("button", "Copiar tradução", footer); copyButton.hidden = true;
    copyButton.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(result.textContent); copyButton.textContent = "Copiado"; }
      catch (_) { show("Selecione o texto da tradução e use Ctrl+C para copiar."); }
    });
    make("p", "Ao traduzir, os trechos são enviados ao Google.", card, "route");
    document.documentElement.append(panel);
  }
  function show(message, error = false) {
    ensurePanel(); status.textContent = message; status.className = `status${error ? " error" : ""}`;
  }
  function hidePanel() {
    panelHidden = true;
    if (panel) { panel.hidden = true; panel.style.setProperty("display", "none", "important"); }
  }
  function openPanel() {
    panelHidden = false; ensurePanel(); panel.hidden = false;
    panel.style.setProperty("display", "block", "important");
  }
  function progress() {
    if (progressTimer !== null) return;
    progressTimer = setTimeout(() => {
      progressTimer = null;
      if (running && busy && panelMode === "page") show(`Traduzindo… ${completed} de ${total} trechos processados.`);
    }, 120);
  }
  function stopPage() {
    pageRun++; running = false; busy = false; observer?.disconnect(); clearTimeout(scanTimer); scanTimer = null;
    clearTimeout(progressTimer); progressTimer = null;
    if (stopButton) stopButton.hidden = true;
  }
  function restore() {
    stopPage(); selectionRun++;
    let count = 0;
    for (const [node, record] of originals) {
      if (node.isConnected && node.nodeValue === record.translated) { node.nodeValue = record.original; count++; }
    }
    originals.clear(); processed = new WeakMap(); result && (result.textContent = "");
    show(count ? `Texto original restaurado (${count} trechos).` : "Não há texto traduzido para restaurar.");
    copyButton.hidden = true;
  }
  function candidate(node) {
    const parent = node.parentElement;
    if (!parent || !node.isConnected || !HAN.test(node.nodeValue) || parent.closest(excluded)) return false;
    if (parent.isContentEditable || !parent.getClientRects().length || getComputedStyle(parent).visibility !== "visible") return false;
    const record = originals.get(node);
    if (record && node.nodeValue === record.translated) return false;
    if (processed.get(node) === node.nodeValue) return false;
    return true;
  }
  function collect() {
    // Content in inputs, code and hidden elements is never sent for page translation.
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const nodes = []; let node;
    while ((node = walker.nextNode())) if (candidate(node)) nodes.push(node);
    return nodes;
  }
  async function translate(text) {
    const reply = await browser.runtime.sendMessage({ type: "hanbridge:translate", text });
    if (!reply?.ok) {
      const error = new Error(reply?.error || "A extensão não respondeu. Recarregue a página e tente novamente.");
      error.code = reply?.code || "NETWORK"; throw error;
    }
    return reply.text;
  }
  function queueScan() {
    if (scanTimer !== null || !running || !dynamicToggle.checked) return;
    // Throttle instead of debounce: a busy page must not postpone translation forever.
    scanTimer = setTimeout(() => { scanTimer = null; void processPage(pageRun); }, 350);
  }
  function observe() {
    observer ??= new MutationObserver(records => {
      if (records.some(record => record.type === "characterData"
        ? HAN.test(record.target.nodeValue) && processed.get(record.target) !== record.target.nodeValue
        : [...record.addedNodes].some(node => HAN.test(node.textContent)))) queueScan();
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
  }
  async function processPage(run) {
    if (!running || run !== pageRun) return;
    if (busy) { queueScan(); return; }
    busy = true;
    const nodes = collect(); total += nodes.length;
    let index = 0, error = null;
    async function worker() {
      while (running && run === pageRun && !error) {
        const node = nodes[index++]; if (!node) break;
        if (!candidate(node)) continue;
        const original = node.nodeValue;
        try {
          const english = await translate(original.trim());
          if (!running || run !== pageRun) break;
          // Never overwrite content edited by the website while the request was in flight.
          if (!node.isConnected || node.nodeValue !== original || !candidate(node)) continue;
          const whitespace = original.match(/^(\s*)[\s\S]*?(\s*)$/);
          const value = whitespace[1] + english + whitespace[2];
          if (english.trim() === original.trim()) {
            processed.set(node, original); unchanged++;
          } else {
            originals.set(node, { original, translated: value }); node.nodeValue = value; translated++;
          }
          completed++; progress();
        } catch (caught) {
          if (!running || run !== pageRun) break;
          if (["TOO_LONG", "EMPTY", "INPUT"].includes(caught.code)) {
            processed.set(node, original); failed++; completed++; progress();
          } else error = caught;
        }
      }
    }
    // Feed short text fragments together to the translator's bounded batch queue.
    await Promise.all(Array.from({ length: Math.min(12, nodes.length) }, worker));
    if (run !== pageRun) return;
    busy = false;
    clearTimeout(progressTimer); progressTimer = null;
    if (error) {
      stopPage(); panelMode = "page";
      show(`${error.message}\n${translated} trecho(s) traduzido(s). O restante foi preservado.`, true);
      return;
    }
    for (const node of originals.keys()) if (!node.isConnected) originals.delete(node);
    if (panelMode === "page") {
      show(completed ? `Concluído: ${translated} trechos em inglês.${unchanged ? ` ${unchanged} mantido(s) como no original.` : ""}${failed ? ` ${failed} trecho(s) não puderam ser traduzidos.` : ""}${dynamicToggle.checked ? " Aguardando novos textos…" : ""}`
        : "Nenhum texto chinês acessível encontrado. Textos dentro de imagens, PDFs ou quadros incorporados não são traduzidos nesta versão.");
    }
    stopButton.hidden = !dynamicToggle.checked;
    if (!dynamicToggle.checked) running = false;
  }
  function startPage() {
    stopPage(); openPanel(); selectionRun++; panelMode = "page"; processed = new WeakMap();
    result.textContent = ""; copyButton.hidden = true; dynamicToggle.parentElement.hidden = false;
    running = true; translated = 0; unchanged = 0; failed = 0; completed = 0; total = 0; stopButton.hidden = false;
    show("Procurando texto chinês…");
    if (dynamicToggle.checked) observe();
    void processPage(pageRun);
  }
  async function startSelection(text) {
    openPanel(); panelMode = "selection"; const run = ++selectionRun;
    result.textContent = ""; copyButton.hidden = true; copyButton.textContent = "Copiar tradução";
    dynamicToggle.parentElement.hidden = true;
    if (!text?.trim() || !HAN.test(text)) { show("Selecione uma palavra ou frase em chinês.", true); return; }
    if (text.length > 20000) { show("A seleção é muito longa. Selecione até 20 mil caracteres por vez.", true); return; }
    show("Traduzindo seleção…");
    try {
      const english = await translate(text);
      if (run !== selectionRun) return;
      result.textContent = english; copyButton.hidden = false;
      show(english.trim() === text.trim() ? "O serviço manteve este trecho no original. Isso pode acontecer com nomes próprios e termos curtos." : "Tradução da seleção");
    } catch (error) { if (run === selectionRun) show(error.message, true); }
  }
  browser.runtime.onMessage.addListener(message => {
    if (message?.type !== "hanbridge:command") return;
    if (message.command === "page") startPage();
    else if (message.command === "selection") void startSelection(message.text || window.getSelection()?.toString());
    else if (message.command === "restore") restore();
    else if (message.command === "panel") openPanel();
    else if (message.command === "stop") { stopPage(); show("Tradução interrompida. Você pode restaurar o original."); }
    else return Promise.resolve({ ok: false, error: "Comando desconhecido." });
    return Promise.resolve({ ok: true });
  });
})();
