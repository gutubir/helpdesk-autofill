// Tela de atendimento: monta ticket e comentários com a IA e grava pela API do Acelerato.
// Nada é gravado antes do clique em "Criar tudo".
const $ = (id) => document.getElementById(id);
const st = (t, erro) => { $("st").textContent = t; $("st").className = erro ? "erro" : ""; };
const existente = () => document.querySelector("[name=modo]:checked").value === "existente";
const textoErro = (e) => (e && e.message) || String(e);

let chamadas = [];
let eu = null;
let aberto = null;      // ticket existente já conferido: { numero, contato, organizacao, titulo, descricao }
let origem = "";
let incerto = "";       // gravação sem resposta: "ticket", "privado" ou "publico"
let ocupado = false;
let etapaDepois = "";
let criadoAqui = 0;     // número do ticket criado nesta tela
let vez = 0;            // descarta respostas de buscas antigas
const nomeProprio = (s) => s.trim().replace(/\s+/g, " ").replace(/^\p{Ll}|(?<=\s)\p{Ll}(?=\p{L}{3})/gu, (l) => l.toUpperCase());
let abaDoTicket = Number(new URLSearchParams(location.search).get("aba")) || 0;

function opcoes(sel, lista, vazio) {
  sel.textContent = "";
  if (lista.length !== 1) sel.add(new Option(lista.length ? "Escolha..." : vazio || "Nada encontrado", ""));
  lista.forEach((x) => sel.add(new Option(x.nome + (x.email ? " (" + x.email + ")" : ""), x.id)));
}

// ---------- ligação ----------
function horario() {
  const h = $("hora").value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  const d = $("duracao").value.trim().match(/^(?:(\d+):)?(\d{1,3}):([0-5]\d)$/);
  if (!h || !d) return null;
  const seg = Number(d[1] || 0) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  // Pela API do GoTo, o horário em que a ligação terminou já vem pronto.
  const c = chamadas[$("ligacao").value];
  if (c && c.fim > c.inicio && c.inicio === $("hora").value.trim() && c.duracao === $("duracao").value.trim()) return { inicio: c.inicio, termino: c.fim };
  // Arredonda o minuto para cima: 11:51 + 06:31 = 11:58.
  const ini = Number(h[1]) * 60 + Number(h[2]);
  const fim = Math.min(ini + Math.max(1, Math.ceil(seg / 60)), 23 * 60 + 59);
  const f = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  return { inicio: f(ini), termino: f(fim) };
}
function mostrarHorario() {
  const h = horario();
  $("inicio").textContent = h ? h.inicio : "--:--";
  $("termino").textContent = h ? h.termino : "--:--";
}
function usarLigacao() {
  const c = chamadas[$("ligacao").value];
  $("hora").value = c ? c.inicio : "";
  $("duracao").value = c ? c.duracao : "";
  // No GoTo o nome costuma ser "Contato- empresa".
  const partes = c ? c.nome.split(/\s*[-–]\s*/) : [];
  if (!existente()) $("nomeContato").value = partes.length > 1 && /\p{L}{2}/u.test(partes[0]) ? nomeProprio(partes[0]) : "";
  if (c && !$("organizacao").value) $("busca").value = /\p{L}{2}/u.test(c.nome) ? c.nome : "";
  mostrarHorario();
}
async function lerLigacoes() {
  const r = await chrome.runtime.sendMessage({ type: "chamadas" }).catch(() => null);
  chamadas = (r && r.chamadas) || [];
  $("ligacao").textContent = "";
  chamadas.forEach((c, i) => $("ligacao").add(new Option(`${c.inicio} · ${c.duracao} · ${c.nome}`, i)));
  $("ligacao").add(new Option("Digitar à mão", ""));
  $("notaLig").textContent = chamadas.length ? r.aviso || "" : "Não li a ligação: " + ((r && r.erro) || "não consegui ler o GoTo") + ". Digite a hora e a duração.";
  if (chamadas.length) { $("ligacao").value = "0"; usarLigacao(); }
}

// ---------- ticket ----------
function mudarModo() {
  $("blocoNovo").hidden = $("blocoTextos").hidden = existente();
  $("blocoExistente").hidden = !existente();
}
function modo(v) { document.querySelector(`[name=modo][value=${v}]`).checked = true; mudarModo(); }

