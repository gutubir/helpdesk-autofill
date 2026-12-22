// Lê as ligações de hoje pela API do GoTo Connect. Só leitura (escopo cr.v1.read).
// Documentação: https://developer.goto.com/GoToConnect/#tag/Call-History
const Goto = {
  async credenciais() {
    const g = await chrome.storage.local.get({ gotoToken: "", gotoClientId: "", gotoClientSecret: "", gotoConta: "" });
    return g.gotoToken && g.gotoClientId && g.gotoClientSecret ? g : null;
  },

  async buscar(url, opcoes) {
    try {
      return await fetch(url, { ...opcoes, credentials: "omit", signal: AbortSignal.timeout(15000) });
    } catch (_) {
      throw new Error("o GoTo não respondeu");
    }
  },

  // Troca o token pessoal por um acesso de 1 hora, guardado só na memória do navegador.
  async acesso(g) {
    const { gotoAcesso: a } = await chrome.storage.session.get("gotoAcesso");
    if (a && a.ate > Date.now()) return a.valor;
    const r = await this.buscar("https://authentication.logmeininc.com/oauth/token", {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(g.gotoClientId + ":" + g.gotoClientSecret), Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "personal_access_token", pat: g.gotoToken })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      const motivo = {
        invalid_client: "Client ID ou Client Secret recusado",
        invalid_grant: "token pessoal recusado",
        unauthorized_client: "falta ativar Personal Access Token em Grant types, no client",
        unsupported_grant_type: "falta ativar Personal Access Token em Grant types, no client",
        invalid_scope: "os escopos do token e do client não combinam"
      }[j.error];
      throw new Error("o GoTo não aceitou o acesso: " + (motivo || "confira os três códigos") + " (erro " + r.status + (j.error ? ", " + j.error : "") + ")");
    }
    await chrome.storage.session.set({ gotoAcesso: { valor: j.access_token, ate: Date.now() + ((j.expires_in || 3600) - 120) * 1000 } });
    return j.access_token;
  },

  async pedir(g, url) {
    for (let vez = 0; ; vez++) {
      const r = await this.buscar(url, { headers: { Authorization: "Bearer " + (await this.acesso(g)), Accept: "application/json" } });
      if (r.status !== 401 || vez) return r;
      await chrome.storage.session.remove("gotoAcesso");
    }
  },

  // Número da conta da empresa, quando não foi preenchido em Opções.
  async descobrirConta(g) {
    const r = await this.pedir(g, "https://api.getgo.com/admin/rest/v1/me").catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => ({})) : {};
    const conta = String(j.accountKey || ((j.accounts || [])[0] || {}).key || "");
    if (conta) await chrome.storage.local.set({ gotoConta: conta });
    return conta;
  },

  // Ligações atendidas hoje, da mais nova para a mais antiga, ou null se não estiver configurado.
  async chamadas() {
    const g = await this.credenciais();
    if (!g) return null;
    const agora = new Date();
    const params = { startTime: new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).toISOString(), endTime: agora.toISOString(), pageSize: 100 };
    let conta = g.gotoConta, itens = [], pagina = "";
    for (let n = 0; n < 5; n++) {
      const p = new URLSearchParams({ ...params, ...(conta ? { accountKey: conta } : {}), ...(pagina ? { pageMarker: pagina } : {}) });
      const r = await this.pedir(g, "https://api.goto.com/call-history/v1/calls?" + p);
      if (!r.ok) {
        if (!conta && [400, 403, 404].includes(r.status)) {
          conta = await this.descobrirConta(g);
          if (conta) continue;
          throw new Error("o GoTo pediu o número da conta: preencha em Opções (erro " + r.status + ")");
        }
        if (r.status === 403) throw new Error("sem permissão: confira o escopo cr.v1.read no token e no client, e o número da conta (erro 403)");
        throw new Error("o GoTo respondeu com erro " + r.status);
      }
      const j = await r.json();
      itens = itens.concat(j.items || []);
      pagina = j.nextPageMarker;
      if (!pagina) break;
    }
    const hm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return itens
      .filter((c) => c.answerTime && c.duration > 0)
      .sort((a, b) => new Date(b.answerTime) - new Date(a.answerTime))
      .slice(0, 30)
      .map((c) => {
        const outro = (c.direction === "OUTBOUND" ? c.callee : c.caller) || {};
        const ini = new Date(c.answerTime);
        const segundos = Math.max(1, Math.round(c.duration / 1000)); // a API devolve milissegundos
        const d = (n) => String(n).padStart(2, "0");
        const h = Math.floor(segundos / 3600);
        return {
          nome: outro.name || outro.number || "Sem nome",
          inicio: hm(ini), fim: hm(new Date(ini.getTime() + c.duration)), segundos,
          duracao: (h ? h + ":" : "") + d(Math.floor(segundos / 60) % 60) + ":" + d(segundos % 60)
        };
      });
  }
};
