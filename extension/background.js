"use strict";
const translator = new HanBridgeTranslate.Translator();
const lastErrors = new Map();
const MENU = [
  { id: "hanbridge-page", title: "Traduzir página: chinês → inglês", contexts: ["page", "selection", "link", "image"] },
  { id: "hanbridge-selection", title: "Traduzir seleção para inglês", contexts: ["selection"] },
  { id: "hanbridge-panel", title: "Mostrar painel · HanBridge", contexts: ["page", "selection"] },
  { id: "hanbridge-stop", title: "Parar tradução · HanBridge", contexts: ["page", "selection"] },
  { id: "hanbridge-restore", title: "Restaurar texto original · HanBridge", contexts: ["page", "selection"] }
];
async function createMenus() {
  await browser.contextMenus.removeAll();
  for (const item of MENU) browser.contextMenus.create(item);
}
browser.runtime.onInstalled.addListener(createMenus);
browser.runtime.onStartup.addListener(createMenus);

function failure(error) { return { ok: false, error: error.message || String(error), code: error.code || "ERROR" }; }
async function markError(tabId, error) {
  lastErrors.set(tabId, error.message || String(error));
  await browser.action.setBadgeText({ tabId, text: "!" }).catch(() => {});
  await browser.action.setBadgeBackgroundColor({ tabId, color: "#a63232" }).catch(() => {});
  await browser.action.setTitle({ tabId, title: `HanBridge: ${error.message}` }).catch(() => {});
}
async function dispatch(tabId, command, text) {
  if (!Number.isInteger(tabId)) throw new Error("Abra uma página da web para traduzir.");
  try {
    const tab = await browser.tabs.get(tabId);
    if (tab.url && !/^(https?|file):/i.test(tab.url)) throw new Error("Restricted page");
    const injected = await browser.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ["content.js"] });
    if (!injected?.length || injected.some(frame => frame.error)) throw new Error("Script injection failed");
  } catch (_) {
    throw new Error("O Firefox não permite modificar esta página. Abra um site comum (http/https). Páginas internas, a loja de extensões e o leitor de PDF são restritos.");
  }
  const response = await browser.tabs.sendMessage(tabId, { type: "hanbridge:command", command, text }, { frameId: 0 });
  if (!response?.ok) throw new Error(response?.error || "Não foi possível iniciar a tradução. Recarregue a página.");
  lastErrors.delete(tabId);
  await browser.action.setBadgeText({ tabId, text: "" });
  await browser.action.setTitle({ tabId, title: "HanBridge · Chinês → Inglês" });
  return { ok: true };
}
browser.contextMenus.onClicked.addListener(async (info, tab) => {
  const commands = { "hanbridge-page": "page", "hanbridge-selection": "selection", "hanbridge-restore": "restore", "hanbridge-panel": "panel", "hanbridge-stop": "stop" };
  if (!commands[info.menuItemId]) return;
  try { await dispatch(tab.id, commands[info.menuItemId], info.selectionText); }
  catch (error) {
    await markError(tab.id, error);
    // Firefox permits opening the action popup from a context-menu handler.
    await browser.action.openPopup().catch(() => {});
  }
});
browser.tabs.onRemoved.addListener(tabId => lastErrors.delete(tabId));
browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || !message || typeof message !== "object") return;
  if (message.type === "hanbridge:translate") {
    return translator.translate(message.text).then(text => ({ ok: true, text, unchanged: text.trim() === message.text.trim() }), failure);
  }
  // Only extension UI may dispatch tab actions and diagnostics.
  if (sender.tab && !sender.url?.startsWith(browser.runtime.getURL(""))) return;
  if (message.type === "hanbridge:diagnostic") {
    return translator.translate("我想学习中文。", { fresh: true }).then(text => ({ ok: true, text }), failure);
  }
  if (message.type === "hanbridge:lastError") return Promise.resolve({ error: lastErrors.get(message.tabId) || "" });
  if (message.type === "hanbridge:action" && ["page", "restore", "panel", "stop"].includes(message.command)) {
    return dispatch(message.tabId, message.command).catch(async error => { await markError(message.tabId, error); return failure(error); });
  }
});
