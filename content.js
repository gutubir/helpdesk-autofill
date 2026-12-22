// Helpdesk Autofill - ao clicar no ícone: lê o ticket, abre o comentário PRIVADO com o resumo e,
// quando você envia o privado, abre o PÚBLICO já preenchido.
// Os textos são escritos por IA (chave em Opções); sem chave, usa um modelo fixo. Nada é enviado sozinho: o clique em Enviar continua sendo seu.
(() => {
  if (window.__hdAutofill) { window.__hdAutofill.clicar(); return; }

  const DEFAULTS = self.HD_DEFAULTS;
  const LABELS = ["Organização", "Categoria", "Tipo de Ticket", "Tipo de Prioridade", "Origem", "Nome de contato", "Descrição"];

  // =================== onde o ticket está ===================
  // O Acelerato pode mostrar o ticket dentro de iframes ou componentes (shadow DOM), um por aba.
  // raizes() devolve todos os documentos acessíveis que estão visíveis agora.
  const ID_PAINEL = "hd-autofill-host";
  function sombra(el) {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes("-")) return null;
    try { return chrome.dom.openOrClosedShadowRoot(el); } catch (_) { return null; }
  }
  function frameVisivel(f) {
    const r = f.getBoundingClientRect();
    const w = f.ownerDocument.defaultView;
    return r.width > 1 && r.height > 1 && r.right > 0 && r.left < w.innerWidth && w.getComputedStyle(f).visibility !== "hidden";
  }
  function raizes(raiz = document, out = []) {
    out.push(raiz);
    raiz.querySelectorAll("*").forEach((el) => {
      if (el.id === ID_PAINEL) return;
      if (el.localName === "iframe" || el.localName === "frame") {
        try { if (el.contentDocument && el.contentDocument.body && frameVisivel(el)) raizes(el.contentDocument, out); } catch (_) {}
        return;
      }
      const s = sombra(el);
      if (s) raizes(s, out);
    });
    return out;
  }
  const todos = (seletor) => raizes().flatMap((r) => [...r.querySelectorAll(seletor)]).filter((el) => el.id !== ID_PAINEL);
  const visivel = (el) => !!el && el.offsetWidth * el.offsetHeight > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== "hidden";

  // =================== leitura do ticket ===================
  const normal = (s) => (s || "").normalize("NFC").replace(/\s+/g, " ").trim().replace(/\s*[:*]+$/, "").toLowerCase();
  const PARADAS = new Set([...LABELS, "Anexos", "Assistente IA", "Comentários do Ticket"].map(normal));

  // Textos visíveis da página iguais a `rotulo`, em qualquer tipo de elemento.
  function acharTextos(rotulo, raiz) {
    const alvo = normal(rotulo);
    const doc = raiz.ownerDocument || raiz;
    const w = doc.createTreeWalker(raiz.body || raiz, 4 /* textos */);
    const out = [];
    while (w.nextNode()) {
      if (normal(w.currentNode.data) !== alvo) continue;
      const r = doc.createRange();
      r.selectNodeContents(w.currentNode);
      if (r.getClientRects().length) out.push(w.currentNode);
    }
    return out;
  }

  function cabecalho() {
    for (const raiz of raizes()) {
      const no = acharTextos("Dados do Ticket", raiz)[0];
      if (no) return { raiz, no };
    }
    return null;
  }

  // Valor que vem depois do rótulo, parando no próximo rótulo conhecido.
  function valorDepois(no) {
    for (let n = no, i = 0; n && n.parentNode && i < 7; n = n.parentNode, i++) {
      const linhas = [];
      let parou = false;
      for (let s = n.nextSibling; s && !parou; s = s.nextSibling) {
        const t = s.nodeType === 3 ? s.data : s.nodeType === 1 ? s.innerText || "" : "";
        for (const l of t.split("\n")) {
          if (PARADAS.has(normal(l))) { parou = true; break; }
          linhas.push(l.trim());
        }
      }
      const v = linhas.join("\n").trim();
      if (/[\p{L}\p{N}]/u.test(v)) return v;
      if (parou) return "";
    }
    return "";
  }

  // Não manda para a IA valores do tipo "senha: xyz".
  const semSenha = (s) => (s || "").replace(/\b(senha|password|pwd)(\s*[:=]\s*)\S+/gi, "$1$2[oculta]");

  // Texto do ticket inteiro (dados, descrição e comentários), sem menus nem as outras abas.
  function lerPagina() {
    const c = cabecalho();
    if (!c) return "";
    const b = acharTextos("Comentários do Ticket", c.raiz)[0];
    let el = c.no.parentElement;
    while (b && el && el.parentElement && !el.contains(b)) el = el.parentElement;
    const txt = (el && el.innerText) || "";
    return semSenha(txt.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim()).slice(0, 9000);
  }

  function lerTicket() {
    const vazio = { numero: "", titulo: "", organizacao: "", contato: "", descricao: "", pagina: "", achouTicket: false };
    const c = cabecalho();
    if (!c) return vazio;
    const campo = (rotulo) => {
      const no = acharTextos(rotulo, c.raiz).find((n) => c.no.compareDocumentPosition(n) & 4 /* depois do título */);
      return no ? valorDepois(no) : "";
    };
    const linha1 = (s) => s.split("\n").map((l) => l.trim()).filter(Boolean)[0] || "";
    // "#117494 - Título": o mais próximo acima de "Dados do Ticket".
    const RE_TITULO = /#(\d+)\s*[-–]\s*([^\n]+)/g;
    let m = null;
    for (let el = c.no.parentElement; el && !m; el = el.parentElement) {
      const antes = (el.innerText || "").split(/Dados do Ticket/i)[0];
      m = [...antes.matchAll(RE_TITULO)].pop() || null;
    }
    if (!m && c.raiz.host) {
      const txt = [...c.raiz.children].map((e) => e.innerText || "").join("\n").split(/Dados do Ticket/i)[0];
      m = [...txt.matchAll(RE_TITULO)].pop() || null;
    }
    return {
      numero: m ? m[1] : "",
      titulo: m ? m[2].trim() : "",
      organizacao: linha1(campo("Organização")),
      contato: linha1(campo("Nome de contato")),
      descricao: campo("Descrição").split("\n").map((s) => s.trim())
        .filter((s) => s && !/^Embedded-image/i.test(s)).join("\n"),
      pagina: lerPagina(),
      achouTicket: true
    };
  }

  // =================== texto ===================
  function saudacao() {
    const h = new Date().getHours();
    return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  }
  const umaLinha = (s) => (s || "").replace(/\s+/g, " ").trim();
  const comPonto = (s) => (s = umaLinha(s)) && (/[.!?:]$/.test(s) ? s : s + ".");
  const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // Palavras que costumam vir sem acento no relato do cliente.
  const ACENTOS = {
    nao: "não", maquina: "máquina", maquinas: "máquinas", conexao: "conexão", conexoes: "conexões",
    varios: "vários", varias: "várias", voce: "você", voces: "vocês", tambem: "também", ja: "já",
    entao: "então", configuracao: "configuração", configuracoes: "configurações", emissao: "emissão",
    informacao: "informação", informacoes: "informações", opcao: "opção", opcoes: "opções", versao: "versão",
    solucao: "solução", numero: "número", usuario: "usuário", usuarios: "usuários", relatorio: "relatório",
    relatorios: "relatórios", codigo: "código", possivel: "possível", impossivel: "impossível", ate: "até",
    servico: "serviço", servicos: "serviços", calculo: "cálculo", tributacao: "tributação", situacao: "situação",
    operacao: "operação", aplicacao: "aplicação", atualizacao: "atualização", instalacao: "instalação",
    permissao: "permissão", sessao: "sessão", referencia: "referência", rejeicao: "rejeição",
    autorizacao: "autorização", duvida: "dúvida", duvidas: "dúvidas", pagina: "página",
    unico: "único", ultima: "última", ultimo: "último", proximo: "próximo",
    so: "só", sao: "são", estao: "estão", ninguem: "ninguém", alguem: "alguém", porem: "porém",
    endereco: "endereço", preco: "preço", precos: "preços", cartao: "cartão", padrao: "padrão", producao: "produção",
    impressao: "impressão", exportacao: "exportação", importacao: "importação", integracao: "integração",
    transmissao: "transmissão", correcao: "correção", contingencia: "contingência"
  };
  function corrigirAcentos(s) {
    return s.replace(/\b[a-zA-Z]+\b/g, (w) => {
      const r = ACENTOS[w.toLowerCase()];
      if (!r || r === w.toLowerCase()) return w;
      if (w === w.toUpperCase() && w.length > 1) return r.toUpperCase();
      return /^[A-Z]/.test(w) ? maiuscula(r) : r;
    });
  }

  // Relato do cliente organizado em frases, com acento e pontuação.
  function relato(desc) {
    const frases = (desc || "")
      .split(/\n+/)
      .map((l) => umaLinha(l))
      .filter(Boolean)
      .map((l) => comPonto(maiuscula(corrigirAcentos(l))));
    return frases.join(" ").replace(/^(?:o\s+)?cliente\s+(?:relata|informa|diz|reporta)\s+(?:que\s+)?/i, (m) => "").replace(/^./, (c) => c.toUpperCase());
  }

  function comoFrase(s) {
    s = umaLinha(s).replace(/[.\s]+$/, "");
    if (!s) return "";
    return /^[A-ZÀ-Ý]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
  }

  function aplicarModelo(modelo, t) {
    const valores = {
      saudacao: saudacao(),
      numero: t.numero || "",
      titulo: umaLinha(t.titulo),
      organizacao: umaLinha(t.organizacao),
      contato: umaLinha(t.contato),
      descricao: relato(t.descricao),
      tratativa: comPonto(t.tratativa),
      tratativa_frase: comoFrase(t.tratativa) || "verificamos a situação relatada e realizamos as orientações necessárias"
    };
    return modelo
      .replace(/\{(\w+)\}/g, (all, k) => (k in valores ? valores[k] : all))
      .replace(/\s*\(\s*\)/g, "")
      .split("\n")
      .map((l) => l.replace(/ {2,}/g, " ").replace(/\s+([,.])/g, "$1").trimEnd())
      .filter((l) => !/^[^:\n]{1,40}:$/.test(l.trim()))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  async function gerar(t, cfg) {
    let ia;
    try {
      ia = await chrome.runtime.sendMessage({
        type: "ia",
        ticket: { ...t, descricao: semSenha(t.descricao), tratativa: semSenha(t.tratativa) }
      });
    } catch (_) {}
    ia = ia || { ok: false, erro: "a extensão foi atualizada. Recarregue a página do ticket" };
    if (ia.ok) {
      const frase = ia.publico.replace(/^conforme (?:o )?atendimento,?\s*/i, "");
      return { privado: ia.privado, publico: aplicarModelo(cfg.modeloPublico, { ...t, tratativa: frase }), aviso: "" };
    }
    return {
      privado: aplicarModelo(cfg.modeloPrivado, t),
      publico: aplicarModelo(cfg.modeloPublico, t),
      aviso: ia.semChave
        ? "⚠ IA não configurada: usei o texto padrão. Clique em Opções e cole sua chave. "
        : "⚠ Usei o texto padrão porque " + ia.erro + ". "
    };
  }

  // =================== editor de comentário ===================
  const editoresVisiveis = (seletor) => todos(seletor).filter(visivel);

  function botaoPorTexto(re) {
    return todos("button,a,input[type=button],input[type=submit],[role=button],[role=tab]")
      .find((b) => visivel(b) && re.test((b.innerText || b.value || "").trim().replace(/\s+/g, " ")));
  }

  async function esperar(fn, ms) {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const r = fn();
      if (r) return r;
      await new Promise((ok) => setTimeout(ok, 150));
    }
    return null;
  }

  function preencher(el, texto) {
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, texto);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      el.innerHTML = texto.split("\n").map((l) => "<p>" + (l ? esc(l) : "<br>") + "</p>").join("");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: texto }));
    }
  }

  // =================== apontamento ===================
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // Clica em um link/botão pelo texto; se não for um link, clica no próprio texto.
  function clicarTexto(re, rotulo) {
    const b = botaoPorTexto(re) || raizes().flatMap((r) => acharTextos(rotulo, r)).map((n) => n.parentElement)[0];
    if (b) b.click();
    return !!b;
  }

  // Janela "Adicionar apontamento #123": localizada pelo rótulo "O que eu fiz?".
  function janelaApontamento() {
    for (const r of raizes()) {
      for (const no of acharTextos("O que eu fiz?", r)) {
        for (let el = no.parentElement; el; el = el.parentElement) {
          const m = (el.innerText || "").match(/Adicionar apontamento\s*#(\d+)/i);
          if (m && el.querySelector("select")) return { el, numero: m[1] };
        }
      }
    }
    return null;
  }

  function campoApos(janela, rotulo) {
    const no = acharTextos(rotulo, janela)[0];
    return no && [...janela.querySelectorAll("input:not([type=hidden]),textarea,select")]
      .find((c) => visivel(c) && no.compareDocumentPosition(c) & 4);
  }

  // Editor da aba "Comentário no ticket" (o campo "O que eu fiz?" fica de fora).
  function editorDoApontamento(janela) {
    const oque = campoApos(janela, "O que eu fiz?");
    const achar = (sel) => raizes(janela).flatMap((r) => [...r.querySelectorAll(sel)]).find((e) => e !== oque && visivel(e));
    return achar(".note-editable") || achar("[contenteditable='true']") || achar("textarea");
  }

  function escrever(campo, valor) {
    campo.focus();
    const proto = { TEXTAREA: HTMLTextAreaElement, SELECT: HTMLSelectElement }[campo.tagName] || HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(campo, valor);
    ["input", "change"].forEach((t) => campo.dispatchEvent(new Event(t, { bubbles: true })));
    campo.blur();
  }

  // Início da ligação + duração, arredondando o minuto para cima: 11:40 + 07:03 = 11:48.
  function fimDaLigacao(c) {
    const [h, m] = c.inicio.split(":").map(Number);
    const fim = Math.min(h * 60 + m + Math.max(1, Math.ceil(c.segundos / 60)), 23 * 60 + 59);
    return String(Math.floor(fim / 60)).padStart(2, "0") + ":" + String(fim % 60).padStart(2, "0");
  }

  // Liga a ligação ao ticket pelo nome do contato/organização; sem nome parecido, usa a mais recente.
  function escolherChamada(lista, t) {
    const COMUNS = new Set(["comercio", "industria", "matriz", "filial", "centro", "ltda", "eireli", "loja", "casa", "auto", "materiais", "construcao", "distribuidora", "fabricacao"]);
    const palavras = (s) => new Set((s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !COMUNS.has(p)));
    const contato = palavras(t.contato), org = palavras(t.organizacao);
    let melhor = 0, nota = 0;
    lista.forEach((c, i) => {
      let n = 0;
      palavras(c.nome).forEach((p) => (n += org.has(p) ? 2 : contato.has(p) ? 1 : 0));
      if (n > nota) { nota = n; melhor = i; }
    });
    return { i: melhor, combinou: nota > 0 };
  }

  // =================== etapas do ticket ===================
  function etapas() {
    const leaf = todos("a,li,div,span,button").find(
      (e) => e.children.length === 0 && visivel(e) && /Aguardando Atendimento/i.test(e.textContent)
    );
    if (!leaf) return [];
    let p = leaf;
    for (let i = 0; i < 3 && p.parentElement; i++) {
      const irmaos = [...p.parentElement.children];
      if (irmaos.length >= 4) return irmaos.map((e) => ({ el: e, nome: e.innerText.trim().replace(/\s+/g, " ") })).filter((x) => x.nome);
      p = p.parentElement;
    }
    return [];
  }

  // =================== painel ===================
  const host = document.createElement("div");
  host.id = ID_PAINEL;
  host.style.cssText = "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .box{font:13px system-ui,sans-serif;width:340px;background:#fff;border:1px solid #c9ced6;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.18);color:#222}
      .hd{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#f26522;color:#fff;border-radius:8px 8px 0 0;font-weight:600}
      .hd button{background:none;border:0;color:#fff;font-size:15px;cursor:pointer;padding:0 4px}
      .bd{padding:10px;display:flex;flex-direction:column;gap:6px;max-height:75vh;overflow:auto}
      .bd.off{display:none}
      textarea,select{width:100%;box-sizing:border-box;font:12px system-ui;padding:5px}
      textarea{resize:vertical}
      button{padding:6px 8px;cursor:pointer}
      .row{display:flex;gap:6px;align-items:center}.row button{flex:1}
      .lbl{display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:11px}
      .lbl button{padding:1px 6px;font-size:11px;font-weight:400}
      .st{font-size:12px;color:#222;background:#fff4ec;border-left:3px solid #f26522;padding:5px 7px;min-height:14px}
      .tk{font-size:11px;color:#555}
      details summary{cursor:pointer;font-size:11px;color:#555}
      details[open]{display:flex;flex-direction:column;gap:6px}
    </style>
    <div class="box">
      <div class="hd"><span>Helpdesk Autofill</span><span><button id="min" title="Minimizar">–</button><button id="close" title="Fechar">×</button></span></div>
      <div class="bd" id="bd">
        <div class="st" id="st">Lendo o ticket...</div>
        <div class="tk" id="tk"></div>
        <div id="blocoLig" hidden>
          <div class="lbl">Ligação do apontamento (GoTo)</div>
          <select id="lig"></select>
        </div>
        <div class="lbl">Tratativa para o público (opcional)</div>
        <select id="frases"><option value="">Frases rápidas...</option></select>
        <div class="row"><button id="bPriv">Gerar de novo</button><button id="bPub">Abrir público</button></div>
        <details>
          <summary>Ver/editar textos e etapas</summary>
          <textarea id="trat" rows="2" placeholder="o que foi feito (opcional)"></textarea>
          <div class="lbl">Comentário privado <button data-copy="priv">Copiar</button></div>
          <textarea id="priv" rows="4"></textarea>
          <div class="lbl">Comentário público <button data-copy="pub">Copiar</button></div>
          <textarea id="pub" rows="5"></textarea>
          <div class="lbl">Etapa do ticket</div>
          <div class="row"><select id="etapa"><option value="">(não mudar)</option></select><button id="avancar" style="flex:0 0 auto">Ir</button></div>
          <div class="row"><button id="diag">Diagnóstico</button></div>
        </details>
        <button id="opt">Opções</button>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const st = (t) => ($("st").textContent = t);
  const config = () => chrome.storage.local.get(DEFAULTS);

  let ticket = null;
  let fase = "";          // "privado" -> aguardando envio do privado; "publico" -> feito
  let editor = { el: null, tipo: "" }; // último editor que a extensão abriu
  let aviso = "";
  let chamadas = [];
  let textoApontado = ""; // o que a extensão escreveu em "Comentário no ticket"
  let ocupado = false;
  let pubEditado = false;
  let monitor = null;

  const idTicket = (t) => [t.organizacao, t.contato, t.descricao].join("|");
  const numeroConfere = (j) => !!ticket && !!ticket.numero && j.numero === ticket.numero;
  const mesmoTicket = () => !!ticket && idTicket(lerTicket()) === idTicket(ticket);

  // Clique no H com o painel já criado: gera de novo, a não ser que já esteja gerando
  // ou que o privado preenchido ainda esteja aberto esperando o envio. Para esconder, use o ×.
  window.__hdAutofill = {
    clicar: () => {
      host.style.display = "block";
      const esperandoEnvio = fase === "privado" && mesmoTicket() && editor.el && editor.el.isConnected && visivel(editor.el);
      const j = fase === "apontamento" && janelaApontamento();
      if (!ocupado && !esperandoEnvio && !(j && numeroConfere(j))) iniciar();
    }
  };
  $("min").onclick = () => {
    const off = $("bd").classList.toggle("off");
    $("min").textContent = off ? "+" : "–";
  };
  // display em vez de hidden: o "all:initial" do painel anula o atributo hidden.
  $("close").onclick = () => { host.style.display = "none"; };

  async function abrirEditor(tipo, cfg) {
    const sel = tipo === "privado" ? cfg.selPrivado : cfg.selPublico;
    const aberto = editoresVisiveis(sel || ".note-editable")[0];
    if (aberto) {
      // Só reaproveita o editor que a própria extensão abriu para este tipo: assim o texto
      // privado nunca vai parar no comentário público, nem apaga algo que você digitou.
      return editor.el === aberto && editor.tipo === tipo ? { el: aberto } : { erro: "Já existe um comentário aberto. Envie ou cancele ele e clique de novo." };
    }
    const botao = botaoPorTexto(tipo === "privado" ? /^Incluir Coment[aá]rio Privado$/i : /^Incluir Coment[aá]rio$/i);
    if (!botao) return { erro: "Não achei o botão de incluir comentário. Use Copiar ou o Diagnóstico." };
    const geral = ".note-editable,[contenteditable='true'],textarea";
    const antes = new Set(editoresVisiveis(geral));
    botao.click();
    const el = await esperar(() => sel
      ? editoresVisiveis(sel)[0]
      : editoresVisiveis(".note-editable")[0] || editoresVisiveis(geral).find((e) => !antes.has(e)), 6000);
    return el ? { el } : { erro: "O editor de comentário não abriu. Use Copiar ou o Diagnóstico." };
  }

  async function colocar(tipo) {
    const cfg = await config();
    st("Abrindo o comentário " + (tipo === "privado" ? "PRIVADO" : "PÚBLICO") + "...");
    const { el, erro } = await abrirEditor(tipo, cfg);
    if (!el) { st(aviso + erro); return false; }
    editor = { el, tipo };
    preencher(el, $(tipo === "privado" ? "priv" : "pub").value);
    el.scrollIntoView({ block: "center" });
    return true;
  }

  // O ticket pode estar em outra aba interna (Apontamentos, Histórico...).
  async function irParaDados() {
    if (cabecalho()) return;
    if (clicarTexto(/^Dados$/i, "Dados")) await esperar(cabecalho, 5000);
  }

  async function buscarLigacoes() {
    let r;
    try { r = await chrome.runtime.sendMessage({ type: "chamadas" }); } catch (_) {}
    chamadas = (r && r.chamadas) || [];
    const sel = $("lig");
    sel.textContent = "";
    chamadas.forEach((c, i) => {
      const o = document.createElement("option");
      o.value = String(i);
      o.textContent = `${c.inicio} às ${fimDaLigacao(c)} · ${c.nome}`;
      sel.appendChild(o);
    });
    $("blocoLig").hidden = !chamadas.length;
    if (!chamadas.length) return { erro: (r && r.erro) || "não consegui ler o GoTo" };
    const e = escolherChamada(chamadas, ticket);
    sel.value = String(e.i);
    return { chamada: chamadas[e.i], combinou: e.combinou };
  }

  // Coloca início e término na janela aberta. Devolve false se os campos não aceitarem.
  async function porHorario(janela, c) {
    if (!campoApos(janela, "Início")) { clicarTexto(/^Intervalo de tempo$/i, "Intervalo de tempo"); await espera(300); }
    const ini = campoApos(janela, "Início"), fim = campoApos(janela, "Término");
    if (!ini || !fim) return false;
    escrever(ini, c.inicio);
    escrever(fim, fimDaLigacao(c));
    await espera(200);
    return ini.value.slice(0, 5) === c.inicio && fim.value.slice(0, 5) === fimDaLigacao(c);
  }

  // Escreve o texto privado na aba "Comentário no ticket". Devolve o que faltou, ou "".
  async function comentarNoApontamento(janela) {
    const COPIAR = "copie o texto em \"Ver/editar textos\" e cole em \"Comentário no ticket\"";
    if (!editorDoApontamento(janela)) clicarTexto(/^Coment[aá]rio no ticket$/i, "Comentário no ticket");
    const el = await esperar(() => editorDoApontamento(janela), 4000);
    if (!el) return "não achei onde escrever o comentário, " + COPIAR;
    const campo = "value" in el;
    const atual = () => umaLinha(campo ? el.value : el.innerText);
    if (atual() && atual() !== textoApontado) return "\"Comentário no ticket\" já tem um texto seu, então não mexi nele";
    let texto = $("priv").value.trim(), corte = "";
    if (campo && el.maxLength > 0 && texto.length > el.maxLength) {
      texto = texto.slice(0, el.maxLength).replace(/\s+\S*$/, "");
      corte = "o texto foi cortado porque o campo aceita só " + el.maxLength + " letras";
    }
    preencher(el, texto);
    await espera(200);
    textoApontado = atual();
    return textoApontado === umaLinha(texto) ? corte : "o comentário não ficou preenchido, " + COPIAR;
  }

  async function apontar(cfg, lig) {
    let j = janelaApontamento();
    if (!j) {
      st("Abrindo o apontamento...");
      const RE_ADD = /^\+?\s*Adicionar apontamento$/i;
      if (!clicarTexto(/^Apontamentos(\s*\d+)?$/i, "Apontamentos")) return st(aviso + "Não achei a aba Apontamentos. Use Copiar ou o Diagnóstico.");
      if (!(await esperar(() => botaoPorTexto(RE_ADD), 6000))) return st(aviso + "Não achei \"Adicionar apontamento\". Use Copiar ou o Diagnóstico.");
      botaoPorTexto(RE_ADD).click();
      j = await esperar(janelaApontamento, 6000);
      if (!j) return st(aviso + "A janela de apontamento não abriu. Use Copiar ou o Diagnóstico.");
      await espera(400); // deixa o Acelerato preencher os valores iniciais
    }
    if (ticket.numero && j.numero !== ticket.numero) return st("A janela aberta é do ticket #" + j.numero + ". Feche ela e clique no H de novo.");

    const faltou = [];
    const tipo = campoApos(j.el, "Tipo de apontamento");
    const op = tipo && tipo.options && [...tipo.options].find((o) => normal(o.textContent) === normal(cfg.tipoApontamento));
    if (op) escrever(tipo, op.value); else faltou.push("escolha o tipo de apontamento");

    if (!lig.chamada) faltou.push("preencha o horário, porque " + lig.erro);
    else if (!(await porHorario(j.el, lig.chamada))) faltou.push("confira o horário, o campo não aceitou o preenchimento");
    else if (!lig.combinou) faltou.push("confira a ligação: nenhuma tem o nome deste cliente, usei a mais recente");

    // Por último, para a janela ficar aberta no comentário, pronto para revisar.
    const erro = await comentarNoApontamento(j.el);
    if (erro) faltou.unshift(erro);

    fase = "apontamento";
    st(aviso + "Apontamento preenchido. " + (faltou.length ? "⚠ Atenção: " + faltou.join("; ") + ". " : "") +
      "Revise, clique em Salvar e escolha o comentário PRIVADO. Depois clique em \"Abrir público\".");
  }

  async function iniciar() {
    if (ocupado) return;
    ocupado = true;
    clearInterval(monitor);
    try {
      const cfg = await config();
      const janela = janelaApontamento();
      let lido;
      if (janela) {
        // Com a janela de apontamento aberta, a aba "Dados" está escondida: reaproveita o que já foi lido.
        if (!numeroConfere(janela)) return st("Feche a janela de apontamento e clique no H de novo.");
        lido = { ...ticket };
      } else {
        await irParaDados();
        lido = lerTicket();
      }
      // Ticket novo: não carrega a tratativa do anterior.
      if (ticket && idTicket(ticket) !== idTicket(lido)) $("trat").value = "";
      ticket = lido;
      ticket.tratativa = $("trat").value.trim();
      fase = aviso = $("priv").value = $("pub").value = "";
      pubEditado = false;
      $("tk").textContent = `#${ticket.numero || "?"} · ${ticket.organizacao || "organização?"} · ${ticket.contato || "contato?"}`;
      if (!ticket.descricao) {
        st((ticket.achouTicket ? "Achei o ticket, mas não a Descrição." : "Não encontrei \"Dados do Ticket\" nesta tela.") +
          " Abra \"Ver/editar textos e etapas\", clique em Diagnóstico e envie o resultado para ajuste.");
        return;
      }
      if (!janela && editoresVisiveis(cfg.selPrivado || ".note-editable")[0] && !(editor.tipo === "privado" && visivel(editor.el))) {
        st("Já existe um comentário aberto. Envie ou cancele ele e clique no H de novo.");
        return;
      }
      st("Lendo o ticket e escrevendo os comentários (pode levar até 25 segundos)...");
      const porApontamento = cfg.privadoVia !== "comentario";
      const [r, lig] = await Promise.all([gerar(ticket, cfg), porApontamento ? buscarLigacoes() : null]);
      $("priv").value = r.privado;
      $("pub").value = r.publico;
      aviso = r.aviso;
      const j = janelaApontamento();
      if (j ? !numeroConfere(j) : !mesmoTicket()) { st("Você mudou de ticket enquanto eu escrevia. Clique no H de novo."); return; }
      if (porApontamento) return await apontar(cfg, lig);
      if (!(await colocar("privado"))) return;
      fase = "privado";
      st(aviso + "Comentário PRIVADO preenchido. Revise e clique em Enviar: o público abre sozinho em seguida.");
      vigiar();
    } catch (e) {
      st("Deu erro: " + (e && e.message || e) + ". Recarregue a página (F5) e clique no H de novo.");
    } finally {
      ocupado = false;
    }
  }

  // Quando o editor do privado fecha (você enviou), abre o público.
  function vigiar() {
    clearInterval(monitor);
    monitor = setInterval(async () => {
      if (fase !== "privado") return clearInterval(monitor);
      if (editor.el && editor.el.isConnected && visivel(editor.el)) return;
      clearInterval(monitor);
      await new Promise((ok) => setTimeout(ok, 800)); // deixa a tela atualizar
      if (fase !== "privado") return;
      // O editor também some ao trocar de aba: nesse caso não abre nada no outro ticket.
      if (!(await esperar(mesmoTicket, 5000))) { fase = ""; return st("Você saiu do ticket. Volte nele e clique em \"Abrir público\"."); }
      await abrirPublico();
    }, 500);
  }

  async function abrirPublico() {
    if (ocupado) return;
    if (!ticket || !$("pub").value) return st("Gere os textos primeiro.");
    if (janelaApontamento()) return st("Salve ou feche o apontamento antes de abrir o público.");
    ocupado = true;
    try {
      await irParaDados();
      if (!mesmoTicket()) return st("Este não é o ticket dos textos gerados. Clique no H para gerar os deste.");
      const trat = $("trat").value.trim();
      if (!pubEditado && trat) $("pub").value = aplicarModelo((await config()).modeloPublico, { ...ticket, tratativa: trat });
      if (!(await colocar("publico"))) return;
      fase = "publico";
      clearInterval(monitor);
      st(aviso + "Comentário PÚBLICO preenchido. Revise e clique em Enviar (ou \"Enviar e mudar de etapa\").");
    } finally {
      ocupado = false;
    }
  }

  // ---------- ações do painel ----------
  $("lig").onchange = async () => {
    const c = chamadas[Number($("lig").value)];
    const j = janelaApontamento();
    if (!c || !j || !numeroConfere(j)) return st("Abra o apontamento deste ticket para trocar o horário.");
    const ok = await porHorario(j.el, c);
    if (ok) clicarTexto(/^Coment[aá]rio no ticket$/i, "Comentário no ticket"); // volta para o comentário
    st(ok ? "Horário trocado: " + c.inicio + " às " + fimDaLigacao(c) + "." : "O campo não aceitou o horário. Preencha à mão.");
  };
  $("bPriv").onclick = () => iniciar();
  $("bPub").onclick = () => abrirPublico();
  $("pub").oninput = () => (pubEditado = true);
  $("trat").oninput = () => (pubEditado = false);

  $("frases").onchange = () => {
    const v = $("frases").value;
    if (!v) return;
    $("trat").value = v;
    $("frases").value = "";
    pubEditado = false;
    config().then((cfg) => {
      if (!ticket) return;
      ticket.tratativa = v;
      $("pub").value = aplicarModelo(cfg.modeloPublico, ticket);
      st(fase === "privado" ? "Tratativa escolhida. Envie o privado: o público já vai com ela." : "Tratativa escolhida. Clique em \"Abrir público\" para usar.");
    });
  };

  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (_) {}
    const ta = document.createElement("textarea");
    ta.value = texto;
    root.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }

  root.querySelectorAll("[data-copy]").forEach((b) => {
    b.onclick = async () => {
      st((await copiar($(b.dataset.copy).value)) ? "Copiado." : "Não consegui copiar.");
    };
  });

  $("avancar").onclick = () => {
    const i = $("etapa").value;
    if (i === "") return st("Escolha uma etapa.");
    const e = etapas()[Number(i)];
    if (!e) return st("Etapa não encontrada na tela.");
    if (confirm("Mover o ticket para: " + e.nome + "?")) { e.el.click(); st("Clicado em: " + e.nome); }
  };

  $("diag").onclick = async () => {
    // Só a estrutura da tela: não copia textos do ticket.
    const t = lerTicket();
    const caminho = (no) => {
      const p = [];
      for (let e = no.parentElement; e && p.length < 6; e = e.parentElement) p.push(e.localName + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""));
      return p.join(" < ");
    };
    const rs = raizes();
    const lig = await chrome.runtime.sendMessage({ type: "chamadas" }).catch(() => null);
    const j = janelaApontamento();
    const campo = (r) => { const c = campoApos(j.el, r); return c ? c.localName + ":" + c.type + ":" + String(c.className).slice(0, 60) + ":" + c.maxLength : null; };
    const out = JSON.stringify({
      versao: chrome.runtime.getManifest().version,
      leu: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "string" ? v.length : v])),
      raizes: rs.map((r) => (r === document ? "pagina" : r.host ? "shadow:" + r.host.localName : "iframe")),
      iframes: todos("iframe,frame").map((f) => {
        let acesso = false;
        try { acesso = !!f.contentDocument; } catch (_) {}
        return { classe: String(f.className).slice(0, 60), acesso, visivel: frameVisivel(f) };
      }),
      rotulos: ["Dados do Ticket", "Descrição", "Organização", "Comentários do Ticket"].map((l) => ({ l, onde: rs.flatMap((r) => acharTextos(l, r)).map(caminho) })),
      editores: todos(".note-editable,[contenteditable='true'],textarea").map((el) => ({ tag: el.tagName, classe: String(el.className).slice(0, 80), visivel: visivel(el) })),
      botoes: todos("button,a,[role=button]").filter(visivel).map((b) => umaLinha(b.innerText)).filter((x) => /^incluir coment/i.test(x)),
      etapas: etapas().length,
      goto: lig ? { ligacoes: (lig.chamadas || []).length, erro: lig.erro } : null,
      apontamento: j && { inicio: campo("Início"), termino: campo("Término"), tipo: campo("Tipo de apontamento"), editor: !!editorDoApontamento(j.el) }
    }, null, 1);
    if (await copiar(out)) st("Diagnóstico copiado. Agora é só colar (Ctrl+V).");
    else { console.log(out); st("Não consegui copiar; veja o console (F12)."); }
  };

  $("opt").onclick = () => chrome.runtime.sendMessage({ type: "opcoes" });

  // ---------- início: tudo automático ----------
  config().then((cfg) => {
    const fr = $("frases");
    cfg.tratativas.split("\n").map((s) => s.trim()).filter(Boolean).forEach((s) => {
      const o = document.createElement("option");
      o.value = o.textContent = s;
      fr.appendChild(o);
    });
    etapas().forEach((e, i) => {
      const o = document.createElement("option");
      o.value = String(i);
      o.textContent = e.nome;
      $("etapa").appendChild(o);
    });
  });
  iniciar();
})();