async function carregarListas(atualizar) {
  const c = await Acelerato.cadastros(atualizar);
  const { ultimosCampos: u = {} } = await chrome.storage.local.get("ultimosCampos");
  eu = c.eu;
  for (const [id, lista] of [["categoria", c.categorias], ["tipo", c.tipos], ["prioridade", c.prioridades]]) {
    opcoes($(id), lista);
    if (lista.some((x) => x.id === u[id])) $(id).value = u[id];
  }
  $("rotuloMim").hidden = !eu;
}
async function buscarCliente() {
  const nome = $("busca").value.trim();
  if (nome.length < 2) return st("Digite o nome do cliente para buscar.", true);
  const v = ++vez;
  st("Buscando o cliente...");
  opcoes($("organizacao"), []); opcoes($("contato"), []);
  let l = await Acelerato.organizacoes(nome);
  // O nome no GoTo costuma ser "Contato- empresa": sem resultado, tenta só a empresa.
  const empresa = nome.split(/\s*[-–]\s*/).slice(1).join(" ").trim();
  if (!l.length && empresa.length > 2) l = await Acelerato.organizacoes(empresa);
  if (v !== vez) return;
  opcoes($("organizacao"), l);
  st(l.length ? (l.length === 1 ? "Cliente encontrado: " + l[0].nome + "." : "Escolha a organização.") : "Nenhum cliente com esse nome. Tente só uma parte dele.", !l.length);
  if (l.length === 1) await buscarContatos();
}
async function buscarContatos() {
  const org = $("organizacao").value;
  opcoes($("contato"), []);
  if (!org) return;
  const v = ++vez;
  const l = await Acelerato.usuarios({ organizacaoKey: org });
  if (v !== vez) return;
  opcoes($("contato"), l, "Sem contatos cadastrados");
}
async function carregarTicket() {
  const n = Number($("numero").value.replace(/\D/g, ""));
  aberto = null;
  $("notaTicket").textContent = "";
  if (!n) throw new Error("digite o número do ticket");
  const t = await Acelerato.chamado(n);
  const nome = (x) => (x && x.nome) || "";
  aberto = {
    numero: n, titulo: t.titulo || "", organizacao: nome(t.organizacao), contato: ((Acelerato.campoContato(t) || {}).valor || "").trim(),
    descricao: new DOMParser().parseFromString((t.descricao || "").replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, "$&\n"), "text/html").body.textContent.trim().slice(0, 6000)
  };
  const campo = Acelerato.campoContato(t);
  if (campo && campo.campoPersonalizadoKey) await chrome.storage.local.set({ chaveContato: campo.campoPersonalizadoKey });
  $("nomeContato").value = nomeProprio(aberto.contato);
  $("notaTicket").textContent = `#${n} · ${aberto.titulo} · ${aberto.organizacao}`;
  $("abrir").hidden = false;
}
const numeroConferido = () => aberto && aberto.numero === Number($("numero").value.replace(/\D/g, ""));

// ---------- textos ----------
async function escrever() {
  const relato = $("relato").value.trim();
  if (existente() && !numeroConferido()) await carregarTicket();
  if (!relato && !(existente() && aberto.descricao)) return st("Escreva em uma frase o que aconteceu.", true);
  const contato = nomeProprio($("nomeContato").value);
  if (!contato) return st("Preencha o nome de contato: é ele que vai no comentário interno.", true);
  const escolhido = (id) => { const o = $(id).selectedOptions[0]; return o && o.value ? o.text.replace(/ \([^()]*@[^()]*\)$/, "") : ""; };
  const t = existente() ? { ...aberto, contato } : { contato, organizacao: escolhido("organizacao") };
  st("Escrevendo com a IA (até 25 segundos)...");
  const r = await chrome.runtime.sendMessage({ type: "iaAtendimento", dados: { ...t, relato } });
  if (!r.ok) return st("Não consegui escrever: " + r.erro + ".", true);
  const h = new Date().getHours();
  const cfg = await chrome.storage.local.get({ modeloPublico: HD_DEFAULTS.modeloPublico });
  const frase = r.publico.replace(/^conforme (?:o )?atendimento,?\s*/i, "").replace(/[.\s]+$/, "");
  const valores = {
    saudacao: h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite", tratativa_frase: frase, tratativa: frase + ".",
    contato: t.contato, organizacao: t.organizacao, numero: existente() ? aberto.numero : "", titulo: existente() ? aberto.titulo : r.titulo, descricao: r.descricao
  };
  $("titulo").value = r.titulo;
  $("descricao").value = r.descricao;
  $("privado").value = r.privado;
  $("publico").value = cfg.modeloPublico.replace(/\{(\w+)\}/g, (tudo, k) => (k in valores ? valores[k] || "" : tudo));
  st("Revise os textos. Nada foi gravado ainda.");
}

