// Acesso à API oficial do Acelerato (https://api.acelerato.com).
// O e-mail e o token ficam só no navegador e só são enviados ao endereço do próprio Acelerato.
class ErroApi extends Error {
  // incerto = o pedido pode ter sido gravado mesmo sem resposta: não repetir sem conferir.
  constructor(mensagem, incerto) { super(mensagem); this.incerto = !!incerto; }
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
    throw new ErroApi("o Acelerato respondeu com erro " + r.status + (detalhe ? ": " + detalhe : ""), gravando && r.status >= 500);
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

  comentar(numero, texto, privado, eu) {
    return this.pedir("POST", "tickets/" + numero + "/comentarios", {
      corpo: { ticketKey: numero, texto: this.html(texto), privado, ...(eu ? { usuarioKey: eu } : {}) }
    });
  },

  html(texto) {
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return texto.trim().split("\n").map((l) => "<p>" + (l.trim() ? esc(l) : "<br>") + "</p>").join("");
  }
};
