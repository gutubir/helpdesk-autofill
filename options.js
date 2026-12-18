const defaults = self.HD_DEFAULTS;
const ids = Object.keys(defaults);
const $ = (id) => document.getElementById(id);

function mostrar(cfg) {
  ids.forEach((id) => ($(id).type === "checkbox" ? ($(id).checked = cfg[id]) : ($(id).value = cfg[id])));
}
function aviso(t) {
  $("ok").textContent = t;
  setTimeout(() => ($("ok").textContent = ""), 1500);
}

chrome.storage.local.get(defaults).then(mostrar);

$("salvar").onclick = async () => {
  const cfg = {};
  ids.forEach((id) => (cfg[id] = $(id).type === "checkbox" ? $(id).checked : $(id).value.trim()));
  if (!cfg.modeloPrivado) cfg.modeloPrivado = defaults.modeloPrivado;
  if (!cfg.modeloPublico) cfg.modeloPublico = defaults.modeloPublico;
  await chrome.storage.local.set(cfg);
  aviso("Salvo.");
};

$("padrao").onclick = () => {
  mostrar(defaults);
  aviso("Padrões carregados. Clique em Salvar.");
};

// Mostra se a IA local do Chrome existe neste computador.
(async () => {
  let t = "IA local: não disponível neste Chrome.";
  try {
    if (typeof LanguageModel !== "undefined") {
      const a = await LanguageModel.availability();
      t = a === "available" ? "IA local: disponível." : a === "unavailable" ? "IA local: não suportada neste computador." : "IA local: precisa baixar o modelo (" + a + ").";
    }
  } catch (_) {}
  $("iaStatus").textContent = t;
})();