// ---------- base de conhecimento ----------
async function mostrarBase() {
  const casos = await Base.lista(), novos = casos.filter((c) => !c.copiado);
  $("notaBase").textContent = novos.length
    ? `${novos.length} ${novos.length === 1 ? "caso novo" : "casos novos"}. Tire no × os que não interessam.` + (novos.length > Base.POR_VEZ ? ` Copio ${Base.POR_VEZ} por vez.` : "")
    : "Nenhum caso novo. Eles entram aqui quando você clica em Criar tudo.";
  $("casos").textContent = "";
  novos.forEach((c) => {
    const d = document.createElement("div"), t = document.createElement("span"), x = document.createElement("button");
    d.className = "caso";
    t.textContent = `#${c.numero} · ${c.titulo || c.relato} · ${c.cliente}`;
    x.textContent = "×";
    x.title = "Tirar da lista";
    x.onclick = () => rodar(async () => {
      if (!confirm(`Tirar o caso do ticket #${c.numero} da lista? O ticket no Acelerato não muda.`)) return;
      await Base.remover(c.id);
      await mostrarBase();
    });
    d.append(t, x);
    $("casos").append(d);
  });
  $("copiarBase").disabled = !novos.length;
  $("recopiarBase").hidden = !(await chrome.storage.local.get({ ultimaCopia: [] })).ultimaCopia.length;
}
async function copiarBase() {
  const novos = (await Base.lista()).filter((c) => !c.copiado).slice(0, Base.POR_VEZ);
  if (!novos.length) return st("Nenhum caso novo para copiar.", true);
  await navigator.clipboard.writeText(Base.texto(novos));
  const ids = novos.map((c) => c.id);
  await chrome.storage.local.set({ ultimaCopia: ids });
  await Base.marcar(ids);
  await mostrarBase();
  st(`Copiei ${novos.length} ${novos.length === 1 ? "caso" : "casos"}. Agora cole no chat da skill.`);
}
async function recopiarBase() {
  const { ultimaCopia } = await chrome.storage.local.get({ ultimaCopia: [] });
  const casos = (await Base.lista()).filter((c) => ultimaCopia.includes(c.id));
  await navigator.clipboard.writeText(Base.texto(casos));
  st(`Copiei de novo ${casos.length} ${casos.length === 1 ? "caso" : "casos"}. Agora cole no chat da skill.`);
}
// Os comentários já estão no ticket: uma falha aqui só vira aviso, nunca interrompe.
async function guardarCaso(n) {
  if (!$("fazBase").checked || !($("privado").value.trim() || $("relato").value.trim())) return "";
  try {
    const cat = $("categoria").selectedOptions[0];
    const guardou = await Base.guardar({
      numero: n, titulo: aberto.titulo, cliente: aberto.organizacao, categoria: criadoAqui === n && cat && cat.value ? cat.text : "",
      pedido: aberto.descricao, relato: $("relato").value, interno: $("privado").value
    });
    await mostrarBase();
    return guardou ? "\nCaso guardado para a base de conhecimento." : "";
  } catch (_) {
    return "\nNão consegui guardar o caso para a base de conhecimento.";
  }
}

