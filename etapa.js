// Abre a última etapa na página do ticket e responde os campos dela. Não clica em Salvar.
// passoDaEtapa roda dentro da página (em cada frame), por isso não usa nada de fora dela.
function passoDaEtapa(numero, etapa, etapas, campos, clicar) {
  const chave = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^[\d.\s-]+/, "").replace(/[\s*:?]+$/, "").replace(/\s+/g, " ").trim();
  const sombra = (el) => {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes("-")) return null;
    try { return chrome.dom.openOrClosedShadowRoot(el); } catch (_) { return null; }
  };
  const textos = (no, out = []) => {
    if (no.nodeType === 3) {
      if (!no.data.trim()) return out;
      const r = document.createRange();
      r.selectNodeContents(no);
      if (r.getClientRects().length) out.push(no);
      return out;
    }
    if (no.nodeType === 1 && (/^(script|style|noscript|option)$/.test(no.localName) || no.id === "hd-autofill-host")) return out;
    const s = no.nodeType === 1 && sombra(no);
    if (s) textos(s, out);
    no.childNodes.forEach((f) => textos(f, out));
    return out;
  };
  const nos = document.body ? textos(document.body) : [];
  // Só mexe se este for mesmo o ticket pedido.
  if (!nos.some((n) => new RegExp("#" + numero + "(?!\\d)").test(n.data))) return null;

  const rotulos = campos.map((c) => nos.find((n) => chave(n.data) === chave(c.nome)));
  const r = { achou: [], erros: [], clicou: false };
  campos.forEach((c, i) => {
    const no = rotulos[i];
    if (!no) return;
    const proximo = rotulos.find((o, k) => k !== i && o && no.compareDocumentPosition(o) & 4 && !(rotulos.some((x) => x && x !== o && x !== no && no.compareDocumentPosition(x) & 4 && x.compareDocumentPosition(o) & 4)));
    const el = [...no.getRootNode().querySelectorAll("select,textarea,input:not([type=hidden])")].find((e) =>
      no.compareDocumentPosition(e) & 4 && (!proximo || e.compareDocumentPosition(proximo) & 4) && (e.localName === "select" || e.offsetWidth > 0));
    if (!el) return;
    let valor = c.valor;
    if (el.localName === "select") {
      const op = [...el.options].find((o) => chave(o.text) === chave(c.valor));
      if (!op) {
        const lista = [...el.options].map((o) => o.text.trim()).filter(Boolean);
        if (lista.length) { r.achou.push(c.nome); r.erros.push(`"${c.nome}" não tem a opção "${c.valor}". As opções são: ${lista.join(", ")}`); }
        return;
      }
      valor = op.value;
    } else if (/^(radio|checkbox)$/.test(el.type)) return;
    r.achou.push(c.nome);
    if (el.value === valor) return;
    const proto = { select: HTMLSelectElement, textarea: HTMLTextAreaElement }[el.localName] || HTMLInputElement;
    el.focus();
    Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, valor);
    ["input", "change"].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
    el.blur();
  });
  if (r.achou.length || !clicar) return r;

  // O nome da etapa aparece na barra de etapas e no título do bloco dos campos.
  const outras = new Set(etapas.map(chave).filter((e) => e !== chave(etapa)));
  // O da barra é o que está mais perto dos nomes das outras etapas.
  const distancia = (n) => {
    for (let el = n.parentElement, i = 0; el && i < 6; el = el.parentElement, i++) {
      if (textos(el).filter((x) => outras.has(chave(x.data))).length >= 2) return i;
    }
    return 99;
  };
  const iguais = nos.filter((n) => chave(n.data) === chave(etapa)).map((n) => ({ n, d: distancia(n) })).sort((a, b) => a.d - b.d);
  const barra = iguais[0] && iguais[0].d < 99 ? iguais.shift() : null;
  const alvo = clicar === "barra" ? barra && barra.n : iguais[0] && iguais[0].n;
  if (alvo) { alvo.parentElement.click(); r.clicou = true; }
  return r;
}

async function responderNaPagina(url, numero, etapa, etapas, campos, naUltima) {
  // Aba nova: recarregar a que já está aberta poderia perder um apontamento não salvo.
  const aba = await chrome.tabs.create({ url, active: true });
  const fim = Date.now() + 30000;
  let clicou = naUltima, abriu = false, visto = 0, ultimo = null, clicouEm = 0;
  while (Date.now() < fim) {
    await new Promise((ok) => setTimeout(ok, 600));
    // Dá um tempo para os campos aparecerem antes de tentar abrir o bloco recolhido.
    const clicar = !clicou ? "barra" : !abriu && visto && Date.now() - Math.max(visto, clicouEm) > 4000 ? "bloco" : "";
    const res = await chrome.scripting.executeScript({ target: { tabId: aba.id, allFrames: true }, func: passoDaEtapa, args: [numero, etapa, etapas, campos, clicar] }).catch(() => []);
    const r = res.map((x) => x.result).filter(Boolean).sort((a, b) => b.achou.length - a.achou.length || b.clicou - a.clicou)[0];
    if (!r) continue;
    visto = visto || Date.now();
    ultimo = r;
    if (r.clicou && clicar === "barra") { clicou = true; clicouEm = Date.now(); }
    if (r.clicou && clicar === "bloco") abriu = true;
    if (r.achou.length === campos.length) break;
  }
  return { abriuTicket: !!ultimo, clicou, achou: ultimo ? ultimo.achou : [], erros: ultimo ? ultimo.erros : [] };
}
