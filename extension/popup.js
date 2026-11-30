"use strict";
const status = document.getElementById("status");
const result = document.getElementById("result");
let activeTab;
function show(message, error = false) { status.textContent = message; status.className = error ? "error" : ""; }
async function send(message) {
  const reply = await browser.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error || "A extensão não respondeu. Recarregue-a e tente novamente.");
  return reply;
}
async function run(button, work) {
  button.disabled = true; result.hidden = true;
  try { await work(); } catch (error) { show(error.message, true); }
  finally { button.disabled = false; }
}
const ready = browser.tabs.query({ active: true, currentWindow: true }).then(async tabs => {
  activeTab = tabs[0];
  if (activeTab) {
    const reply = await browser.runtime.sendMessage({ type: "hanbridge:lastError", tabId: activeTab.id });
    if (reply?.error) show(reply.error, true);
  }
}).catch(error => show(error.message, true));
for (const command of ["page", "restore"]) {
  const button = document.getElementById(command);
  button.addEventListener("click", () => run(button, async () => {
    await ready;
    show(command === "page" ? "Iniciando tradução…" : "Restaurando…");
    await send({ type: "hanbridge:action", command, tabId: activeTab?.id });
    window.close();
  }));
}
const translateButton = document.getElementById("translate");
translateButton.addEventListener("click", () => run(translateButton, async () => {
  const text = document.getElementById("text").value.trim();
  if (!/\p{Script=Han}/u.test(text)) throw new Error("Cole uma palavra ou frase em chinês para traduzir.");
  show("Traduzindo…");
  const reply = await send({ type: "hanbridge:translate", text });
  result.textContent = reply.text; result.hidden = false;
  show(reply.unchanged ? "O serviço manteve o texto original. Tente uma frase maior para dar contexto." : "Tradução para inglês");
}));
const diagnostic = document.getElementById("diagnostic");
diagnostic.addEventListener("click", () => run(diagnostic, async () => {
  show("Testando com uma frase de exemplo…");
  const reply = await send({ type: "hanbridge:diagnostic" });
  show("Conexão funcionando. Resposta do tradutor:"); result.textContent = reply.text; result.hidden = false;
}));