// ---------- gravação ----------
async function criar() {
  const novo = !existente();
  const val = (id) => $(id).value.trim();
  const falta = [];
  if (novo) {
    [["organizacao", "organização"], ["contato", "solicitante"], ["categoria", "categoria"], ["tipo", "tipo de ticket"], ["prioridade", "prioridade"], ["titulo", "título"], ["descricao", "descrição"]]
      .forEach(([id, n]) => { if (!val(id)) falta.push(n); });
  }
  if ($("fazPrivado").checked && !val("privado")) falta.push("comentário interno");
  if ($("fazPublico").checked && !val("publico")) falta.push("comentário público");
  if (falta.length) return st("Falta preencher: " + falta.join(", ") + ".", true);
  if (!novo && !$("fazPrivado").checked && !$("fazPublico").checked && !$("fazEtapa").checked) return st("Não há nada marcado para fazer.", true);
  if (!novo && !numeroConferido()) {
    await carregarTicket();
    return st("Confira se o ticket é este mesmo e clique de novo em Criar tudo.");
  }
  if (incerto) {
    const oque = { ticket: "o ticket", privado: "o comentário interno", publico: "o comentário público" }[incerto];
    if (!confirm("Na última tentativa não tive resposta e " + oque + " pode ter sido criado.\n\nVocê já olhou no Acelerato e ele NÃO está lá?")) {
      return st(incerto === "ticket" ? "Se o ticket já foi criado, marque \"O ticket já existe\" e digite o número." : "Se o comentário já está no ticket, desmarque ele aqui antes de continuar.");
    }
    incerto = "";
  }

  let etapa = "ticket";
  const feito = [];
  try {
    let n = novo ? 0 : aberto.numero;
    if (novo) {
      st("Criando o ticket...");
      const num = (id) => Number(val(id));
      const campos = { categoria: num("categoria"), tipo: num("tipo"), prioridade: num("prioridade") };
      n = await Acelerato.criarChamado({
        ...campos, titulo: val("titulo"), descricao: val("descricao"), organizacao: num("organizacao"), contato: num("contato"),
        agente: $("mim").checked ? eu : null
      });
      feito.push("ticket #" + n);
      // Daqui em diante o ticket existe: uma nova tentativa só faz o que faltou.
      $("numero").value = criadoAqui = n;
      aberto = { numero: n, titulo: val("titulo"), organizacao: $("organizacao").selectedOptions[0].text, contato: "", descricao: val("descricao") };
      $("notaTicket").textContent = `#${n} · ${aberto.titulo} · ${aberto.organizacao}`;
      $("abrir").hidden = false;
      modo("existente");
      await chrome.storage.local.set({ ultimosCampos: campos });
    }
    if ($("fazPrivado").checked) {
      etapa = "privado";
      st("Criando o comentário interno...");
      const r = await Acelerato.comentar(n, val("privado"), true, novo);
      $("fazPrivado").checked = false;
      if (r.privado !== true) return st(`ATENÇÃO: o Acelerato não confirmou que o comentário interno do ticket #${n} ficou privado. Abra o ticket e confira agora. Não criei o público.`, true);
      feito.push("comentário interno");
    }
    if ($("fazPublico").checked) {
      etapa = "publico";
      st("Criando o comentário público...");
      await Acelerato.comentar(n, val("publico"), false, novo);
      $("fazPublico").checked = false;
      feito.push("comentário público");
    }
    let nota = await guardarCaso(n), movido = "";
    if (novo && val("nomeContato")) {
      const gravou = await Acelerato.gravarContato(n, nomeProprio(val("nomeContato"))).catch(() => false);
      if (!gravou) nota += "\nNão consegui preencher o Nome de contato no ticket: preencha lá.";
    }
    if ($("fazEtapa").checked) {
      etapa = "etapa";
      st("Movendo para " + etapaDepois + "...");
      const jaEsta = await Acelerato.avancar(n, etapaDepois,
        () => confirm("O Acelerato recusou a mudança de etapa enviando os dados do ticket.\n\nPosso tentar enviando só a etapa? A documentação não garante que o resto do ticket fique intacto. Eu confiro depois e aviso se algo mudar."));
      $("fazEtapa").checked = false;
      movido = jaEsta ? "\nNão mudei a etapa: o ticket já está em " + jaEsta + "." : "\nEtapa: " + etapaDepois + ".";
    }
    st("Pronto!" + (feito.length ? " Criei: " + feito.join(", ") + "." : "") + movido + "\nFalta o apontamento" + (horario() ? ": " + horario().inicio + " às " + horario().termino : "") + "." + nota);
  } catch (e) {
    const criando = etapa !== "etapa"; // a mudança de etapa pode ser repetida sem risco
    if (e.incerto && criando) incerto = etapa;
    const nome = { ticket: "o ticket", privado: "o comentário interno", publico: "o comentário público", etapa: "a mudança para " + etapaDepois }[etapa];
    st((feito.length ? "Criei: " + feito.join(", ") + ". " : "") + "Parou em " + nome + ": " + textoErro(e) + "." +
      (e.incerto && criando ? " Ele pode ter sido criado: confira no Acelerato antes de tentar de novo." : " Ajuste e clique de novo: só faço o que faltou."), true);
  }
}

async function mostrarEtapa() {
  const c = await chrome.storage.local.get({ etapaDepois: HD_DEFAULTS.etapaDepois });
  etapaDepois = c.etapaDepois;
  $("nomeEtapa").textContent = etapaDepois;
}

