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

const segredos = ["chaveIA", "emailAcelerato", "tokenAcelerato", "gotoToken", "gotoClientId", "gotoClientSecret", "gotoConta"];

// A chave fica fora dos padrões para "Restaurar padrões" não apagar e a página do ticket não ler.
chrome.storage.local.get({ ...defaults, ...Object.fromEntries(segredos.map((id) => [id, ""])) }).then((cfg) => {
  mostrar(cfg);
  segredos.forEach((id) => ($(id).value = cfg[id]));
});

async function salvar() {
  const cfg = {};
  segredos.forEach((id) => (cfg[id] = $(id).value.trim()));
  ids.forEach((id) => (cfg[id] = $(id).value.trim()));
  ["modeloPrivado", "modeloPublico", "modeloIA", "tipoApontamento", "aceleratoUrl", "etapasFinais"].forEach((id) => { if (!cfg[id]) cfg[id] = defaults[id]; });
  await chrome.storage.local.set(cfg);
  await chrome.storage.session.remove("gotoAcesso");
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

// Só lê as ligações de hoje.
$("testarGoto").onclick = async () => {
  await salvar();
  $("testeGoto").textContent = "Testando...";
  const r = await chrome.runtime.sendMessage({ type: "testarGoto" });
  $("gotoConta").value = (await chrome.storage.local.get({ gotoConta: "" })).gotoConta;
  const c = r.chamadas && r.chamadas[0];
  $("testeGoto").textContent = r.erro ? "Não funcionou: " + r.erro + "."
    : !r.chamadas ? "Preencha o token, o Client ID e o Client Secret."
    : !c ? "GoTo conectado, mas não há ligação atendida hoje."
    : `GoTo conectado: ${r.chamadas.length} ligações atendidas hoje.\nCompare com a lista do GoTo:\n` +
      r.chamadas.slice(0, 5).map((x) => `${x.realizada ? "Realizada" : "Recebida"}: ${x.nome}, das ${x.inicio} às ${x.fim} (durou ${x.duracao})`).join("\n");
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
