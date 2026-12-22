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
chrome.storage.local.get({ ...defaults, chaveIA: "", emailAcelerato: "", tokenAcelerato: "" }).then((cfg) => {
  mostrar(cfg);
  ["chaveIA", "emailAcelerato", "tokenAcelerato"].forEach((id) => ($(id).value = cfg[id]));
});

async function salvar() {
  const cfg = {};
  ["chaveIA", "emailAcelerato", "tokenAcelerato"].forEach((id) => (cfg[id] = $(id).value.trim()));
  ids.forEach((id) => (cfg[id] = $(id).value.trim()));
  ["modeloPrivado", "modeloPublico", "modeloIA", "tipoApontamento", "aceleratoUrl", "etapasFinais"].forEach((id) => { if (!cfg[id]) cfg[id] = defaults[id]; });
  await chrome.storage.local.set(cfg);
}

$("salvar").onclick = async () => { await salvar(); aviso("Salvo."); };

$("padrao").onclick = () => {
  mostrar(defaults);
  aviso("Padrões carregados. Clique em Salvar.");
};

// Só consulta as listas de categorias, tipos e prioridades: não grava nada no Acelerato.
$("testarApi").onclick = async () => {
  await salvar();
  $("testeApi").textContent = "Testando...";
  try {
    const c = await Acelerato.cadastros(true);
    $("testeApi").textContent = `Acelerato conectado: ${c.categorias.length} categorias, ${c.tipos.length} tipos e ${c.prioridades.length} prioridades.` +
      (c.eu ? "" : " Não achei o seu usuário pelo e-mail, então o ticket não será atribuído a você.");
  } catch (e) { $("testeApi").textContent = "Não funcionou: " + e.message + "."; }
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