// ---------- botões ----------
async function rodar(fn) {
  if (ocupado) return;
  ocupado = true;
  ["criar", "escrever", "limpar"].forEach((id) => ($(id).disabled = true));
  try { await fn(); } catch (e) { st("Não deu certo: " + textoErro(e) + ".", true); } finally {
    ocupado = false;
    ["criar", "escrever", "limpar"].forEach((id) => ($(id).disabled = false));
  }
}
function limpar() {
  ["busca", "numero", "nomeContato", "relato", "titulo", "descricao", "privado", "publico"].forEach((id) => ($(id).value = ""));
  opcoes($("organizacao"), [], "Busque o cliente"); opcoes($("contato"), [], "Escolha a organização");
  $("fazPrivado").checked = $("fazPublico").checked = $("fazEtapa").checked = $("fazBase").checked = true;
  $("notaTicket").textContent = incerto = "";
  $("abrir").hidden = true;
  aberto = null;
  modo("novo");
}
async function contexto(ticket, aba) {
  abaDoTicket = aba || abaDoTicket;
  if (!ticket) return;
  modo("existente");
  $("numero").value = ticket;
  await carregarTicket();
  st("Ticket #" + ticket + " aberto na tela: vou acrescentar os comentários e mudar a etapa. Para outro, marque \"Criar ticket novo\".");
}

$("criar").onclick = () => rodar(criar);
$("escrever").onclick = () => rodar(escrever);
$("buscar").onclick = () => rodar(buscarCliente);
$("busca").onkeydown = (e) => { if (e.key === "Enter") rodar(buscarCliente); };
$("organizacao").onchange = () => buscarContatos().catch((e) => st("Não busquei os contatos: " + textoErro(e) + ".", true));
$("carregar").onclick = () => rodar(async () => { await carregarTicket(); st("Ticket encontrado."); });
$("atualizar").onclick = () => rodar(async () => { await carregarListas(true); st("Listas atualizadas."); });
$("copiarBase").onclick = () => rodar(copiarBase);
$("recopiarBase").onclick = () => rodar(recopiarBase);
$("lerLig").onclick = () => rodar(lerLigacoes);
$("ligacao").onchange = usarLigacao;
$("hora").oninput = $("duracao").oninput = mostrarHorario;
$("opcoes").onclick = () => chrome.runtime.openOptionsPage();
$("limpar").onclick = () => rodar(async () => { limpar(); await mostrarEtapa(); await lerLigacoes(); st("Pronto para o próximo atendimento."); });
$("abrir").onclick = () => chrome.tabs.create({ url: origem + "/home?ticketKey=" + aberto.numero });
$("painel").onclick = async () => {
  const r = await chrome.runtime.sendMessage({ type: "painel", aba: abaDoTicket });
  if (!r || !r.ok) st("Abra o ticket no Acelerato, clique no H nele e tente de novo.", true);
};
document.querySelectorAll("[data-copiar]").forEach((b) => (b.onclick = async () => {
  if (!horario()) return st("Preencha a hora e a duração da ligação.", true);
  await navigator.clipboard.writeText($(b.dataset.copiar).textContent);
  st("Copiado: " + $(b.dataset.copiar).textContent);
}));
document.querySelectorAll("[name=modo]").forEach((r) => (r.onchange = mudarModo));

// Clique no H com esta janela já aberta: só troca de ticket se não houver nada escrito.
chrome.runtime.onMessage.addListener((m) => {
  if (!m || m.type !== "contexto") return;
  const vazio = !["relato", "titulo", "privado", "publico"].some((id) => $(id).value.trim());
  if (vazio) rodar(() => contexto(m.ticket, m.aba)); else abaDoTicket = m.aba || abaDoTicket;
});

limpar();
rodar(async () => {
  await mostrarEtapa();
  await mostrarBase();
  await lerLigacoes();
  origem = (await Acelerato.acesso()).origem;
  // As listas só fazem falta para ticket novo: se falharem, ainda dá para comentar em um existente.
  const erroListas = await carregarListas().then(() => "", textoErro);
  st(erroListas ? "Não carreguei as listas do Acelerato: " + erroListas + "." : "Escolha a ligação, busque o cliente e escreva o que aconteceu.", !!erroListas);
  await contexto(Number(new URLSearchParams(location.search).get("ticket")) || 0);
});
