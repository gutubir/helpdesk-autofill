// Acesso à API oficial do Acelerato (https://api.acelerato.com).
// O e-mail e o token ficam só no navegador e só são enviados ao endereço do próprio Acelerato.
class ErroApi extends Error {
  // incerto = o pedido pode ter sido gravado mesmo sem resposta: não repetir sem conferir.
  // autor = recusado por causa do usuário informado no comentário: nada foi gravado.
  constructor(mensagem, incerto, autor, status) { super(mensagem); this.status = status || 0; this.incerto = !!incerto; this.autor = !!autor; }
}

const Acelerato = {
  async acesso() {
    const c = await chrome.storage.local.get({ aceleratoUrl: self.HD_DEFAULTS.aceleratoUrl, emailAcelerato: "", tokenAcelerato: "" });
    let base;
    try { base = new URL(c.aceleratoUrl); } catch (_) {}
    if (!base || base.protocol !== "https:" || !base.hostname.endsWith(".acelerato.com")) throw new ErroApi("o endereço do Acelerato em Opções está errado");
    if (!c.emailAcelerato || !c.tokenAcelerato) throw new ErroApi("falta o e-mail ou o token do Acelerato em Opções");
    return { origem: base.origin, email: c.emailAcelerato, token: c.tokenAcelerato };
  },

  async pedir(metodo, caminho, { params, corpo } = {}) {
    const a = await this.acesso();
    const url = new URL("/api/publica/" + caminho, a.origem);
    Object.entries(params || {}).forEach(([k, v]) => [].concat(v).forEach((x) => url.searchParams.append(k, x)));
    const gravando = metodo !== "GET";
    let r;
    try {
      r = await fetch(url, {
        method: metodo,
        credentials: "omit", // usa só o token, nunca o login aberto no navegador
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: {
          accept: "application/json",
          authorization: "Basic " + btoa(String.fromCharCode(...new TextEncoder().encode(a.email + ":" + a.token))),
          ...(corpo ? { "content-type": "application/json" } : {})
        },
        body: corpo ? JSON.stringify(corpo) : undefined
      });
    } catch (_) {
      throw new ErroApi("o Acelerato não respondeu", gravando);
    }
    const j = await r.json().catch(() => null);
    if (r.ok) {
      if (j === null) throw new ErroApi("o Acelerato devolveu uma resposta que não entendi", gravando);
      return j;
    }
    const detalhe = String((j && (Array.isArray(j.errors) ? j.errors.join("; ") : j.detail || j.message || j.title)) || "").slice(0, 300);
    if (r.status === 401) throw new ErroApi("e-mail ou token recusado. Confira em Opções");
    if (r.status === 403) throw new ErroApi("seu usuário não tem permissão para isso" + (detalhe ? ": " + detalhe : ""));
    if (r.status === 429) throw new ErroApi("limite de pedidos por minuto atingido. Espere um minuto e tente de novo");
    const autor = /em nome de outro usu[aá]rio/i.test(detalhe);
    throw new ErroApi("o Acelerato respondeu com erro " + r.status + (detalhe ? ": " + detalhe : ""), gravando && r.status >= 500 && !autor, autor, r.status);
  },

  // Categorias, tipos, prioridades e o seu usuário mudam pouco: ficam guardados por um dia,
  // porque a API limita os pedidos por minuto.
  async cadastros(atualizar) {
    const a = await this.acesso();
    const dono = a.origem + "|" + a.email;
    const { cadastrosApi: g } = await chrome.storage.local.get("cadastrosApi");
    if (!atualizar && g && g.dono === dono && Date.now() - g.quando < 864e5) return g;
    const [cat, tipos, prior, eu] = await Promise.all([
      this.pedir("GET", "categorias", { params: { especieDeTicket: "CHAMADO", resultadosPorPagina: 200 } }),
      this.pedir("GET", "tickets/tipos-de-ticket", { params: { ativo: true } }),
      this.pedir("GET", "chamados/tipos-de-prioridade"),
      this.usuarios({ email: a.email }).catch(() => [])
    ]);
    const chamado = tipos.filter((t) => /chamado/i.test(t.especieDeTicketDescricao || ""));
    const novo = {
      dono, quando: Date.now(),
      categorias: (cat.content || cat).filter((c) => c.ativo !== false).map((c) => ({
        id: c.categoriaKey, nome: (c.parent && c.parent.descricao ? c.parent.descricao + " > " : "") + c.descricao
      })),
      tipos: (chamado.length ? chamado : tipos).map((t) => ({ id: t.tipoDeTicketKey, nome: t.descricao })),
      prioridades: prior.map((p) => ({ id: p.tipoDePrioridadeKey, nome: p.descricao })),
      eu: (eu.find((u) => u.email.toLowerCase() === a.email.toLowerCase()) || {}).id || null
    };
    await chrome.storage.local.set({ cadastrosApi: novo });
    return novo;
  },

  async usuarios(filtro) {
    const l = await this.pedir("GET", "usuarios", {
      params: { ...filtro, ativo: true, resultadosPorPagina: 100, camposParaExibicao: ["usuarioKey", "nome", "email", "emailPrincipal"] }
    });
    return l.map((u) => ({ id: u.usuarioKey, nome: u.nome || "", email: u.emailPrincipal || u.email || "" }));
  },

  async organizacoes(nome) {
    const l = await this.pedir("GET", "organizacoes", { params: { nomeOuCnpj: nome, ativa: true, page: 1, size: 30 } });
    return l.map((o) => ({ id: o.organizacaoKey, nome: o.nomeParaExibicao || o.nome }));
  },

  chamado(numero) { return this.pedir("GET", "v2/chamados/" + numero); },

  async criarChamado(d) {
    const r = await this.pedir("POST", "chamados", {
      corpo: {
        titulo: d.titulo,
        descricao: this.html(d.descricao),
        organizacao: { organizacaoKey: d.organizacao },
        solicitante: { usuarioKey: d.contato },
        categoria: { categoriaKey: d.categoria },
        tipoDeTicket: { tipoDeTicketKey: d.tipo },
        tipoDePrioridade: { tipoDePrioridadeKey: d.prioridade },
        ...(d.agente ? { agente: { usuarioKey: d.agente } } : {})
      }
    });
    const n = r.ticketKey || r.id;
    if (!n) throw new ErroApi("o Acelerato não informou o número do ticket", true);
    return n;
  },

  // O comentário é sempre do dono do token. O Acelerato pode querer o usuário informado ou não:
  // só tenta a forma seguinte quando ele recusa o autor, caso em que nada foi gravado.
  async comentar(numero, texto, privado, criadoAgora) {
    const { cadastrosApi: g = {} } = await chrome.storage.local.get("cadastrosApi");
    const enviar = (usuario) => this.pedir("POST", "tickets/" + numero + "/comentarios", {
      corpo: { ticketKey: numero, texto: this.html(texto), privado, ...(usuario ? { usuarioKey: usuario } : {}) }
    });
    const formas = [async () => g.autor, async () => null, async () => g.eu, () => this.quemAbriu(numero, criadoAgora)];
    const tentados = new Set([undefined]);
    let erro;
    for (const forma of formas) {
      const usuario = await forma();
      if (tentados.has(usuario)) continue;
      tentados.add(usuario);
      try {
        const r = await enviar(usuario);
        if (g.dono && g.autor !== usuario) await chrome.storage.local.set({ cadastrosApi: { ...g, autor: usuario, eu: g.eu || usuario } });
        return r;
      } catch (e) {
        if (!e.autor) throw e;
        erro = e;
      }
    }
    throw erro;
  },

  // Quem abriu o ticket, só quando dá para ter certeza de que é o dono do token.
  async quemAbriu(numero, criadoAgora) {
    const { email } = await this.acesso();
    const r = (await this.chamado(numero).catch(() => ({}))).reporter;
    return r && (criadoAgora || (r.email || "").toLowerCase() === email.toLowerCase()) ? r.usuarioKey : undefined;
  },

  // Compara nomes sem acento, maiúsculas nem a numeração do começo ("1.1. Em atendimento").
  chave: (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^[\d.\s-]+/, "").replace(/[\s*:?]+$/, "").replace(/\s+/g, " "),

  async temApontamento(numero) {
    const r = await this.pedir("GET", "apontamentos", { params: { ticketKey: numero, ignorarAguardandoAprovacao: false, pagina: 1, resultadosPorPagina: 5 } });
    return (r.content || []).some((a) => a.ticketKey === numero && a.ativo !== false);
  },

  // Etapas do ticket: pelo fluxo do tipo dele ou, se não der, pela lista de todos os fluxos.
  async fluxoDo(t) {
    const serve = (w) => w && (w.etapasDoKanban || []).some((e) => e.kanbanStatusKey === (t.kanbanStatus || {}).kanbanStatusKey);
    const tipo = (t.tipoDeTicket || {}).tipoDeTicketKey;
    const info = tipo && (await this.pedir("GET", "tickets/tipos-de-ticket").catch(() => [])).find((x) => x.tipoDeTicketKey === tipo);
    if (info && info.workflowKey) {
      const w = await this.pedir("GET", "workflows/" + info.workflowKey).catch(() => null);
      if (serve(w)) return w;
    }
    let w;
    try { w = (await this.pedir("GET", "workflows")).find(serve); } catch (e) { e.message = "ao ler as etapas: " + e.message; throw e; }
    if (!w) throw new ErroApi("não achei as etapas deste ticket");
    return w;
  },

  // Muda a etapa. A documentação não diz quais dados o Acelerato exige junto, então, quando ele
  // devolve um erro interno, tenta outra forma. As que enviam menos dados só vão com confirmação.
  async mover(numero, t, etapa, confirmar) {
    const base = { titulo: t.titulo, descricao: t.descricao, kanbanStatus: { kanbanStatusKey: etapa.kanbanStatusKey } };
    if (t.categoria) base.categoria = { categoriaKey: t.categoria.categoriaKey };
    if (t.tipoDeTicket) base.tipoDeTicket = { tipoDeTicketKey: t.tipoDeTicket.tipoDeTicketKey };
    if (t.tipoDePrioridade) base.tipoDePrioridade = { tipoDePrioridadeKey: t.tipoDePrioridade.tipoDePrioridadeKey };
    const pessoas = {};
    if (t.organizacao) pessoas.organizacao = { organizacaoKey: t.organizacao.organizacaoKey };
    if ((t.solicitantes || []).length === 1) pessoas.solicitante = { usuarioKey: t.solicitantes[0].usuarioKey };
    if (t.agente) pessoas.agente = { usuarioKey: t.agente.usuarioKey };
    const doTicket = (t.camposPersonalizadosTicket || []).length ? { camposPersonalizadosTicket: t.camposPersonalizadosTicket } : {};
    const formas = {
      completa: { ticketKey: numero, ...base, ...pessoas, ...doTicket },
      "sem campos do ticket": { ticketKey: numero, ...base, ...pessoas },
      "sem número": { ...base, ...pessoas },
      "só a etapa": { kanbanStatus: base.kanbanStatus }
    };
    const { formaDeMover } = await chrome.storage.local.get("formaDeMover");
    const ordem = Object.keys(formas).sort((a, b) => (b === formaDeMover) - (a === formaDeMover));
    const falhas = [];
    for (const nome of ordem) {
      if (nome === "só a etapa" && nome !== formaDeMover && !confirmar()) break;
      const corpo = formas[nome];
      try {
        await this.pedir("PUT", "chamados/" + numero, { corpo });
        if (nome !== formaDeMover) await chrome.storage.local.set({ formaDeMover: nome });
        return;
      } catch (e) {
        if (e.status < 500) throw e;
        falhas.push(nome + " (" + e.message + ")");
        // O erro pode ter vindo depois de o Acelerato já ter mudado a etapa.
        const agora = await this.chamado(numero);
        if ((agora.kanbanStatus || {}).kanbanStatusKey === etapa.kanbanStatusKey) return;
      }
    }
    throw new ErroApi("o Acelerato recusou. Tentei: " + falhas.join("; "));
  },

  // "Nome de contato" é um campo personalizado do ticket.
  campoContato(t) { return (t.camposPersonalizadosTicket || []).find((c) => this.chave(c.nomeCampo) === "nome de contato"); },

  async gravarContato(numero, nome) {
    const campo = this.campoContato(await this.chamado(numero));
    const { chaveContato } = await chrome.storage.local.get("chaveContato");
    const chave = (campo && campo.campoPersonalizadoKey) || chaveContato;
    if (!chave) return false;
    await this.pedir("PATCH", "v2/chamados/" + numero + "/campos-personalizados", {
      corpo: { camposPersonalizados: [{ chave, valor: nome }], validarObrigatoriedadeDosCamposPersonalizadosDoTicket: false }
    });
    return true;
  },

  // Passa o ticket pelas etapas, na ordem, menos a última: os campos dela são só leitura na API,
  // então quem a abre e responde é a página do ticket (etapa.js).
  // Lê o ticket antes e depois de cada mudança: para se algum outro dado tiver sido alterado.
  async avancar(numero, nomes, avisar, confirmar) {
    let t = await this.chamado(numero);
    const atual = () => t.kanbanStatus && t.kanbanStatus.kanbanStatusKey;
    const naUltima = () => this.chave((t.kanbanStatus || {}).descricao) === this.chave(nomes[nomes.length - 1]);
    if (t.kanbanStatus && t.kanbanStatus.fim && !naUltima()) throw new ErroApi("o ticket já está finalizado em \"" + t.kanbanStatus.descricao + "\"");
    const fluxo = await this.fluxoDo(t);
    const etapas = nomes.map((nome) => {
      const e = fluxo.etapasDoKanban.find((x) => this.chave(x.descricao) === this.chave(nome));
      if (!e) throw new ErroApi("não achei a etapa \"" + nome + "\". As etapas são: " + fluxo.etapasDoKanban.map((x) => x.descricao).join(", "));
      return e;
    });
    const dados = (x) => ({
      "título": x.titulo, "descrição": x.descricao, organização: x.organizacao && x.organizacao.organizacaoKey,
      solicitante: (x.solicitantes || []).map((u) => u.usuarioKey).sort().join(), agente: x.agente && x.agente.usuarioKey,
      categoria: x.categoria && x.categoria.categoriaKey, tipo: x.tipoDeTicket && x.tipoDeTicket.tipoDeTicketKey,
      prioridade: x.tipoDePrioridade && x.tipoDePrioridade.tipoDePrioridadeKey, tags: (x.tags || []).length,
      "campos do ticket": (x.camposPersonalizadosTicket || []).map((c) => c.nomeCampo + "=" + c.valor).sort().join("|")
    });
    // Já na última etapa (nova tentativa): não volta para as anteriores.
    for (const etapa of naUltima() ? [] : etapas.slice(0, -1)) {
      if (atual() === etapa.kanbanStatusKey) continue;
      avisar(etapa.descricao);
      const antes = dados(t);
      try {
        await this.mover(numero, t, etapa, confirmar);
      } catch (e) {
        e.message = "ao mover para \"" + etapa.descricao + "\": " + e.message;
        throw e;
      }
      t = await this.chamado(numero);
      const depois = dados(t);
      const mudou = Object.keys(antes).filter((k) => antes[k] !== depois[k]);
      if (mudou.length) throw new ErroApi("ATENÇÃO: ao mudar a etapa, o Acelerato também alterou " + mudou.join(", ") + ". Abra o ticket e confira");
      if (atual() !== etapa.kanbanStatusKey) throw new ErroApi("o Acelerato não moveu o ticket para \"" + etapa.descricao + "\"");
    }
    return { naUltima: naUltima(), etapas: fluxo.etapasDoKanban.map((e) => e.descricao) };
  },

  // Confere no Acelerato se o ticket está na etapa e quais campos não estão com a resposta pedida.
  async conferirEtapa(numero, nome, campos) {
    const t = await this.chamado(numero);
    const valor = (c) => ((t.camposPersonalizadosEtapa || []).find((x) => this.chave(x.nome) === this.chave(c.nome)) || {}).valor;
    return {
      naEtapa: this.chave((t.kanbanStatus || {}).descricao) === this.chave(nome),
      faltam: campos.filter((c) => this.chave(valor(c)) !== this.chave(c.valor)).map((c) => c.nome)
    };
  },

  html(texto) {
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return texto.trim().split("\n").map((l) => "<p>" + (l.trim() ? esc(l) : "<br>") + "</p>").join("");
  }
};
