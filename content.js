// Helpdesk Autofill - ao clicar no ícone: lê o ticket, abre o comentário PRIVADO com o resumo e,
// quando você envia o privado, abre o PÚBLICO já preenchido.
// Os textos são escritos por IA (chave em Opções); sem chave, usa um modelo fixo. Nada é enviado sozinho: o clique em Enviar continua sendo seu.
(() => {
  if (window.top !== window) return;
  if (window.__hdAutofill) { window.__hdAutofill.clicar(); return; }

  const DEFAULTS = self.HD_DEFAULTS;
  const LABELS = ["Organização", "Categoria", "Tipo de Ticket", "Tipo de Prioridade", "Origem", "Nome de contato", "Descrição"];

  const visivel = (el) => el && el.offsetWidth * el.offsetHeight > 0;

  // =================== leitura do ticket ===================
  // Só lê o que está visível: o Acelerato pode manter outros tickets abertos em abas escondidas.
  function byLabel(label) {
    const els = [...document.querySelectorAll("label,span,div,dt,th,b,strong,p,td")].filter(
      (e) => e.children.length === 0 && e.textContent.trim() === label && visivel(e)
    );
    for (const e of els) {
      const n = e.nextElementSibling;
      if (n && n.innerText && n.innerText.trim()) return n.innerText.trim();
      const p = e.parentElement;
      if (p) {
        let t = p.innerText.replace(label, "").trim();
        t = t.split(/\n(?:Anexos|Assistente IA)\b/)[0].trim();
        if (t && !LABELS.includes(t.split("\n")[0].trim())) return t;
      }
    }
    return "";
  }

  // Texto do ticket inteiro (dados, descrição e comentários), sem menus nem as outras abas.
  function lerPagina() {
    const titulo = (re) => [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span,a,strong,b,label,p")]
      .find((e) => e.children.length === 0 && re.test(e.textContent.trim()) && visivel(e));
    const a = titulo(/^Dados do Ticket$/i);
    const b = titulo(/^Coment[aá]rios do Ticket$/i);
    let raiz = a;
    while (raiz && b && !raiz.contains(b)) raiz = raiz.parentElement;
    const txt = ((a && b && raiz) || document.body).innerText || "";
    return semSenha(txt.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim()).slice(0, 9000);
  }
  // Não manda para a IA valores do tipo "senha: xyz".
  const semSenha = (s) => (s || "").replace(/\b(senha|password|pwd)(\s*[:=]\s*)\S+/gi, "$1$2[oculta]");

  function lerTicket() {
    const body = document.body.innerText || "";
    const m = body.match(/#(\d+)\s*-\s*([^\n]+)/) ;
    const descricao = byLabel("Descrição")
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !/^Embedded-image/i.test(s) && !/^Anexos$/i.test(s))
      .join("\n");
    return {
      numero: m ? m[1] : (location.search.match(/ticketKey=(\d+)/) || [])[1] || "",
      titulo: m && m[2] ? m[2].trim() : "",
      organizacao: byLabel("Organização"),
      contato: byLabel("Nome de contato"),
      descricao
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
        ticket: { ...t, descricao: semSenha(t.descricao), tratativa: semSenha(t.tratativa), pagina: lerPagina() }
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
  function docsAcessiveis() {
    const docs = [document];
    document.querySelectorAll("iframe").forEach((f) => {
      try { if (f.contentDocument) docs.push(f.contentDocument); } catch (_) {}
    });
    return docs;
  }
  function editoresVisiveis(seletor) {
    return docsAcessiveis().flatMap((d) => [...d.querySelectorAll(seletor)])
      .filter((el) => visivel(el) && !el.closest("#hd-autofill-host"));
  }

  function botaoPorTexto(re) {
    return [...document.querySelectorAll("button,a,input[type=button],[role=button]")]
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

  // =================== etapas do ticket ===================
  function etapas() {
    const leaf = [...document.querySelectorAll("a,li,div,span,button")].find(
      (e) => e.children.length === 0 && /Aguardando Atendimento/i.test(e.textContent)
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
  host.id = "hd-autofill-host";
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
        <div class="lbl">Tratativa para o público (opcional)</div>
        <select id="frases"><option value="">Frases rápidas...</option></select>
        <div class="row"><button id="bPriv">Gerar de novo</button><button id="bPub">Abrir público agora</button></div>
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
  let ocupado = false;
  let pubEditado = false;
  let monitor = null;

  const idTicket = (t) => [t.organizacao, t.contato, t.descricao].join("|");
  const mesmoTicket = () => !!ticket && idTicket(lerTicket()) === idTicket(ticket);

  // Clique no H com o painel já criado: gera de novo, a não ser que já esteja gerando
  // ou que o privado preenchido ainda esteja aberto esperando o envio. Para esconder, use o ×.
  window.__hdAutofill = {
    clicar: () => {
      host.hidden = false;
      const esperandoEnvio = fase === "privado" && mesmoTicket() && editor.el && editor.el.isConnected && visivel(editor.el);
      if (!ocupado && !esperandoEnvio) iniciar();
    }
  };
  $("min").onclick = () => {
    const off = $("bd").classList.toggle("off");
    $("min").textContent = off ? "+" : "–";
  };
  $("close").onclick = () => { host.hidden = true; };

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

  async function iniciar() {
    if (ocupado) return;
    ocupado = true;
    clearInterval(monitor);
    try {
      const cfg = await config();
      const lido = lerTicket();
      // Ticket novo: não carrega a tratativa do anterior.
      if (ticket && idTicket(ticket) !== idTicket(lido)) $("trat").value = "";
      ticket = lido;
      ticket.tratativa = $("trat").value.trim();
      fase = aviso = $("priv").value = $("pub").value = "";
      pubEditado = false;
      $("tk").textContent = `#${ticket.numero || "?"} · ${ticket.organizacao || "organização?"} · ${ticket.contato || "contato?"}`;
      if (!ticket.descricao) { st("Não encontrei a Descrição do ticket. Use o Diagnóstico."); return; }
      if (editoresVisiveis(cfg.selPrivado || ".note-editable")[0] && !(editor.tipo === "privado" && visivel(editor.el))) {
        st("Já existe um comentário aberto. Envie ou cancele ele e clique no H de novo.");
        return;
      }
      st("Lendo o ticket e escrevendo os comentários (pode levar até 25 segundos)...");
      const r = await gerar(ticket, cfg);
      $("priv").value = r.privado;
      $("pub").value = r.publico;
      aviso = r.aviso;
      if (!mesmoTicket()) { st("Você mudou de ticket enquanto eu escrevia. Clique no H de novo."); return; }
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
      if (!(await esperar(mesmoTicket, 5000))) { fase = ""; return st("Você saiu do ticket. Volte nele e clique em \"Abrir público agora\"."); }
      await abrirPublico();
    }, 500);
  }

  async function abrirPublico() {
    if (ocupado) return;
    if (!ticket || !$("pub").value) return st("Gere os textos primeiro.");
    if (!mesmoTicket()) return st("Este não é o ticket dos textos gerados. Clique no H para gerar os deste.");
    ocupado = true;
    try {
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
      st(fase === "privado" ? "Tratativa escolhida. Envie o privado: o público já vai com ela." : "Tratativa escolhida. Clique em \"Abrir público agora\" para usar.");
    });
  };

  root.querySelectorAll("[data-copy]").forEach((b) => {
    b.onclick = async () => {
      try { await navigator.clipboard.writeText($(b.dataset.copy).value); st("Copiado."); }
      catch (_) { st("Não consegui copiar."); }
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
    const eds = [...document.querySelectorAll(".note-editable,[contenteditable='true'],textarea")]
      .filter((el) => !el.closest("#hd-autofill-host"))
      .map((el) => ({ tag: el.tagName, classe: String(el.className).slice(0, 80), visivel: visivel(el) }));
    const botoes = [...document.querySelectorAll("button,a")].map((b) => umaLinha(b.innerText)).filter((t) => /coment/i.test(t));
    const out = JSON.stringify({ ticket: lerTicket(), editores: eds, botoes, etapas: etapas().map((e) => e.nome) }, null, 1);
    try { await navigator.clipboard.writeText(out); st("Diagnóstico copiado para a área de transferência."); }
    catch (_) { console.log(out); st("Não consegui copiar; veja o console (F12)."); }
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
