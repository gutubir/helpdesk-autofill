// Clique no ícone (ou Alt+Shift+H) abre o painel só na aba atual.
// Nada roda em outras páginas e nenhum texto sai do navegador.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["defaults.js", "content.js"] });
  } catch (e) {
    console.warn("Helpdesk Autofill: não foi possível abrir nesta página.", e);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "opcoes") chrome.runtime.openOptionsPage();
});
