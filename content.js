// Helpdesk Autofill - ao clicar no ícone: lê o ticket, abre o comentário PRIVADO com o resumo e,
// quando você envia o privado, abre o PÚBLICO já preenchido.
// Grátis: sem API paga. Nada é enviado sozinho: o clique em Enviar continua sendo seu.
(() => {
  if (window.top !== window) return;
  if (window.__hdAutofill) { window.__hdAutofill.toggle(); return; }

  const DEFAULTS = self.HD_DEFAULTS;
  const LABELS = ["Organização", "Categoria", "Tipo de Ticket", "Tipo de Prioridade", "Origem", "Nome de contato", "Descrição"];

  // =================== leitura do ticket ===================
  function byLabel(label) {
    const els = [...document.querySelectorAll("label,span,div,dt,th,b,strong,p,td")].filter(
      (e) => e.children.length === 0 && e.textContent.trim() === label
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

  function lerTicket() {
    const body = document.body.innerText || "";
    const m = body.match(/#(\d+)\s*-\s*([^\n]+)/) || body.match(/Ticket\s*#(\d+)()/);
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

  // IA local do Chrome (Gemini Nano), grátis. Só é usada se já estiver disponível no navegador.
  async function gerarComIA(t) {
    try {
      if (typeof LanguageModel === "undefined") return null;
      if ((await LanguageModel.availability()) !== "available") return null;
      const s = await LanguageModel.create({
        initialPrompts: [{
          role: "system",
          content:
            "Você escreve comentários de ticket de helpdesk de ERP, em português do Brasil. " +
            "Use só as informações dadas; não invente causa, teste ou solução. Responda exatamente neste formato:\n" +
            "PRIVADO: <resumo do relato do cliente em 1 a 3 frases, em terceira pessoa, corrigindo acentos>\n" +
            "PUBLICO: <uma frase curta, em minúscula, que completa 'Conforme atendimento, ...'>"
        }]
      });
      const r = await Promise.race([
        s.prompt(
          `Contato: ${t.contato || "-"}\nOrganização: ${t.organizacao || "-"}\nDescrição do ticket:\n${t.descricao || "-"}\n` +
          `Tratativa do analista: ${t.tratativa || "(não informada: diga que a situação foi verificada e o cliente orientado)"}`
        ),
        new Promise((_, no) => setTimeout(() => no(new Error("tempo")), 30000))
      ]);
      s.destroy && s.destroy();
      const priv = (r.match(/PRIVADO:\s*([\s\S]*?)(?:\n\s*PUBLICO:|$)/i) || [])[1];
      const pub = (r.match(/PUBLICO:\s*([\s\S]*)$/i) || [])[1];
      if (!priv || !pub) return null;
      return { relato: umaLinha(priv), frase: comoFrase(pub.split("\n")[0]) };
    } catch (_) {
      return null;
    }
  }

  async function gerar(t, cfg) {
    const ia = cfg.usarIA ? await gerarComIA(t) : null;
    const base = ia ? { ...t, descricao: ia.relato, tratativa: t.tratativa || ia.frase } : t;
    return {
      privado: aplicarModelo(cfg.modeloPrivado, base),
      publico: aplicarModelo(cfg.modeloPublico, base),
      origem: ia ? "IA local do Chrome" : "modelo"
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
  const visivel = (el) => el && el.offsetWidth * el.offsetHeight > 0;

  function editorAberto(seletor) {
    for (const d of docsAcessiveis()) {
      const lista = seletor ? d.querySelectorAll(seletor) : d.querySelectorAll(".note-editable, [contenteditable='true'], textarea");
      const ed = [...lista].find((el) => visivel(el) && !el.closest("#hd-autofill-host") && el.id !== "hd-autofill-host");
      if (ed) return ed;
    }
    return null;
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
        <div class="row"><button id="bPriv">Privado de novo</button><button id="bPub">Abrir público agora</button></div>
        <details>
          <summary>Ver/editar textos, etapas e opções</summary>
          <textarea id="trat" rows="2" placeholder="o que foi feito (opcional)"></textarea>
          <div class="lbl">Comentário privado <button data-copy="priv">Copiar</button></div>
          <textarea id="priv" rows="4"></textarea>
          <div class="lbl">Comentário público <button data-copy="pub">Copiar</button></div>
          <textarea id="pub" rows="5"></textarea>
          <div class="lbl">Etapa do ticket</div>
          <div class="row"><select id="etapa"><option value="">(não mudar)</option></select><button id="avancar" style="flex:0 0 auto">Ir</button></div>
          <div class="row"><button id="diag">Diagnóstico</button><button id="opt">Opções</button></div>
        </details>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const st = (t) => ($("st").textContent = t);
  const config = () => chrome.storage.local.get(DEFAULTS);

  let ticket = null;
  let fase = "";          // "privado" -> aguardando envio do privado; "publico" -> feito
  let editorPrivado = null;
  let pubEditado = false;
  let monitor = null;

  window.__hdAutofill = { toggle: () => (host.hidden = !host.hidden) };
  $("min").onclick = () => {
    const off = $("bd").classList.toggle("off");
    $("min").textContent = off ? "+" : "–";
  };
  $("close").onclick = () => { host.hidden = true; };

  async function abrirEditor(tipo, cfg) {
    const sel = tipo === "privado" ? cfg.selPrivado : cfg.selPublico;
    let el = editorAberto(sel);
    if (el) return { el, jaAberto: true };
    const botao = botaoPorTexto(tipo === "privado" ? /^Incluir Coment[aá]rio Privado$/i : /^Incluir Coment[aá]rio$/i);
    if (!botao) return { el: null };
    botao.click();
    el = await esperar(() => editorAberto(sel), 6000);
    return { el, jaAberto: false };
  }

  async function colocar(tipo) {
    const cfg = await config();
    const texto = $(tipo === "privado" ? "priv" : "pub").value;
    const nome = tipo === "privado" ? "PRIVADO" : "PÚBLICO";
    st("Abrindo o comentário " + nome + "...");
    const { el, jaAberto } = await abrirEditor(tipo, cfg);
    if (!el) { st("Não achei o botão/editor do comentário " + nome + ". Use Copiar ou o Diagnóstico."); return null; }
    preencher(el, texto);
    el.scrollIntoView({ block: "center" });
    return { el, jaAberto };
  }

  async function iniciar() {
    const cfg = await config();
    ticket = lerTicket();
    ticket.tratativa = $("trat").value.trim();
    $("tk").textContent = `#${ticket.numero || "?"} · ${ticket.organizacao || "organização?"} · ${ticket.contato || "contato?"}`;
    if (!ticket.descricao) { st("Não encontrei a Descrição do ticket. Use o Diagnóstico."); return; }
    st("Gerando o resumo...");
    const r = await gerar(ticket, cfg);
    $("priv").value = r.privado;
    $("pub").value = r.publico;
    pubEditado = false;
    const res = await colocar("privado");
    if (!res) return;
    editorPrivado = res.el;
    fase = "privado";
    st((res.jaAberto ? "Usei o editor que já estava aberto (confira se é o PRIVADO). " : "") +
       "Resumo no comentário PRIVADO (" + r.origem + "). Revise e clique em Enviar: o público abre sozinho em seguida.");
    vigiar();
  }

  // Quando o editor do privado fecha (você enviou), abre o público.
  function vigiar() {
    clearInterval(monitor);
    monitor = setInterval(async () => {
      if (fase !== "privado") return clearInterval(monitor);
      if (editorPrivado && editorPrivado.isConnected && visivel(editorPrivado)) return;
      clearInterval(monitor);
      fase = "publico";
      await new Promise((ok) => setTimeout(ok, 800)); // deixa a tela atualizar
      await abrirPublico();
    }, 500);
  }

  async function abrirPublico() {
    fase = "publico";
    clearInterval(monitor);
    if (!pubEditado) {
      ticket.tratativa = $("trat").value.trim() || ticket.tratativa;
      if ($("trat").value.trim()) $("pub").value = aplicarModelo((await config()).modeloPublico, ticket);
    }
    const res = await colocar("publico");
    if (res) st("Comentário PÚBLICO preenchido. Revise e clique em Enviar (ou \"Enviar e mudar de etapa\").");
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
    try { await navigator.clipboard.writeText(out); st("Diagnóstico copiado. Cole na conversa com o Claude."); }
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
