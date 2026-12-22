// Lê as ligações de hoje pela API do GoTo Connect. Só leitura (escopo cr.v1.read).
// Documentação: https://developer.goto.com/GoToConnect/#tag/Call-History
// Roda na aba do GoTo e devolve só os números de conta que aparecem nela, nada mais.
function contasNaPagina() {
  const textos = [location.href, ...performance.getEntriesByType("resource").map((e) => e.name)];
  for (const a of [localStorage, sessionStorage]) {
    for (let i = 0; i < a.length; i++) textos.push(a.key(i) + "=" + a.getItem(a.key(i)));
  }
  const vezes = {};
  for (const t of textos) {
    for (const m of t.matchAll(/account_?(?:key|id)s?\W{1,8}(\d{6,20})(?!\d)|\/accounts?\/(\d{6,20})(?!\d)/gi)) {
      const n = m[1] || m[2];
      vezes[n] = (vezes[n] || 0) + 1;
    }
  }
  return Object.keys(vezes).sort((a, b) => vezes[b] - vezes[a]);
}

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

  // Possíveis números da conta da empresa: pela API ou, sem permissão para isso, na aba aberta do GoTo.
  async contasPossiveis(g) {
    const r = await this.pedir(g, "https://api.getgo.com/admin/rest/v1/me").catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => ({})) : {};
    const contas = [j.accountKey, ...(j.accounts || []).map((a) => a.key)];
    const abas = await chrome.tabs.query({ url: "https://app.goto.com/*" });
    for (const aba of abas) {
      const res = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: contasNaPagina }).catch(() => []);
      contas.push(...((res[0] && res[0].result) || []));
    }
    return { contas: [...new Set(contas.filter(Boolean).map(String))].slice(0, 5), gotoAberto: abas.length > 0 };
  },

  // Ligações atendidas hoje, da mais nova para a mais antiga, ou null se não estiver configurado.
  async chamadas() {
    const g = await this.credenciais();
    if (!g) return null;
    const agora = new Date();
    const iso = (d) => d.toISOString().replace(/\.\d+Z$/, "Z");
    const params = { startTime: iso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())), endTime: iso(agora), pageSize: 100 };
    let conta = g.gotoConta, itens = [], pagina = "", busca = null;
    for (let n = 0; n < 5; n++) { // até 5 páginas
      const p = new URLSearchParams({ ...params, ...(conta ? { accountKey: conta } : {}), ...(pagina ? { pageMarker: pagina } : {}) });
      const r = await this.pedir(g, "https://api.goto.com/call-history/v1/calls?" + p);
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        const motivo = String(j.message || j.description || j.error_description || j.errorCode || "").slice(0, 200);
        const fim = " (erro " + r.status + (motivo ? ": " + motivo : "") + ")";
        if ([400, 403, 404].includes(r.status)) {
          // Número da conta vazio ou errado: procura o certo uma vez.
          busca = busca || await this.contasPossiveis(g);
          const outra = busca.contas.find((c) => c !== conta && c !== g.gotoConta);
          busca.contas = busca.contas.filter((c) => c !== outra);
          if (outra) { conta = outra; n = -1; continue; }
          if (r.status === 403) throw new Error("sem permissão: confira o escopo cr.v1.read no token e no client, e o número da conta" + fim);
          throw new Error((g.gotoConta ? "o GoTo recusou o número da conta " + g.gotoConta : "o GoTo pediu o número da conta") +
            (busca.gotoAberto ? " e não achei o certo na aba do GoTo" : ". Abra o app.goto.com em outra aba e teste de novo, para eu procurar o número") + fim);
        }
        throw new Error("o GoTo respondeu com erro" + fim);
      }
      const j = await r.json();
      if (conta && conta !== g.gotoConta) await chrome.storage.local.set({ gotoConta: g.gotoConta = conta });
      itens = itens.concat(j.items || []);
      pagina = j.nextPageMarker;
      if (!pagina) break;
    }
    const hm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    const atendidas = itens.filter((c) => c.answerTime && c.duration > 0);

    // O seu ramal é o número curto que mais aparece. Ele e o seu nome nunca são "quem ligou".
    const digitos = (x) => String((x && x.number) || "").replace(/\D/g, "");
    const vezes = {};
    const partes = atendidas.flatMap((c) => [c.caller, c.callee]).filter(Boolean);
    for (const p of partes) if (/^\d{2,6}$/.test(digitos(p))) vezes[digitos(p)] = (vezes[digitos(p)] || 0) + 1;
    const ramal = Object.keys(vezes).sort((a, b) => vezes[b] - vezes[a])[0];
    const meusNomes = new Set(partes.filter((p) => ramal && digitos(p) === ramal && p.name).map((p) => p.name.trim().toLowerCase()));
    const souEu = (p) => !!p && ((ramal && digitos(p) === ramal) || meusNomes.has((p.name || "").trim().toLowerCase()));

    return atendidas
      .sort((a, b) => new Date(b.answerTime) - new Date(a.answerTime))
      .slice(0, 30)
      .map((c) => {
        const [a, b] = c.direction === "OUTBOUND" ? [c.callee, c.caller] : [c.caller, c.callee];
        const outro = (souEu(a) && b && (b.name || b.number) && !souEu(b) ? b : a) || {};
        const ini = new Date(c.answerTime);
        const segundos = Math.max(1, Math.round(c.duration / 1000)); // a API devolve milissegundos
        const d = (n) => String(n).padStart(2, "0");
        const h = Math.floor(segundos / 3600);
        return {
          nome: (souEu(outro) ? "" : outro.name || outro.number) || "Sem nome", realizada: c.direction === "OUTBOUND",
          inicio: hm(ini), fim: hm(new Date(ini.getTime() + c.duration)), segundos,
          duracao: (h ? h + ":" : "") + d(Math.floor(segundos / 60) % 60) + ":" + d(segundos % 60)
        };
      });
  }
};
