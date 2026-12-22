const defaults = self.HD_DEFAULTS;
const ids = Object.keys(defaults);
const $ = (id) => document.getElementById(id);

function mostrar(cfg) {
  ids.forEach((id) => ($(id).value = cfg[id]));
}
function aviso(t) {
  $("ok").textContent = t;
  setTimeout(() => ($("ok").textContent = ""), 2500);
}

// A chave fica fora dos padrões para "Restaurar padrões" não apagar e a página do ticket não ler.
chrome.storage.local.get({ ...defaults, chaveIA: "" }).then((cfg) => {
  mostrar(cfg);
  $("chaveIA").value = cfg.chaveIA;
});

async function salvar() {
  const cfg = { chaveIA: $("chaveIA").value.trim() };
  ids.forEach((id) => (cfg[id] = $(id).value.trim()));
  ["modeloPrivado", "modeloPublico", "modeloIA", "tipoApontamento"].forEach((id) => { if (!cfg[id]) cfg[id] = defaults[id]; });
  await chrome.storage.local.set(cfg);
}

$("salvar").onclick = async () => { await salvar(); aviso("Salvo."); };

$("padrao").onclick = () => {
  mostrar(defaults);
  aviso("Padrões carregados. Clique em Salvar.");
};

// Testa a IA com um ticket fictício.
$("testar").onclick = async () => {
  await salvar();
  $("teste").textContent = "Testando...";
  const r = await chrome.runtime.sendMessage({
    type: "ia",
    ticket: {
      contato: "Maria", organizacao: "EMPRESA TESTE", titulo: "Erro na impressao",
      descricao: "cliente nao consegue imprimir o relatorio de vendas. vi que a impressora padrao estava errada, ajustei e imprimiu certo."
    }
  });
  $("teste").textContent = r.ok
    ? "IA funcionando.\n\nPrivado: " + r.privado + "\n\nPúblico: Conforme atendimento, " + r.publico
    : "Não funcionou: " + r.erro + ".";
};
