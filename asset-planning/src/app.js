/* APP:BEGIN */
(function () {
  "use strict";

  const KEY = "asset-planning-v2", LEGACY = "bussola-aposentadoria-v1", TABKEY = "asset-planning-tab";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ================= estado e persistência ================= */
  // As funções de Clients gravam um cliente por registro; ver src/clients.js
  const store = Clients.createStore(localStorage, window.crypto), book = Clients.createBook(store);
  let clientId = null;
  function loadState() {
    try {
      if (store.locked()) return Engine.normalizeState(null);
      const raw = store.get(KEY) || (store.protectedOn() ? null : localStorage.getItem(LEGACY));
      clientId = book.currentId();
      if (!raw && book.reg().list.length) { const id = book.reg().list[0].id, s = book.open(id); if (s) { clientId = id; return Engine.normalizeState(s); } }
      // plano gravado por uma versão anterior aberta em outra aba (sem id): volta a ser o cliente que ficou sem registro
      if (!clientId) { const orphan = raw && book.reg().list.find((x) => !book.read(x.id)); clientId = orphan ? orphan.id : Clients.newId(); }
      return Engine.normalizeState(raw ? JSON.parse(raw) : null);
    } catch (e) { clientId = clientId || Clients.newId(); return Engine.normalizeState(null); }
  }
  let state = loadState();
  let saveTimer = null;
  const infoOf = (s) => ({ name: s.client.name || "", net: Planning.balanco(s).net, done: Synthesis.stages(s, Object.keys(s.meeting.seen).filter((k) => s.meeting.seen[k])).list.filter((x) => x.done).length, at: new Date().toISOString() });
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    if (store.locked()) return false;
    try {
      if (book.save(clientId, state, infoOf(state)) === "excluido") { $("saveIndicator").textContent = "Este cliente foi excluído em outra aba: as mudanças daqui não estão sendo salvas."; return false; }
      try { localStorage.removeItem(LEGACY); } catch (e) { /* ignore */ }
      $("saveIndicator").textContent = "Salvo automaticamente às " + new Date().toLocaleTimeString("pt-BR"); return true;
    } catch (e) { saveFailed(e); return false; }
  }
  function saveFailed(e) {
    const full = e && /quota/i.test(e.name + e.message), msg = full ? "O espaço deste navegador acabou e a última mudança NÃO foi salva. Salve um backup e apague versões ou clientes antigos." : "Não foi possível salvar: o armazenamento deste navegador está bloqueado.";
    $("saveIndicator").textContent = msg; const t = $("clientToast"); if (t) t.textContent = msg;
  }
  store.onError(saveFailed);
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
  let rowSeq = 1;
  let settledMsg = "";   // aviso de decisão concluída no vencimento (ver settleDecisions)
  function recomputeRowSeq() {
    rowSeq = 1;
    [state.succ.brackets, state.extraMonthly, state.extraAnnual, state.retIncome, state.actions, state.memos, state.diag.bsAssets, state.diag.bsLiabilities, state.diag.flow, state.goals, state.phaseRows, state.taxRows, state.commitments, state.redirects].forEach((l) => l.forEach((r) => { rowSeq = Math.max(rowSeq, (r.id || 0) + 1); }));
  }
  recomputeRowSeq();

  /* ================= formatadores ================= */
  const fmtBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const fmtBRL2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtNum1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtNum2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (v) => (isFinite(v) ? fmtBRL.format(Math.round(v) + 0) : "—");
  const money2 = (v) => (isFinite(v) ? fmtBRL2.format(Math.round(v * 100) / 100 + 0) : "—");
  const pct1 = (v) => fmtNum1.format(v) + "%";
  const mesesL = (n) => n + (n === 1 ? " mês" : " meses");
  // % da meta com até duas casas (48%, 60,82%, 100%)
  const fmtPctMeta = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const pctMeta = (x) => fmtPctMeta.format(Math.round(x * 10000) / 100) + "%";
  // decisões de redirecionamento no mês corrente: ativa (a meta recebe) ou que ainda tira dinheiro da aposentadoria
  const redNow = (r) => Engine.redirectNow(state, r, new Date());
  const activeFor = (goalId) => state.redirects.find((r) => r.goalId === goalId && redNow(r).toGoal) || null;
  const liveRedirects = () => state.redirects.filter((r) => redNow(r).out > 0);
  const pct2 = (v) => fmtNum2.format(v) + "%";
  function moneyCompact(v) {
    const a = Math.abs(v);
    if (a >= 1e6) return "R$ " + (v / 1e6).toFixed(1).replace(".", ",") + " mi";
    if (a >= 1e3) return "R$ " + Math.round(v / 1e3) + " mil";
    return money(v);
  }
  const axisMoney = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1).replace(".", ",") + " mi" : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + " mil" : String(v));
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ================= ícones, sparkline e linha do tempo ================= */
  const ICONS = {
    clock: '<svg viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="6.5" stroke="currentColor" stroke-width="1.4"/><path d="M9 5.6V9l2.3 1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    wealth: '<svg viewBox="0 0 18 18" fill="none"><circle cx="6.5" cy="7" r="3.6" stroke="currentColor" stroke-width="1.4"/><circle cx="11.5" cy="10.5" r="3.6" stroke="currentColor" stroke-width="1.4"/></svg>',
    reserve: '<svg viewBox="0 0 18 18" fill="none"><circle cx="6.5" cy="7" r="3.6" stroke="currentColor" stroke-width="1.4"/><circle cx="11.5" cy="10.5" r="3.6" stroke="currentColor" stroke-width="1.4"/></svg>',
    rates: '<svg viewBox="0 0 18 18" fill="none"><path d="M3 12.5 7 8.3l2.6 2.4L15 5.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15" cy="5.2" r="1.1" fill="currentColor"/></svg>',
    cashflow: '<svg viewBox="0 0 18 18" fill="none"><path d="M3.3 6.3h9.4M12.7 6.3 10 3.8M12.7 6.3 10 8.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.7 11.7H5.3M5.3 11.7 8 9.2M5.3 11.7 8 14.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    monthly: '<svg viewBox="0 0 18 18" fill="none"><rect x="3" y="4" width="12" height="10.5" rx="1.6" stroke="currentColor" stroke-width="1.3"/><path d="M3 7.3h12" stroke="currentColor" stroke-width="1.3"/><circle cx="9" cy="11" r="1.15" fill="currentColor"/></svg>',
    annual: '<svg viewBox="0 0 18 18" fill="none"><rect x="5.6" y="5.6" width="6.8" height="6.8" rx="1.2" transform="rotate(45 9 9)" stroke="currentColor" stroke-width="1.3"/></svg>',
    backup: '<svg viewBox="0 0 18 18" fill="none"><rect x="3" y="5.5" width="8.5" height="8.5" rx="1.4" stroke="currentColor" stroke-width="1.3"/><path d="M6.3 5.5V4a1 1 0 0 1 1-1H14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-1.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    income: '<svg viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="6.5" stroke="currentColor" stroke-width="1.4"/><path d="M9 6v6M6 9h6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>'
  };
  document.querySelectorAll("[data-icon]").forEach((el) => { if (ICONS[el.dataset.icon]) el.innerHTML = ICONS[el.dataset.icon]; });

  function sparklineSVG(values, color) {
    if (!values || values.length < 2) return "";
    const w = 100, h = 28, pad = 2.5;
    const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
    const pts = values.map((v, i) => [pad + i * (w - 2 * pad) / (values.length - 1), h - pad - ((v - min) / range) * (h - 2 * pad)]);
    const line = pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
    const last = pts[pts.length - 1];
    return '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" style="width:100%;height:' + h + 'px;display:block;" aria-hidden="true">' +
      '<polygon points="0,' + h + " " + line + " " + w + "," + h + '" fill="' + color + '" opacity="0.10"/>' +
      '<polyline points="' + line + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4" fill="' + color + '"/></svg>';
  }

  function timelineSVG(compact) {
    const p = state.profile;
    const maxAge = Math.max(110, p.horizonAge + 2), w = 340, h = compact ? 46 : 64, pad = 8, y = compact ? 20 : 26;
    const x = (age) => pad + (Math.max(0, age) / maxAge) * (w - 2 * pad);
    const muted = cssVar("--ink-muted"), brand = cssVar("--brand"), s1 = cssVar("--series-1"), hair = cssVar("--hairline"), surf = cssVar("--surface"), ink = cssVar("--ink");
    const seg = (a, b, c) => '<line x1="' + x(a) + '" y1="' + y + '" x2="' + x(b) + '" y2="' + y + '" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/>';
    let svg = '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="' + h + '" role="img" aria-label="Linha do tempo">';
    svg += seg(0, p.currentAge, hair) + seg(p.currentAge, p.retireAge, s1) + seg(p.retireAge, p.horizonAge, brand) + seg(p.horizonAge, maxAge, hair);
    [[p.currentAge, "Hoje"], [p.retireAge, "Aposent."], [p.horizonAge, "Horizonte"]].forEach((m) => {
      svg += '<circle cx="' + x(m[0]) + '" cy="' + y + '" r="5" fill="' + surf + '" stroke="' + muted + '" stroke-width="2"/>';
      svg += '<text x="' + x(m[0]) + '" y="' + (y - 10) + '" font-size="9" text-anchor="middle" fill="' + muted + '" font-family="Public Sans, sans-serif">' + m[1] + "</text>";
      svg += '<text x="' + x(m[0]) + '" y="' + (y + 18) + '" font-size="10" font-weight="700" text-anchor="middle" fill="' + ink + '" font-family="Public Sans, sans-serif">' + esc(m[0]) + "</text>";
    });
    return svg + "</svg>";
  }

  /* ================= vínculo dos campos ================= */
  const getPath = (o, p) => p.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, p, v) => { const ks = p.split("."); let c = o; for (let i = 0; i < ks.length - 1; i++) c = c[ks[i]]; c[ks[ks.length - 1]] = v; };
  const moneyField = (n) => fmtNum2.format(n || 0);
  const pctField = (n) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n || 0);

  function fillField(el) {
    const v = getPath(state, el.dataset.path);
    if (el.type === "checkbox") el.checked = !!v;
    else if (el.dataset.money !== undefined) el.value = v == null ? "" : moneyField(v);
    else if (el.dataset.pct !== undefined) el.value = v == null ? "" : pctField(v);
    else el.value = v == null ? "" : v;
  }
  function readField(el) {
    const d = el.dataset;
    if (el.type === "checkbox") return el.checked;
    if (d.money !== undefined) return d.nullable !== undefined && el.value.trim() === "" ? null : Engine.parseLocaleNumber(el.value);
    if (d.pct !== undefined) return d.nullable !== undefined && el.value.trim() === "" ? null : Engine.parseLocaleNumber(el.value, true);
    if (d.nullable !== undefined && el.type === "number") return el.value.trim() === "" ? null : Number(el.value);
    if (el.type === "number" || el.type === "range" || d.num !== undefined) return Number(el.value) || 0;
    return el.value;
  }

  function wireFields() {
    document.querySelectorAll("[data-path]").forEach((el) => {
      const evt = el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(evt, () => {
        setPath(state, el.dataset.path, readField(el));
        document.querySelectorAll('[data-path="' + el.dataset.path + '"]').forEach((o) => { if (o !== el) fillField(o); });
        if (el.id === "differentiateChk") $("postRatesRow").style.display = el.checked ? "grid" : "none";
        if (el.dataset.path === "pro.cvm") renderCards("memos");
        renderAll(); scheduleSave();
      });
      if (el.dataset.money !== undefined || el.dataset.pct !== undefined) el.addEventListener("blur", () => fillField(el));
    });
  }
  function fillAll() {
    document.querySelectorAll("[data-path]").forEach(fillField);
    $("postRatesRow").style.display = state.rates.differentiate ? "grid" : "none";
  }

  /* ================= linhas dinâmicas (rendas, extras, eventos) ================= */
  const ROW_UI = {
    retIncome: {
      box: "retIncomeTable", add: "addIncomeRow", empty: "Nenhuma renda cadastrada (INSS, previdência, aluguel…).",
      fields: [{ k: "ageFrom", l: "A partir da idade", t: "int" }, { k: "value", l: "Valor mensal (R$)", t: "money" }],
      make: () => ({ ageFrom: state.profile.retireAge, value: 0, label: "INSS" })
    },
    extraMonthly: {
      box: "extraMonthlyTable", add: "addMonthlyRow", empty: "Nenhum aporte/retirada mensal extra.",
      fields: [{ k: "ageFrom", l: "Idade inicial", t: "int" }, { k: "ageTo", l: "Idade final", t: "int" }, { k: "value", l: "Valor mensal (R$)", t: "money" }],
      make: () => ({ ageFrom: state.profile.retireAge, ageTo: state.profile.horizonAge, value: 0, label: "" })
    },
    extraAnnual: {
      box: "extraAnnualTable", add: "addAnnualRow", empty: "Nenhum evento anual ou único.",
      fields: [{ k: "age", l: "Idade", t: "int" }, { k: "ageTo", l: "Até idade (opc.)", t: "intOpt" }, { k: "value", l: "Valor (R$)", t: "money" }],
      make: () => ({ age: state.profile.retireAge, ageTo: null, value: 0, label: "" })
    }
  };

  function renderRows(name) {
    const cfg = ROW_UI[name], box = $(cfg.box);
    box.innerHTML = "";
    if (!state[name].length) { const e = document.createElement("div"); e.className = "rt-empty"; e.textContent = cfg.empty; box.appendChild(e); }
    state[name].forEach((row) => {
      const div = document.createElement("div");
      div.className = "rt-row";
      div.style.gridTemplateColumns = "repeat(" + cfg.fields.length + ", 1fr) auto";
      div.innerHTML = cfg.fields.map((f) => '<div class="mini"><label>' + esc(f.l) + '</label><input type="' + (f.t === "money" ? "text" : "number") + '" ' + (f.t === "money" ? 'inputmode="decimal" ' : "") + 'data-field="' + f.k + '" value="' + esc(f.t === "money" ? moneyField(row[f.k]) : row[f.k] == null ? "" : row[f.k]) + '"></div>').join("") +
        '<button class="rt-remove" type="button" title="Remover" aria-label="Remover">×</button>' +
        '<div class="mini label-line"><label>Descrição (opcional)</label><input type="text" maxlength="80" data-field="label" value="' + esc(row.label) + '"></div>';
      div.querySelectorAll("[data-field]").forEach((inp) => {
        const f = cfg.fields.find((x) => x.k === inp.dataset.field);
        inp.addEventListener("input", () => {
          const k = inp.dataset.field;
          if (!f) row[k] = inp.value.slice(0, 80);
          else if (f.t === "money") row[k] = Engine.parseLocaleNumber(inp.value);
          else if (f.t === "intOpt") row[k] = inp.value === "" ? null : Number(inp.value);
          else row[k] = Number(inp.value) || 0;
          renderAll(); scheduleSave();
        });
        if (f && f.t === "money") inp.addEventListener("blur", () => { inp.value = moneyField(row[f.k]); });
      });
      div.querySelector(".rt-remove").addEventListener("click", () => {
        state[name] = state[name].filter((r) => r.id !== row.id);
        renderRows(name); renderAll(); scheduleSave();
      });
      box.appendChild(div);
    });
  }
  Object.keys(ROW_UI).forEach((name) => {
    $(ROW_UI[name].add).addEventListener("click", () => { state[name].push(Object.assign({ id: rowSeq++ }, ROW_UI[name].make())); renderRows(name); renderAll(); scheduleSave(); });
  });

  /* ================= Fase 1: listas editáveis (balanço, fluxo, ações, memorandos) ================= */
  const L_LIQ = [["imediata", "Imediata"], ["curta", "Curta (até 90 dias)"], ["longa", "Longa (carência)"], ["iliquida", "Ilíquida"]];
  const L_PURPOSE = [["reserva", "Reserva"], ["aposentadoria", "Aposentadoria"], ["objetivos", "Outros objetivos"], ["uso", "Bem de uso"], ["negocio", "Negócio"], ["outro", "Outro"]];
  const L_QUALITY = [["confirmada", "Confirmada"], ["declarada", "Declarada"], ["estimada", "Estimada"], ["pendente", "Pendente"]];
  const L_KIND = [["receita", "Receita"], ["despesa", "Despesa"]];
  const L_FREQ = [["mensal", "Mensal"], ["trimestral", "Trimestral"], ["semestral", "Semestral"], ["anual", "Anual"]];
  const L_NATURE = [["recorrente", "Recorrente"], ["sazonal", "Sazonal"], ["extraordinaria", "Extraordinária"]];
  const L_CONTROL = [["contratual", "Contratual"], ["essencial", "Ess. variável"], ["discricionaria", "Discricionária"]];
  const L_PRIORITY = [["critica", "Crítica"], ["alta", "Alta"], ["media", "Média"], ["baixa", "Baixa"]];
  const L_OWNER = [["cliente", "Cliente"], ["planejador", "Planejador"], ["especialista", "Especialista externo"]];
  const L_STATUS = [["nao_iniciada", "Não iniciada"], ["em_curso", "Em curso"], ["bloqueada", "Bloqueada"], ["concluida", "Concluída"], ["cancelada", "Cancelada"]];
  const closedStatus = (st) => st === "concluida" || st === "cancelada";
  const L_FRAME = [["planejamento", "Planejamento (sem valores mobiliários)"], ["valores_mobiliarios", "Envolve valores mobiliários"]];
  const L_GKIND = [["educacao", "Educação"], ["imovel", "Imóvel"], ["veiculo", "Veículo"], ["viagem", "Viagem"], ["familia", "Família"], ["negocio", "Negócio"], ["saude", "Saúde"], ["outro", "Outro"]];
  const L_GPRIO = [["essencial", "Essencial"], ["importante", "Importante"], ["desejo", "Desejo"]];
  const L_TAXKIND = [["pgbl", "PGBL"], ["vgbl", "VGBL"], ["tributavel", "Investimento tributável"], ["isento", "Isento de IR"]];
  const L_REGIME = [["regressivo", "Regressivo"], ["progressivo", "Progressivo"]];
  const L_CKIND = [["aporte", "Aporte"], ["reserva", "Reserva"], ["divida", "Dívida"], ["meta", "Meta"], ["protecao", "Proteção"], ["sucessao", "Sucessão"], ["tributario", "Tributário"], ["dados", "Dados e documentos"], ["comportamento", "Comportamento"], ["outro", "Outro"]];
  const L_CFREQ = [["mensal", "Por mês"], ["anual", "Por ano"], ["unico", "Valor único"], ["na", "Sem valor"]];
  const label = (list, k) => { const f = list.find((x) => x[0] === k); return f ? f[1] : k; };
  const todayISO = () => new Date().toLocaleDateString("sv-SE");

  const CARD_UI = {
    brackets: {
      path: "succ.brackets", box: "succBracketRows", add: "addBracket", empty: "Nenhuma faixa: enquanto estiver vazio, vale a alíquota única.", table: true,
      make: () => ({ upTo: 0, rate: 0 }), fields: [{ k: "upTo", l: "Até (R$)", t: "money" }, { k: "rate", l: "Alíquota %", t: "pct", w: 130 }]
    },
    bsAssets: {
      path: "diag.bsAssets", box: "bsAssetsRows", add: "addBsAsset", empty: "Nenhum ativo cadastrado.", table: true,
      make: () => ({ label: "", value: 0, liq: "longa", purpose: "aposentadoria", quality: "declarada" }),
      fields: [{ k: "label", l: "Descrição", t: "text" }, { k: "value", l: "Valor (R$)", t: "money", w: 124 }, { k: "liq", l: "Liquidez", t: "select", opts: L_LIQ, w: 136 }, { k: "purpose", l: "Finalidade", t: "select", opts: L_PURPOSE, w: 138 }, { k: "quality", l: "Dado", t: "select", opts: L_QUALITY, w: 112 }]
    },
    bsLiabilities: {
      path: "diag.bsLiabilities", box: "bsLiabRows", add: "addBsLiab", empty: "Nenhuma dívida cadastrada.", table: true,
      make: () => ({ label: "", balance: 0, cet: 0, payment: 0, months: 0, quality: "declarada" }),
      fields: [{ k: "label", l: "Descrição", t: "text" }, { k: "balance", l: "Saldo (R$)", t: "money", w: 116 }, { k: "cet", l: "CET % a.a.", t: "pct", w: 84 }, { k: "payment", l: "Prestação (R$)", t: "money", w: 112 }, { k: "months", l: "Meses", t: "int", w: 72 }, { k: "quality", l: "Dado", t: "select", opts: L_QUALITY, w: 112 }]
    },
    flow: {
      path: "diag.flow", box: "flowRows", add: "addFlow", empty: "Nenhum item de fluxo cadastrado.", table: true,
      make: () => ({ label: "", kind: "despesa", value: 0, freq: "mensal", nature: "recorrente", control: "essencial", quality: "declarada" }),
      fields: [{ k: "label", l: "Descrição", t: "text" }, { k: "kind", l: "Tipo", t: "select", opts: L_KIND, w: 86 }, { k: "value", l: "Valor (R$)", t: "money", w: 100 }, { k: "freq", l: "Periodic.", t: "select", opts: L_FREQ, w: 100 }, { k: "nature", l: "Natureza", t: "select", opts: L_NATURE, w: 120 }, { k: "control", l: "Controle", t: "select", opts: L_CONTROL, w: 120 }, { k: "quality", l: "Dado", t: "select", opts: L_QUALITY, w: 112 }]
    },
    goals: {
      path: "goals", box: "goalRows", add: "addGoal", empty: "Nenhuma meta cadastrada.", table: true,
      make: () => ({ label: "", kind: "outro", amount: 0, year: new Date().getFullYear() + 3, priority: "importante", saved: 0, rate: null }),
      beforeRemove: (row) => { if (!activeFor(row.id)) return true; goalDel.goalId = row.id; goalDel.choice = "aposentadoria"; renderGoalDecisionBox(); const b = $("goalDecisionBox"); if (b.scrollIntoView) b.scrollIntoView({ block: "nearest" }); return false; },
      fields: [{ k: "label", l: "Meta", t: "text" }, { k: "kind", l: "Tipo", t: "select", opts: L_GKIND, w: 106 }, { k: "amount", l: "Valor (R$)", t: "money", w: 108 }, { k: "year", l: "Ano", t: "int", w: 68 }, { k: "priority", l: "Prioridade", t: "select", opts: L_GPRIO, w: 108 }, { k: "saved", l: "Reservado (R$)", t: "money", w: 108 }, { k: "rate", l: "Retorno %", t: "pctOpt", w: 80 }]
    },
    phaseRows: {
      path: "phaseRows", box: "phaseRows", add: "addPhase", empty: "Nenhuma fase cadastrada.", table: true,
      make: () => ({ ageFrom: state.profile.retireAge + 10, pct: 85, health: 0, label: "" }),
      fields: [{ k: "label", l: "Fase", t: "text" }, { k: "ageFrom", l: "A partir da idade", t: "int", w: 96 }, { k: "pct", l: "% do gasto desejado", t: "pct", w: 108 }, { k: "health", l: "Saúde extra (R$/mês)", t: "money", w: 120 }]
    },
    taxRows: {
      path: "taxRows", box: "taxRows", add: "addTax", empty: "Nenhuma linha cadastrada. Use “Preencher a partir do Diagnóstico” ou adicione manualmente.", table: true,
      make: () => ({ label: "", kind: "tributavel", value: 0, gainPct: 50, regime: "regressivo", years: 10, monthly: 0 }),
      fields: [{ k: "label", l: "Descrição", t: "text" }, { k: "kind", l: "Tipo", t: "select", opts: L_TAXKIND, w: 140 }, { k: "value", l: "Valor (R$)", t: "money", w: 108 }, { k: "gainPct", l: "% ganho", t: "pct", w: 72 }, { k: "regime", l: "Regime", t: "select", opts: L_REGIME, w: 108 }, { k: "years", l: "Anos", t: "int", w: 60 }, { k: "monthly", l: "Saque/mês (prog.)", t: "money", w: 112 }]
    },
    commitments: {
      path: "commitments", box: "commitRows", add: "addCommit", empty: "Nenhum compromisso ainda. Use “Sugerir a partir do plano” para começar.",
      make: () => ({ text: "", kind: "outro", value: 0, freq: "na", due: "", owner: "cliente", include: true, source: "" }),
      fields: [{ k: "text", l: "Compromisso", t: "textarea", span: 9, max: 300 }, { k: "include", l: "Entra no documento", t: "bool", span: 3, rerender: true }, { k: "kind", l: "Tipo", t: "select", opts: L_CKIND, span: 3 }, { k: "value", l: "Valor (R$)", t: "money", span: 3 }, { k: "freq", l: "Periodicidade", t: "select", opts: L_CFREQ, span: 2 }, { k: "due", l: "Prazo", t: "date", span: 2 }, { k: "owner", l: "Responsável", t: "select", opts: L_OWNER, span: 2 }, { k: "review", l: "Revisão", t: "date", span: 3 }],
      cls: (r) => (r.include ? "" : "off") + (/^redirect/.test(r.source || "") ? " redir" : ""),
      extra: (r) => (/^redirect/.test(r.source || "") ? '<div class="extra" style="color:var(--ink-muted)">Ligado a uma decisão de redirecionamento: prazo, responsável e revisão mudam na tela <b>Meta com o aporte</b> (revisão), e o registro anterior fica em Versões.</div>' : /^encerrada:/.test(r.source || "") ? '<div class="extra" style="color:var(--ink-muted)">Decisão encerrada; mantido como histórico.</div>' : "")
    },
    actions: {
      path: "actions", box: "actionRows", add: "addAction", empty: "Nenhuma ação no plano. Use as sugestões acima ou adicione a primeira.",
      make: () => ({ title: "", priority: "media", owner: "cliente", dep: "", due: "", cost: "", evidence: "", status: "nao_iniciada", next: "", source: "" }),
      fields: [{ k: "title", l: "Ação", t: "text", span: 5, max: 160 }, { k: "priority", l: "Prioridade", t: "select", opts: L_PRIORITY, span: 2 }, { k: "owner", l: "Responsável", t: "select", opts: L_OWNER, span: 2 }, { k: "due", l: "Prazo", t: "date", span: 3 }, { k: "status", l: "Status", t: "select", opts: L_STATUS, span: 3 }, { k: "next", l: "Próximo passo", t: "text", span: 9, max: 400 }, { k: "dep", l: "Dependência", t: "text", span: 4, max: 300 }, { k: "cost", l: "Custo", t: "text", span: 3, max: 200 }, { k: "evidence", l: "Evidência (documento, extrato, protocolo)", t: "textarea", span: 5, max: 2000 }],
      cls: (r) => (closedStatus(r.status) ? "done" : r.due && r.due < todayISO() ? "overdue" : ""),
      extra: (r) => (!closedStatus(r.status) && r.due && r.due < todayISO() ? '<div class="extra" style="color:var(--status-critical);font-weight:600">Prazo vencido.</div>' : "")
    },
    memos: {
      path: "memos", box: "memoRows", add: "addMemo", empty: "Nenhum memorando registrado.",
      make: () => ({ title: "", frame: "planejamento", problem: "", evidence: "", alternatives: "", chosen: "", assumptions: "", risks: "", inaction: "", owner: "", review: "", actionId: 0 }),
      fields: [{ k: "title", l: "Decisão", t: "text", span: 8, max: 160 }, { k: "frame", l: "Enquadramento", t: "select", opts: L_FRAME, span: 4, rerender: true }, { k: "problem", l: "Qual problema resolve?", t: "textarea", span: 12 }, { k: "evidence", l: "Que evidência sustenta o diagnóstico?", t: "textarea", span: 12 }, { k: "alternatives", l: "Alternativas avaliadas", t: "textarea", span: 12 }, { k: "chosen", l: "Alternativa escolhida e por quê", t: "textarea", span: 12 }, { k: "assumptions", l: "Premissas críticas", t: "textarea", span: 12 }, { k: "risks", l: "Riscos, custos, impostos e conflitos", t: "textarea", span: 12 }, { k: "inaction", l: "O que acontece se nada for feito?", t: "textarea", span: 12 }, { k: "owner", l: "Quem implementa e como será verificado", t: "text", span: 6, max: 300 }, { k: "review", l: "Quando será revisada", t: "text", span: 6, max: 200 }],
      extra: (r) => {
        if (r.frame !== "valores_mobiliarios") return "";
        return state.pro.cvm === "assessor"
          ? '<div class="extra banner warn" style="margin:0"><b>Envolve valores mobiliários.</b> Como assessor, a recomendação segue a política de suitability do intermediário' + (state.pro.intermediary ? " (" + esc(state.pro.intermediary) + ")" : "") + '. Registre perfil, custos e conflitos.</div>'
          : state.pro.cvm === "sim"
          ? '<div class="extra banner warn" style="margin:0"><b>Envolve valores mobiliários.</b> Registre suitability, custos, conflitos e as regras aplicáveis à sua autorização de consultor.</div>'
          : '<div class="extra banner err" style="margin:0"><b>Atenção:</b> seu perfil indica que você <b>não possui</b> habilitação na CVM (consultor ou assessor). Recomendação individualizada de valores mobiliários não deve ser feita neste memorando. Reescreva como planejamento ou encaminhe a um profissional autorizado.</div>';
      }
    }
  };

  function inputHTML(f, row) {
    const v = row[f.k], k = f.k, aria = ' aria-label="' + esc(f.l) + '"';
    if (f.t === "select") return '<select data-field="' + k + '"' + aria + ">" + f.opts.map((o) => '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>").join("") + "</select>";
    if (f.t === "textarea") return '<textarea data-field="' + k + '"' + aria + ' maxlength="' + (f.max || 2000) + '">' + esc(v) + "</textarea>";
    if (f.t === "money") return '<input type="text" inputmode="decimal" data-field="' + k + '"' + aria + ' style="text-align:right" value="' + esc(moneyField(v)) + '">';
    if (f.t === "pct") return '<input type="text" inputmode="decimal" data-field="' + k + '"' + aria + ' style="text-align:right" value="' + esc(pctField(v)) + '">';
    if (f.t === "pctOpt") return '<input type="text" inputmode="decimal" data-field="' + k + '"' + aria + ' style="text-align:right" placeholder="padrão" value="' + esc(v == null ? "" : pctField(v)) + '">';
    if (f.t === "int") return '<input type="number" data-field="' + k + '"' + aria + ' style="text-align:right" value="' + esc(v == null ? "" : v) + '">';
    if (f.t === "bool") return '<label class="switch-row" style="padding:6px 0"><input type="checkbox" data-field="' + k + '"' + aria + (v ? " checked" : "") + "><span>" + (v ? "Incluído" : "Fora do documento") + "</span></label>";
    if (f.t === "date") return '<input type="date" data-field="' + k + '"' + aria + ' value="' + esc(v || "") + '">';
    return '<input type="text" maxlength="' + (f.max || 160) + '" data-field="' + k + '"' + aria + ' value="' + esc(v) + '" autocomplete="off">';
  }
  const fieldHTML = (f, row) => '<div class="mini" style="grid-column:span ' + (f.span || 12) + '"><label>' + esc(f.l) + "</label>" + inputHTML(f, row) + "</div>";

  function wireRow(el, cfg, name, row) {
    el.querySelectorAll("[data-field]").forEach((inp) => {
      const f = cfg.fields.find((x) => x.k === inp.dataset.field);
      inp.addEventListener(inp.tagName === "SELECT" || inp.type === "date" || inp.type === "checkbox" ? "change" : "input", () => {
        let v = inp.value;
        if (f.t === "bool") v = inp.checked;
        else if (f.t === "money") v = Engine.parseLocaleNumber(inp.value);
        else if (f.t === "pct") v = Engine.parseLocaleNumber(inp.value, true);
        else if (f.t === "pctOpt") v = inp.value.trim() === "" ? null : Engine.parseLocaleNumber(inp.value, true);
        else if (f.t === "int") v = Number(inp.value) || 0;
        row[f.k] = v;
        if (f.rerender || f.k === "status" || f.k === "due") renderCards(name);
        renderAll(); scheduleSave();
      });
      if (f.t === "money") inp.addEventListener("blur", () => { inp.value = moneyField(row[f.k]); });
      if (f.t === "pct") inp.addEventListener("blur", () => { inp.value = pctField(row[f.k]); });
      if (f.t === "pctOpt") inp.addEventListener("blur", () => { inp.value = row[f.k] == null ? "" : pctField(row[f.k]); });
    });
    el.querySelector(".rm").addEventListener("click", () => { if (cfg.beforeRemove && cfg.beforeRemove(row) === false) return; setPath(state, cfg.path, getPath(state, cfg.path).filter((r) => r.id !== row.id)); renderCards(name); renderAll(); scheduleSave(); });
  }

  function renderCards(name) {
    const cfg = CARD_UI[name], box = $(cfg.box), list = getPath(state, cfg.path);
    box.innerHTML = "";
    if (!list.length) { const e = document.createElement("div"); e.className = "erow-empty"; e.textContent = cfg.empty; box.appendChild(e); return; }
    if (cfg.table) {
      const wrap = document.createElement("div"); wrap.className = "table-scroll";
      wrap.innerHTML = '<table class="etable"><thead><tr>' + cfg.fields.map((f) => "<th" + (f.w ? ' style="width:' + f.w + 'px"' : "") + ">" + esc(f.l) + "</th>").join("") + '<th style="width:34px"></th></tr></thead><tbody></tbody></table>';
      const tb = wrap.querySelector("tbody");
      list.forEach((row) => {
        const tr = document.createElement("tr");
        tr.innerHTML = cfg.fields.map((f) => "<td>" + inputHTML(f, row) + "</td>").join("") + '<td><button class="rm" type="button" title="Remover" aria-label="Remover">×</button></td>';
        wireRow(tr, cfg, name, row); tb.appendChild(tr);
      });
      box.appendChild(wrap); return;
    }
    list.forEach((row) => {
      const div = document.createElement("div");
      div.className = "erow" + (cfg.cls && cfg.cls(row) ? " " + cfg.cls(row) : "");
      div.innerHTML = cfg.fields.map((f) => fieldHTML(f, row)).join("") + '<button class="rm" type="button" title="Remover" aria-label="Remover">×</button>' + (cfg.extra ? cfg.extra(row) : "");
      wireRow(div, cfg, name, row); box.appendChild(div);
    });
  }
  function addCard(name, extra) {
    const cfg = CARD_UI[name];
    getPath(state, cfg.path).push(Object.assign({ id: rowSeq++ }, cfg.make(), extra || {}));
    renderCards(name); renderAll(); scheduleSave();
  }
  Object.keys(CARD_UI).forEach((name) => { $(CARD_UI[name].add).addEventListener("click", () => addCard(name)); });

  /* ================= blocos reutilizáveis ================= */
  const tileHTML = (lab, value, sub, cls) => '<div class="stat-tile"><div class="tile-head"><div class="label">' + lab + '</div></div><div class="value ' + (cls || "") + '">' + value + '</div><div class="sub">' + sub + "</div></div>";
  function stackBar(items) {
    const tot = items.reduce((t, i) => t + Math.max(0, i.value), 0) || 1;
    return '<div class="stack">' + items.map((i) => '<span title="' + esc(i.label) + ": " + money(i.value) + '" style="width:' + Math.max(0, i.value) / tot * 100 + "%;background:" + i.color + '"></span>').join("") + '</div><div class="stack-legend">' + items.map((i) => '<span class="li"><span class="sw" style="background:' + i.color + '"></span>' + esc(i.label) + ' <b style="color:var(--ink)">' + money(i.value) + "</b></span>").join("") + "</div>";
  }
  const fmtD = (v, d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

  function renderDisclaimers() {
    const d = Planning.disclaimer(state);
    const html = '<div class="disclaimer"><b>Aviso.</b> ' + d.lines.map(esc).join(" ") + (d.filled ? "" : '<div class="banner warn no-pdf" style="margin:8px 0 0">Identificação incompleta: preencha em <b>Abertura → Profissional e escopo</b>.</div>') + "</div>";
    document.querySelectorAll(".disclaimer-slot").forEach((el) => { el.innerHTML = html; });
  }

  /* ================= Aposentadoria: qualidade dos dados e estresses ================= */
  function renderQualityBanner() {
    const c = Planning.quality(state).critical;
    let html = "";
    if (c.pending.length) html += '<div class="banner warn"><b>Dados críticos pendentes:</b> ' + esc(c.pending.join(", ")) + ". Os resultados abaixo dependem da confirmação.</div>";
    html += '<div class="banner info"><b>Qualidade dos dados críticos:</b> ' + c.confirmed + " de " + c.total + " confirmados" + (c.estimated.length ? "; estimados: " + esc(c.estimated.join(", ")) : "") + ". Detalhes na aba Diagnóstico.</div>";
    $("qualityBanner").innerHTML = html;
  }

  function stressText(p) {
    const sg = (v) => (v > 0 ? "+" : "−") + fmtNum1.format(Math.abs(v));
    const parts = [];
    if (p.dRet) parts.push("retorno real " + sg(p.dRet) + " p.p.");
    if (p.dAporte) parts.push("aporte " + sg(p.dAporte) + "%");
    if (p.dGasto) parts.push("gasto desejado " + sg(p.dGasto) + "%");
    if (p.shock) parts.push("queda de " + fmtNum1.format(p.shock) + "% no patrimônio ao aposentar");
    if (p.custo) parts.push("custo extraordinário de " + money(p.custo) + " aos " + p.custoIdade + " anos");
    if (p.dHor) parts.push("horizonte " + (p.dHor > 0 ? "+" : "−") + Math.abs(p.dHor) + " anos");
    return parts.length ? parts.join("; ") : "Premissas informadas";
  }
  const STRESS_ROWS = [["base", "Base", "O plano fecha nas premissas principais?"], ["cons", "Conservador", "Quanto precisa mudar para permanecer viável?"], ["crise", "Crise inicial", "O gasto e a liquidez aguentam um mau começo?"], ["long", "Longevidade", "A renda dura até uma idade avançada?"], ["flex", "Flexível", "Qual ajuste evita a ruptura?"]];
  const ZERO_STRESS = { dRet: 0, dAporte: 0, dGasto: 0, shock: 0, custo: 0, custoIdade: 70, dHor: 0 };
  function renderStress() {
    const rows = STRESS_ROWS.map(([k, name, q]) => {
      const p = k === "base" ? ZERO_STRESS : state.stress[k], r = Engine.stress(state, p);
      const cov = r.coverage == null ? "—" : Math.round(r.coverage * 100) + "%", w = r.coverage == null ? 0 : Math.min(100, r.coverage * 100) * 0.4;
      const bg = r.coverage == null || r.coverage >= 1 ? "" : r.coverage >= 0.8 ? "background:var(--status-warning);" : "background:var(--status-critical);";
      return '<tr class="' + (k === "base" ? "base" : "") + '"><td class="wrap"><b>' + name + '</b></td><td class="wrap">' + esc(stressText(p)) + '</td><td><div class="cell-bar"><span class="sbar" style="' + bg + "width:" + w + 'px"></span>' + cov + "</div></td>" +
        "<td>" + (r.exhaustAge == null ? "Não esgota até " + r.horizon : r.exhaustAge + " anos") + "</td><td>" + (isFinite(r.X) ? money(r.X) + "/mês" : "Inviável") + "</td><td>" + (r.cut == null ? "—" : r.cut > 0 ? pct1(r.cut * 100) : "Nenhum") + '</td><td class="wrap">' + q + "</td></tr>";
    }).join("");
    $("stressSection").innerHTML = "<h4>Testes de estresse determinísticos</h4>" +
      '<p class="lead">Cada linha altera <b>uma coisa de cada vez</b> no plano atual, na estratégia de consumir a reserva. A cobertura diz quanto do padrão de vida desejado o patrimônio sustenta; o corte de gasto é o ajuste que fecharia o plano naquele cenário. Os parâmetros são ilustrativos e editáveis (lateral, “Cenários de estresse”).</p>' +
      '<div class="table-scroll"><table class="sens"><thead><tr><th class="wrap">Cenário</th><th class="wrap">O que muda</th><th>Cobertura</th><th>Reserva se esgota</th><th>Aporte adicional</th><th>Corte de gasto p/ fechar</th><th class="wrap">Pergunta respondida</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<div class="ledger-note">Não é uma simulação probabilística: mostra caminhos específicos e transparentes. Retorno constante; ' + (state.retTax.on ? 'IR efetivo sobre os saques conforme a seção “IR sobre o resgate”.' : 'sem tributação sobre resgates.') + '</div>';
  }

  /* ================= ABA · DIAGNÓSTICO ================= */
  function indCardHTML(i) {
    const chip = { ok: ["good", "Dentro da faixa", "status-good"], warn: ["warning", "Atenção", "status-warning"], crit: ["critical", "Fora da faixa", "status-critical"], na: ["neutral", "Sem dado", "ink-muted"] }[i.status];
    const val = i.value == null ? "—" : fmtD(i.value, i.dec);
    const scale = Math.max(i.target * 1.6, (i.value || 0) * 1.05, 1e-9), fill = i.value == null ? 0 : Math.min(100, Math.max(0, i.value) / scale * 100), tick = Math.min(100, i.target / scale * 100);
    return '<div class="ind-card"><div class="ih"><span>' + esc(i.label) + '</span><span class="badge ' + chip[0] + '">' + chip[1] + "</span></div>" +
      '<div class="iv">' + val + "<small>" + (i.unit === "%" ? "%" : "meses") + "</small></div>" +
      '<div class="ind-track"><div class="ind-fill" style="width:' + fill + "%;background:var(--" + chip[2] + ')"></div><div class="ind-tick" style="left:' + tick + '%"></div></div>' +
      '<div class="ind-meta">' + (i.dir === "min" ? "Faixa de atenção: ≥ " : "Faixa de atenção: ≤ ") + fmtD(i.target, i.dec === 0 ? 0 : 1) + (i.unit === "%" ? "%" : " meses") + (i.detail && i.status !== "ok" ? " · maior linha: " + esc(i.detail) : "") + "</div>" +
      "<details><summary>Como ler</summary><div style=\"margin-top:4px\"><b>" + esc(i.formula) + "</b>. " + esc(i.read) + "</div></details></div>";
  }

  function renderSync(bs, fl) {
    const patch = Planning.syncPatch(state);
    const cur = { liquid: state.assets.liquid, illiquid: state.assets.illiquid, debts: state.assets.debts, income: state.cashflow.income, expense: state.cashflow.expense };
    const empty = !state.diag.bsAssets.length && !state.diag.bsLiabilities.length && !state.diag.flow.length;
    const rows = [["liquid", "Recursos financeiros (capital da aposentadoria)"], ["illiquid", "Patrimônio imobilizado"], ["debts", "Dívidas"], ["income", "Receita mensal recorrente"], ["expense", "Despesa mensal (inclui prestações)"]];
    $("syncBox").innerHTML = '<div class="table-scroll" style="margin-top:8px"><table class="cmp"><thead><tr><th>Campo</th><th>No diagnóstico</th><th>Hoje na Aposentadoria</th><th>Diferença</th></tr></thead><tbody>' +
      rows.map(([k, l]) => { const d = patch[k] - cur[k]; return "<tr><td>" + l + "</td><td>" + money(patch[k]) + "</td><td>" + money(cur[k]) + "</td><td>" + (Math.abs(d) < 0.5 ? "—" : (d > 0 ? "+" : "−") + money(Math.abs(d))) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
      '<div class="actions" style="margin-top:12px"><button class="btn" id="btnSync" type="button"' + (empty ? " disabled" : "") + '>Usar na Aposentadoria</button><span class="toast" id="syncToast">' + (empty ? "Cadastre ao menos um item para sincronizar." : "") + "</span></div>";
    if (!empty) armed($("btnSync"), "Clique de novo: substituir os campos", () => {
      state.assets.liquid = patch.liquid; state.assets.illiquid = patch.illiquid; state.assets.debts = patch.debts; state.cashflow.income = patch.income; state.cashflow.expense = patch.expense;
      fillAll(); renderAll(); saveNow(); $("syncToast").textContent = "Dados levados para a aba Aposentadoria.";
    });
  }

  function renderDiag() {
    const bs = Planning.balanco(state), fl = Planning.fluxo(state, bs), rs = Planning.reserva(state, fl, bs);
    const v = Engine.validate(state), an = v.errors.length ? null : Engine.analyze(state, 0);
    const ind = Planning.indicadores(state, bs, fl, rs, an), q = Planning.quality(state);
    const s1 = cssVar("--series-1"), s2 = cssVar("--series-2"), s3 = cssVar("--series-3"), grey = cssVar("--grey-line");
    $("diagBanner").innerHTML = (q.critical.pending.length || q.rows.pending.length) ? '<div class="banner warn"><b>Há dados pendentes:</b> ' + esc(q.critical.pending.concat(q.rows.pending).join(", ")) + ". Confirme antes de apresentar o diagnóstico.</div>" : "";

    $("diagKpis").innerHTML =
      tileHTML("Patrimônio líquido", money(bs.net), "Ativos " + money(bs.totalAssets) + " · passivos " + money(bs.totalLiab)) +
      tileHTML("Patrimônio financeiro", money(bs.financial), "Para a aposentadoria: " + money(bs.retirementFin)) +
      tileHTML("Superávit sustentável", money(fl.surplus) + "/mês", fl.incomeRec > 0 ? pct1(fl.surplus / fl.incomeRec * 100) + " da renda recorrente" : "Sem renda recorrente", fl.surplus < 0 ? "neg" : "") +
      tileHTML("Meses de liquidez", rs.monthsHave == null ? "—" : fmtD(rs.monthsHave, 1), "Alvo: " + fmtD(rs.months, 1) + " meses");

    const purposeNames = { reserva: "Reserva", aposentadoria: "Aposentadoria", objetivos: "Outros objetivos", uso: "Bens de uso", negocio: "Negócio", outro: "Outro" };
    const purposeItems = Object.keys(bs.byPurpose).filter((k) => bs.byPurpose[k] > 0).map((k) => ({ label: purposeNames[k], value: bs.byPurpose[k], color: s1 }));
    $("bsResult").innerHTML =
      '<div class="kpi-row" style="margin-bottom:14px">' + tileHTML("Patrimônio líquido", money(bs.net), "Ativos − passivos") + tileHTML("Patrimônio financeiro", money(bs.financial), "Exclui bens ilíquidos") + tileHTML("Líquido disponível", money(bs.available), "Liquidez imediata e curta − dívidas dos próximos 12 meses") + tileHTML("Para a aposentadoria", money(bs.retirementFin), "Ativos financeiros com essa finalidade") + "</div>" +
      '<div class="two-col"><div class="panel"><h3>Por liquidez</h3>' + stackBar([{ label: "Imediata", value: bs.byLiq.imediata, color: s1 }, { label: "Curta", value: bs.byLiq.curta, color: s3 }, { label: "Longa", value: bs.byLiq.longa, color: s2 }, { label: "Ilíquida", value: bs.byLiq.iliquida, color: grey }]) + "</div>" +
      '<div class="panel"><h3>Por finalidade</h3>' + (purposeItems.length ? miniBarPanelHTML("", purposeItems) : '<div class="empty-note">Sem ativos cadastrados.</div>') + "</div></div>";

    const share = (x) => (fl.incomeRec > 0 ? " <small>(" + pct1(x / fl.incomeRec * 100) + ")</small>" : "");
    const exec = state.cashflow.executed;
    const gap = fl.surplus - exec;
    const alignMsg = Math.abs(gap) < 1 ? "Aporte e superávit estão alinhados." : gap > 0 ? "Há " + money(gap) + "/mês de superávit que não está direcionado a aporte." : "O aporte realizado supera o superávit em " + money(-gap) + "/mês: confirme a origem do recurso.";
    $("flowResult").innerHTML = '<div class="two-col"><div class="panel"><h3>Fluxo mensal normalizado</h3>' +
      irRow("Receitas recorrentes", money(fl.incomeRec)) + irRow("Despesas contratuais" + share(fl.contractual), money(fl.contractual)) + irRow("Despesas essenciais variáveis" + share(fl.essential), money(fl.essential)) + irRow("Despesas discricionárias" + share(fl.discretionary), money(fl.discretionary)) + irRow("Serviço da dívida" + share(fl.debt), money(fl.debt)) +
      irRow("Superávit sustentável", money(fl.surplus), "total " + (fl.surplus < 0 ? "bad" : "good")) +
      (fl.incomeExtra || fl.expenseExtra ? '<div class="ind-meta" style="margin-top:8px">Fora do superávit (extraordinários): receitas ' + money(fl.incomeExtra) + "/mês, despesas " + money(fl.expenseExtra) + "/mês em média.</div>" : "") + "</div>" +
      '<div class="panel"><h3>Para onde vai a renda</h3>' + stackBar([{ label: "Rígidas (contratuais + dívida)", value: fl.contractual + fl.debt, color: s1 }, { label: "Essenciais variáveis", value: fl.essential, color: s3 }, { label: "Discricionárias", value: fl.discretionary, color: s2 }, { label: "Superávit", value: Math.max(0, fl.surplus), color: grey }]) +
      '<div class="ind-meta" style="margin-top:12px">Parcela rígida: <b>' + (fl.rigidShare == null ? "—" : pct1(fl.rigidShare)) + "</b> da renda. Parcela ajustável: <b>" + (fl.incomeRec > 0 ? pct1(fl.adjustable / fl.incomeRec * 100) : "—") + "</b>.<br>Aporte realizado " + money(exec) + "/mês contra superávit de " + money(fl.surplus) + "/mês. " + alignMsg + "</div></div></div>";

    const RISK_LABEL = { variable: "renda variável", single: "único provedor", dependents: "dependentes", health: "saúde", lowEmploy: "recolocação difícil" };
    const risks = Object.keys(Planning.RESERVE_ADD).filter((k) => state.diag.risk[k]);
    $("monthsHint").textContent = "Em branco: usa o valor calculado (" + fmtD(rs.computedMonths, 1) + " meses).";
    $("reserveResult").innerHTML = '<div class="result-card"><h3>Reserva de contingência</h3>' +
      irRow("Meses calculados <small>(3 de base" + (risks.length ? " + fatores de risco" : "") + ")</small>", fmtD(rs.computedMonths, 1)) + irRow("Meses utilizados" + (state.diag.monthsOverride != null ? " <small>(ajuste manual)</small>" : ""), fmtD(rs.months, 1)) +
      irRow("Despesa essencial mensal <small>(contratual + essencial variável + dívida)</small>", money(fl.essentialMonthly)) + irRow("Reserva-alvo", money(rs.target)) + irRow("Liquidez imediata atual", money(rs.have) + (rs.monthsHave == null ? "" : " <small>(" + fmtD(rs.monthsHave, 1) + " meses)</small>")) +
      (rs.gap > 0 ? irRow("Falta para o alvo", money(rs.gap), "total bad") : irRow("Folga sobre o alvo", money(rs.surplus), "total good")) +
      '<div class="ind-meta" style="margin-top:8px">Fatores de risco considerados: ' + (risks.length ? risks.map((k) => RISK_LABEL[k]).join(", ") : "nenhum") + (state.diag.shocks ? " · choques previsíveis " + money(state.diag.shocks) : "") + ". Os acréscimos de meses são uma heurística deste sistema, não um padrão.</div></div>";

    $("indGrid").innerHTML = ind.map(indCardHTML).join("");

    const rowsTxt = q.rows.total ? q.rows.confirmed + " de " + q.rows.total + " linhas confirmadas (" + Math.round(q.rows.pct) + "%)" : "Nenhuma linha cadastrada";
    $("qualitySummary").innerHTML = '<div class="banner ' + (q.critical.pending.length ? "warn" : "info") + '" style="margin:6px 0 0"><b>' + q.critical.confirmed + " de " + q.critical.total + " dados críticos confirmados</b>" + (q.critical.pct != null ? " (" + Math.round(q.critical.pct) + "%)" : "") + ". Balanço e fluxo: " + rowsTxt + "." +
      (q.critical.estimated.concat(q.rows.estimated).length ? "<br>Estimados: " + esc(q.critical.estimated.concat(q.rows.estimated).join(", ")) + "." : "") + (q.critical.pending.concat(q.rows.pending).length ? "<br>Pendentes: " + esc(q.critical.pending.concat(q.rows.pending).join(", ")) + "." : "") + "</div>";
    renderSync(bs, fl);
  }

  /* ================= ABA · PLANO DE AÇÃO ================= */
  const PRIO_RANK = { critica: 0, alta: 1, media: 2, baixa: 3 };
  const PRIO_BADGE = { critica: "critical", alta: "warning", media: "neutral", baixa: "neutral" };
  function openActionsSorted() {
    return state.actions.filter((a) => !closedStatus(a.status)).sort((a, b) => (PRIO_RANK[a.priority] - PRIO_RANK[b.priority]) || ((a.due || "9999") < (b.due || "9999") ? -1 : (a.due || "9999") > (b.due || "9999") ? 1 : 0) || a.id - b.id);
  }
  function top3HTML(emptyMsg) {
    const sorted = openActionsSorted().slice(0, 3);
    return sorted.length ? '<div class="top3">' + sorted.map((a, i) => '<div class="t"><div class="n">' + (i + 1) + '</div><div><div class="tt">' + esc(a.title || "(sem título)") + '</div><div class="tm">' + label(L_OWNER, a.owner) + " · " + (a.due ? "prazo " + a.due.split("-").reverse().join("/") : "sem prazo") + " · " + label(L_STATUS, a.status) + (a.next ? " · próximo passo: " + esc(a.next) : "") + '</div></div><span class="badge ' + PRIO_BADGE[a.priority] + '">' + label(L_PRIORITY, a.priority) + "</span></div>").join("") + "</div>" : '<div class="empty-note">' + (emptyMsg || "Nenhuma ação aberta. Adicione ações abaixo ou use as sugestões do sistema.") + "</div>";
  }
  function computeSuggestions(c) {
    c = c || Synthesis.context(state);
    const tauEst = state.taxRows.length ? taxOf().tau : null;
    return Planning.suggestions(state, { an: c.an, bs: c.bs, fl: c.fl, rs: c.rs, ind: c.ind, quality: c.q, goals: c.goals, protection: c.prot, succession: c.succ, tauEst, stress: c.crise ? { crise: c.crise } : {} }).filter((x) => !state.actions.some((a) => a.source === x.key));
  }
  function renderPlan() {
    const t = todayISO(), open = state.actions.filter((a) => !closedStatus(a.status));
    const overdue = open.filter((a) => a.due && a.due < t), blocked = open.filter((a) => a.status === "bloqueada"), done = state.actions.filter((a) => a.status === "concluida");
    $("planKpis").innerHTML = tileHTML("Ações abertas", open.length, open.filter((a) => a.status === "em_curso").length + " em curso") + tileHTML("Prazo vencido", overdue.length, "Abertas com prazo anterior a hoje", overdue.length ? "neg" : "") + tileHTML("Bloqueadas", blocked.length, "Dependem de documento, liquidez ou decisão") + tileHTML("Concluídas", done.length, state.actions.length ? Math.round(done.length / state.actions.length * 100) + "% do plano" : "Sem ações cadastradas");
    $("top3").innerHTML = top3HTML();
    const sug = computeSuggestions();
    $("suggestBox").innerHTML = sug.length ? '<div class="sug-box">' + sug.map((s) => '<div class="sug"><div><div class="st">' + esc(s.title) + ' <span class="badge ' + PRIO_BADGE[s.priority] + '">' + label(L_PRIORITY, s.priority) + '</span></div><div class="se">' + esc(s.evidence) + '</div><div class="sn">Próximo passo: ' + esc(s.next) + '</div></div><button class="btn ghost" type="button" data-sug="' + s.key + '">Adicionar ao plano</button></div>').join("") + "</div>" : '<div class="empty-note">Nenhuma sugestão pendente: os indicadores atuais não apontam novas ações, ou as sugestões já foram adicionadas.</div>';
    $("suggestBox").querySelectorAll("[data-sug]").forEach((btn) => btn.addEventListener("click", () => {
      const s = sug.find((x) => x.key === btn.dataset.sug); if (!s) return;
      addCard("actions", { title: s.title, priority: s.priority, owner: s.owner, evidence: s.evidence, next: s.next, source: s.key });
    }));
  }
  $("addMemoRet").addEventListener("click", () => {
    const v = Engine.validate(state);
    if (v.errors.length) { $("memoToast").textContent = "Corrija as premissas da Aposentadoria antes de gerar o rascunho."; return; }
    addCard("memos", Planning.draftRetirementMemo(state));
    $("memoToast").textContent = "Rascunho criado: revise, escolha a alternativa e registre a decisão.";
  });

  /* ================= gráficos (Chart.js) ================= */
  const charts = { donut: null, main: null, ira: null, pgbl: null, goals: null, debt: null, phase: null, mc: null, seq: null };
  function mount(name, canvasId, cfg) {
    if (charts[name]) charts[name].destroy();
    charts[name] = new Chart($(canvasId).getContext("2d"), cfg);
  }
  Chart.register({
    id: "retirementLine",
    afterDatasetsDraw(chart) {
      const o = chart.config.options.plugins.retirementLine; if (!o || !chart.scales.x) return;
      const idx = chart.data.labels.indexOf(o.age); if (idx === -1) return;
      const x = chart.scales.x.getPixelForValue(idx), a = chart.chartArea, c = chart.ctx;
      c.save(); c.strokeStyle = o.color; c.setLineDash([4, 4]); c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, a.top); c.lineTo(x, a.bottom); c.stroke(); c.setLineDash([]);
      c.fillStyle = o.color; c.font = "600 10.5px 'Public Sans', sans-serif"; c.textAlign = "left"; c.fillText(o.label, x + 6, a.bottom - 8); c.restore();
    }
  });
  Chart.register({
    id: "phaseZone",
    beforeDraw(chart) {
      const o = chart.config.options.plugins.phaseZone; if (!o || !chart.scales.x) return;
      const idx = chart.data.labels.indexOf(o.retireAge); if (idx === -1) return;
      const xs = chart.scales.x.getPixelForValue(idx), a = chart.chartArea, c = chart.ctx;
      c.save(); c.fillStyle = o.accColor; c.fillRect(a.left, a.top, xs - a.left, a.bottom - a.top);
      c.fillStyle = o.retColor; c.fillRect(xs, a.top, a.right - xs, a.bottom - a.top); c.restore();
    }
  });
  Chart.register({
    id: "valueLabels",
    afterDatasetsDraw(chart) {
      if (!chart.config.options.plugins.valueLabels) return;
      const c = chart.ctx; c.save(); c.fillStyle = cssVar("--ink"); c.font = "600 11px 'Public Sans', sans-serif"; c.textAlign = "center";
      chart.getDatasetMeta(0).data.forEach((bar, i) => { c.fillText(money(chart.data.datasets[0].data[i]), bar.x, bar.y - 6); });
      c.restore();
    }
  });
  const vGradient = (ctx, area, top) => { if (!area) return top; const g = ctx.createLinearGradient(0, area.top, 0, area.bottom); g.addColorStop(0, top); g.addColorStop(1, "transparent"); return g; };
  const axisStyle = () => ({ ticks: { color: cssVar("--ink-secondary"), font: { size: 10.5 } }, grid: { color: cssVar("--hairline"), drawTicks: false } });

  /* ================= ABA 1 · APOSENTADORIA ================= */
  function renderBanners(v) {
    let html = "";
    if (v.errors.length) html += '<div class="banner err"><b>Corrija antes de continuar:</b><ul>' + v.errors.map((e) => "<li>" + esc(e) + "</li>").join("") + "</ul></div>";
    if (v.warnings.length) html += '<div class="banner warn"><b>Atenção às premissas:</b><ul>' + v.warnings.map((e) => "<li>" + esc(e) + "</li>").join("") + "</ul></div>";
    if (settledMsg) html += '<div class="banner ok" id="settledBannerApos">' + settledMsg + "</div>";
    $("validationBanner").innerHTML = html;
  }

  function covBadge(cov) {
    if (cov == null) return { cls: "", label: "Defina o padrão de vida", color: "ink-muted" };
    if (cov >= 1.1) return { cls: "good", label: "Com folga de segurança", color: "status-good" };
    if (cov >= 1.0) return { cls: "warning", label: "No limite, sem margem", color: "status-warning" };
    if (cov >= 0.8) return { cls: "warning", label: "Abaixo da meta", color: "status-warning" };
    return { cls: "critical", label: "Muito abaixo da meta", color: "status-critical" };
  }
  const iconConsume = '<svg viewBox="0 0 30 22" fill="none"><path d="M2 15 L11 15 L26 4" stroke="var(--series-1)" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="26" cy="4" r="2.3" fill="var(--series-1)"/></svg>';
  const iconPreserve = '<svg viewBox="0 0 30 22" fill="none"><path d="M2 15 L11 9 L26 9" stroke="var(--series-2)" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="26" cy="9" r="2.3" fill="var(--series-2)"/></svg>';

  function strategyCardHTML(title, icon, desc, d, an) {
    const p = state.profile, cov = d.coverage, b = covBadge(cov), infeasible = !isFinite(d.X);
    const pct = cov == null ? "—" : Math.round(cov * 100) + "%";
    const fill = cov == null ? 0 : Math.min(100, cov * 100);
    const illAt = state.assets.illiquid * Math.pow(1 + state.assets.illiquidRealGrowth / 100, p.horizonAge - p.currentAge);
    const fin = Math.max(0, isFinite(d.term) ? d.term : an.termNow);
    let sit;
    if (infeasible) sit = '<span style="color:var(--status-critical)">Inviável com a premissa atual: o retorno real após a aposentadoria é ≤ 0.</span>';
    else if (d.gap > 0) sit = "Mantendo o aporte atual, sem aporte adicional, faltam <b>" + money(d.gap) + "</b> na reserva aos " + p.retireAge + " anos para cobrir a renda desejada.";
    else if (d.surplus > 0) sit = '<span style="color:var(--status-good)">Mantendo o aporte atual, a reserva já cobre a renda desejada, com folga de <b>' + money(d.surplus) + "</b> aos " + p.retireAge + " anos.</span>";
    else sit = "A reserva projetada cobre exatamente a meta.";
    return '<div class="strategy-card">' +
      '<div class="sc-head"><span class="sc-icon">' + icon + '</span><div><div class="sc-title">' + title + '</div><div class="sc-desc">' + desc + "</div></div></div>" +
      "<div>" +
        '<div class="meter-row"><span>Cobertura da renda desejada</span><span class="pct" style="color:var(--' + b.color + ')">' + pct + "</span></div>" +
        '<div class="meter"><div class="track" style="background:var(--surface-2)"></div><div class="fill" style="width:' + fill + "%; background:var(--" + b.color + ')"></div></div>' +
        '<div style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><span class="badge ' + b.cls + '">' + b.label + '</span><span style="font-size:10.5px;color:var(--ink-muted)">Retirada sustentável ÷ desejada. Não é probabilidade.</span></div>' +
      "</div>" +
      '<div class="sc-figures">' +
        '<div class="sc-fig"><div class="flabel">Aporte mensal adicional</div><div class="fvalue">' + (infeasible ? "Inviável" : money(d.X)) + "</div></div>" +
        '<div class="sc-fig"><div class="flabel">Ou aporte único hoje</div><div class="fvalue">' + (infeasible ? "Inviável" : money(d.L)) + "</div></div>" +
        '<div class="sc-fig"><div class="flabel">Reserva necessária aos ' + p.retireAge + '</div><div class="fvalue">' + money(d.reserve) + "</div></div>" +
        '<div class="sc-fig"><div class="flabel">Renda sustentável mantendo o aporte atual (' + money(state.cashflow.executed) + '/mês)</div><div class="fvalue">' + money(d.maxSpend) + "/mês</div></div>" +
        '<div class="sc-fig" style="grid-column:1/-1;"><div class="flabel">Situação mantendo o aporte atual</div><div class="fvalue" style="font-size:12.5px;font-weight:500;color:var(--ink-secondary);">' + sit + "</div></div>" +
      "</div>" +
      '<div class="sc-legacy">Legado estimado aos ' + p.horizonAge + " anos: <b>" + money(illAt + fin) + "</b> (imobilizado " + money(illAt) + " + reserva financeira " + money(fin) + ")</div>" +
    "</div>";
  }

  /* Manter, aumentar ou parar de aportar: a mesma pergunta nas duas estratégias, com a renda sustentável em R$ de hoje. */
  function renderAporteChoices(an) {
    const c = state.cashflow, D = c.desiredWithdrawal, ex = c.executed;
    const stop = JSON.parse(JSON.stringify(state)); stop.cashflow.executed = 0; stop.redirects = [];
    const aStop = Engine.analyze(stop, 0);
    const red = Engine.redirectedNow(state, new Date());
    const cell = (inc) => { const cov = D > 0 ? inc / D : null; return "<b>" + money(inc) + "/mês</b>" + (cov == null ? "" : '<br><small>' + Math.round(cov * 100) + "% da renda desejada</small>"); };
    const up = (d) => !isFinite(d.X) ? "Inviável com estas premissas" : d.X <= 0.5 ? "Não é preciso: o aporte atual já sustenta a renda desejada" : "Aportar <b>" + money(ex + d.X) + "/mês</b> (+" + money(d.X) + ")<br><small>sustenta " + money(D) + "/mês, 100% da renda desejada</small>";
    $("aporteChoices").innerHTML = '<div class="sens-wrap"><h4>O que muda com o seu aporte</h4><p class="lead">Renda mensal sustentável na aposentadoria, em R$ de hoje, para cada decisão sobre o aporte de hoje até os ' + state.profile.retireAge + " anos." + (red > 0 ? " O aporte atual já considera " + money(red) + "/mês destinados a metas, conforme as decisões registradas." : "") + "</p>" +
      '<div class="table-scroll"><table class="sens choices"><thead><tr><th class="l">Escolha</th><th class="l">Consumir a reserva</th><th class="l">Preservar a reserva</th></tr></thead><tbody>' +
      '<tr class="base"><td class="l"><b>Manter o aporte atual</b><br><small>' + money(ex) + "/mês</small></td><td class=\"l\">" + cell(an.consume.maxSpend) + '</td><td class="l">' + cell(an.preserve.maxSpend) + "</td></tr>" +
      '<tr><td class="l"><b>Aumentar o aporte</b><br><small>o necessário para a renda desejada</small></td><td class="l">' + up(an.consume) + '</td><td class="l">' + up(an.preserve) + "</td></tr>" +
      '<tr><td class="l"><b>Parar de aportar</b><br><small>R$ 0/mês a partir de hoje</small></td><td class="l">' + cell(aStop.consume.maxSpend) + '</td><td class="l">' + cell(aStop.preserve.maxSpend) + "</td></tr>" +
      "</tbody></table></div>" + '<div class="ledger-note">“Renda sustentável” é o que o patrimônio projetado paga todo mês até os ' + state.profile.horizonAge + ' anos (Consumir) ou para sempre, sem tocar no valor real da reserva (Preservar). <button class="btn-small no-pdf" type="button" data-go="trade">E se parte do aporte for para uma meta?</button></div></div>';
  }

  function miniBarPanelHTML(title, items) {
    const finite = items.map((it) => it.value).filter(isFinite);
    const max = Math.max(1, ...finite);
    const rows = items.map((it) => {
      const w = isFinite(it.value) ? Math.min(100, Math.max(0, it.value) / max * 100) : 0;
      return '<div class="mbar-row"><div class="mbar-label">' + it.label + '</div><div class="mbar-track"><div class="mbar-fill" style="width:' + w + "%; background:" + it.color + ';"></div></div><div class="mbar-value">' + (isFinite(it.value) ? money(it.value) : "Inviável") + "</div></div>";
    }).join("");
    return '<div><div class="mbar-panel-title">' + title + "</div>" + rows + "</div>";
  }
  function renderMiniBars(an) {
    const s1 = cssVar("--series-1"), s2 = cssVar("--series-2");
    $("miniBarSection").innerHTML =
      '<div class="mbs-head"><h4>Comparação rápida entre estratégias</h4><div class="mbs-legend"><span class="li"><span class="sw" style="background:' + s1 + '"></span>Consumir reserva</span><span class="li"><span class="sw" style="background:' + s2 + '"></span>Preservar reserva</span></div></div>' +
      '<div class="mini-bar-grid">' +
      miniBarPanelHTML("Aporte mensal adicional necessário", [{ label: "Consumir reserva", value: an.consume.X, color: s1 }, { label: "Preservar reserva", value: an.preserve.X, color: s2 }]) +
      miniBarPanelHTML("Ou aporte único hoje", [{ label: "Consumir reserva", value: an.consume.L, color: s1 }, { label: "Preservar reserva", value: an.preserve.L, color: s2 }]) +
      "</div>";
  }

  function renderSensitivity() {
    const p = state.profile, sens = Engine.sensitivity(state);
    const get = (k) => sens.find((s) => s.key === k).an;
    const maxX = Math.max(1, ...sens.flatMap((s) => [s.an.consume.X, s.an.preserve.X]).filter(isFinite));
    const rowsHtml = sens.map((s) => {
      const a = s.an, wc = isFinite(a.consume.X) ? a.consume.X / maxX * 100 : 0, wp = isFinite(a.preserve.X) ? a.preserve.X / maxX * 100 : 0;
      const cc = a.consume.coverage == null ? "—" : Math.round(a.consume.coverage * 100) + "%", cp = a.preserve.coverage == null ? "—" : Math.round(a.preserve.coverage * 100) + "%";
      return '<tr class="' + (s.key === "base" ? "base" : "") + '"><td>' + s.label + (s.pp ? " (" + (s.pp > 0 ? "+" : "−") + Math.abs(s.pp) + " p.p.)" : "") + "</td>" +
        "<td>" + pct2(s.rrAcc * 100) + "</td><td>" + money(a.reserveNow) + "</td><td>" + cc + " / " + cp + "</td>" +
        '<td><div class="cell-bar"><span class="sbar" style="width:' + wc * 0.6 + 'px"></span>' + (isFinite(a.consume.X) ? money(a.consume.X) : "Inviável") + "</div></td>" +
        '<td><div class="cell-bar"><span class="sbar p" style="width:' + wp * 0.6 + 'px"></span>' + (isFinite(a.preserve.X) ? money(a.preserve.X) : "Inviável") + "</div></td></tr>";
    }).join("");
    const fav = get("fav"), st = get("stress"), base = get("base");
    let lead = "Mesma vida, premissas diferentes: com o retorno real variando de <b>" + pct2(sens[0].rrAcc * 100) + "</b> a <b>" + pct2(sens[4].rrAcc * 100) + "</b> ao ano, a reserva aos " + p.retireAge + " anos vai de <b>" + money(st.reserveNow) + "</b> a <b>" + money(fav.reserveNow) + "</b>.";
    if (isFinite(st.consume.X) && isFinite(fav.consume.X)) lead += " O aporte adicional para consumir a reserva vai de <b>" + money(fav.consume.X) + "</b> a <b>" + money(st.consume.X) + "</b> por mês. Por isso o resultado é uma <b>faixa</b>, não um número.";
    $("sensSection").innerHTML = "<h4>Teste de sensibilidade ao retorno real</h4>" +
      '<p class="lead">' + lead + "</p>" +
      '<div class="table-scroll"><table class="sens"><thead><tr><th>Cenário</th><th>Retorno real</th><th>Reserva aos ' + p.retireAge + '</th><th>Cobertura c / p</th><th>Aporte extra: consumir</th><th>Aporte extra: preservar</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" +
      '<div class="ledger-note">Cada linha desloca o retorno real da acumulação e da aposentadoria pelo mesmo número de pontos percentuais, mantendo todo o resto. Retorno real médio de longo prazo é incerto; use a linha defensiva como referência de conversa, não como previsão.</div>';
    return base;
  }

  function renderMainChart(an) {
    const p = state.profile, pa = Engine.paths(state, an), labels = pa.current.map((pt) => pt.age);
    const grey = cssVar("--grey-line"), greyFill = cssVar("--grey-fill"), s1 = cssVar("--series-1"), s1w = cssVar("--series-1-wash"), s2 = cssVar("--series-2"), s2w = cssVar("--series-2-wash");
    const crit = cssVar("--status-critical"), critW = cssVar("--status-critical-wash"), ink = cssVar("--ink-secondary"), surf = cssVar("--surface"), hair = cssVar("--hairline");
    const infeasibleP = !isFinite(an.preserve.X);
    const ds = [
      { label: "Plano atual (aporte de " + money(state.cashflow.executed) + "/mês)", data: pa.current.map((pt) => Math.max(0, pt.bal)), borderColor: grey, backgroundColor: (c) => vGradient(c.chart.ctx, c.chart.chartArea, greyFill), borderDash: [5, 3], borderWidth: 2, pointRadius: 0, fill: "origin", tension: 0.15 },
      { label: "Déficit", data: pa.current.map((pt) => Math.min(0, pt.bal)), borderColor: crit, backgroundColor: critW, borderWidth: 2, pointRadius: 0, fill: "origin", tension: 0.15 },
      { label: "Plano: Consumir reserva", data: pa.consume.map((pt) => pt.bal), borderColor: s1, backgroundColor: (c) => vGradient(c.chart.ctx, c.chart.chartArea, s1w), borderWidth: 2.5, pointRadius: 0, fill: "origin", tension: 0.15 }
    ];
    if (!infeasibleP) ds.push({ label: "Plano: Preservar reserva", data: pa.preserve.map((pt) => pt.bal), borderColor: s2, backgroundColor: (c) => vGradient(c.chart.ctx, c.chart.chartArea, s2w), borderWidth: 2.5, pointRadius: 0, fill: "origin", tension: 0.15 });
    mount("main", "mainChart", {
      type: "line", data: { labels, datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
        scales: { x: Object.assign({ title: { display: true, text: "Idade", color: ink, font: { size: 11 } } }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 12 } }), y: Object.assign({}, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
        plugins: {
          legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 3, filter: (i) => i.text !== "Déficit", font: { size: 11.5 } } },
          tooltip: { backgroundColor: surf, titleColor: ink, bodyColor: ink, borderColor: hair, borderWidth: 1, callbacks: { title: (it) => "Idade " + it[0].label, label: (it) => (it.dataset.label === "Déficit" && it.raw === 0 ? null : it.dataset.label + ": " + money(it.raw)) } },
          retirementLine: { age: p.retireAge, color: cssVar("--brand"), label: "Aposentadoria" },
          phaseZone: { retireAge: p.retireAge, accColor: cssVar("--zone-acc"), retColor: cssVar("--zone-ret") }
        }
      }
    });
  }

  function renderLedger(an) {
    const scen = $("scenarioPick").value;
    const X = scen === "consume" ? an.consume.X : scen === "preserve" ? an.preserve.X : 0;
    const rows = Engine.ledger(state, an, X, new Date().getFullYear() - 1);
    const neg = (v) => (Math.round(v) < 0 ? "negative" : "");
    $("ledgerTable").innerHTML = "<thead><tr><th>Ano</th><th>Idade</th><th>Saldo início (nominal)</th><th>Entradas no ano</th><th>Saídas no ano</th><th>Saldo fim (nominal)</th><th>Saldo fim (R$ de hoje)</th></tr></thead><tbody>" +
      rows.map((r) => '<tr class="' + (r.isRetireYear ? "retire-row" : "") + '"><td>' + r.year + "</td><td>" + r.age + '</td><td class="' + neg(r.startNom) + '">' + money(r.startNom) + '</td><td class="muted">' + (r.inflow ? money(r.inflow) : "—") + '</td><td class="muted">' + (r.outflow ? money(-r.outflow) : "—") + '</td><td class="' + neg(r.endNom) + '">' + money(r.endNom) + '</td><td class="' + neg(r.endReal) + '">' + money(r.endReal) + "</td></tr>").join("") + "</tbody>";
    const last = rows[rows.length - 1], label = scen === "consume" ? "Plano Consumir reserva" : scen === "preserve" ? "Plano Preservar reserva" : "plano atual, mantendo o aporte de " + money(state.cashflow.executed) + "/mês, sem aporte adicional";
    $("ledgerNote").innerHTML = "Cenário exibido: <b>" + label + "</b>. " + (state.cashflow.escalate ? "Aportes, retiradas e eventos são reajustados pela inflação (poder de compra constante). " : "Aportes, retiradas e eventos ficam fixos em R$ nominais: o poder de compra encolhe com o tempo. ") +
      (an.P.tau > 0 ? "As saídas na aposentadoria incluem o IR estimado sobre os saques (" + pct1(an.P.tau * 100) + "). " : "") + "Saldo final aos " + last.age + " anos: " + money(last.endNom) + " nominais (" + money(last.endReal) + " em R$ de hoje).";
  }

  function renderAllocation() {
    const a = state.assets, total = a.illiquid + a.liquid;
    const s1 = cssVar("--series-2"), s2 = cssVar("--series-1");
    $("donutCenterValue").textContent = moneyCompact(total);
    $("allocLegend").innerHTML =
      '<div class="li"><span class="dot" style="background:' + s1 + '"></span>Imobilizado <span class="amt">' + pct1(total > 0 ? a.illiquid / total * 100 : 0) + "</span></div>" +
      '<div class="li"><span class="dot" style="background:' + s2 + '"></span>Recursos financeiros <span class="amt">' + pct1(total > 0 ? a.liquid / total * 100 : 0) + "</span></div>";
    mount("donut", "allocDonut", {
      type: "doughnut",
      data: { labels: ["Imobilizado", "Recursos financeiros"], datasets: [{ data: [a.illiquid, a.liquid], backgroundColor: [s1, s2], borderColor: cssVar("--surface"), borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "68%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => c.label + ": " + money(c.raw) } } } }
    });
  }

  function clearApos() {
    ["strategyCards", "miniBarSection", "sensSection", "stressSection", "ledgerNote", "reserveSpark", "phaseResult", "taxResult", "mcResult"].forEach((id) => { $(id).innerHTML = ""; });
    $("ledgerTable").innerHTML = "";
    if (charts.main) { charts.main.destroy(); charts.main = null; }
    if (charts.phase) { charts.phase.destroy(); charts.phase = null; }
    if (charts.mc) { charts.mc.destroy(); charts.mc = null; }
    if (charts.seq) { charts.seq.destroy(); charts.seq = null; }
  }

  function renderApos() {
    const v = Engine.validate(state), p = state.profile, a = state.assets, c = state.cashflow;
    renderBanners(v); renderQualityBanner();
    if (liveRedirects().length) $("validationBanner").innerHTML += '<div class="banner info"><b>Decisão registrada:</b> ' + liveRedirects().map(redirectLine).join("; ") + '. Os números abaixo já consideram isso. <button class="btn-small" type="button" data-go="trade">Rever a decisão</button></div>';
    $("clientLine").textContent = state.client.name ? "Cliente: " + state.client.name : "Cenário sem nome de cliente";
    $("todayDate").textContent = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
    const cap = Engine.capacityOf(state);
    $("capacityNote").textContent = "Capacidade de poupança (receita − despesa): " + money(cap) + (cap < 0 ? " — as despesas superam a receita" : "");
    const net = a.illiquid + a.liquid - a.debts;
    $("kpiTotal").textContent = money(net);
    // mesmo rótulo, mesmo número: "Patrimônio líquido" é sempre o do Diagnóstico. Aqui entra só o que serve à aposentadoria, e a diferença fica explicada
    const bsNet = Planning.balanco(state).net, sameNet = Math.abs(bsNet - net) < 0.5, noBs = !state.diag.bsAssets.length && !state.diag.bsLiabilities.length;
    $("kpiTotalLab").textContent = sameNet || noBs ? "Patrimônio líquido hoje" : "Patrimônio neste plano";
    $("kpiTotalSub").textContent = sameNet || noBs ? "Ativos " + money(a.illiquid + a.liquid) + " · dívidas " + money(a.debts) : "Líquido total no Diagnóstico: " + money(bsNet) + (bsNet > net ? ", que inclui reserva e outros objetivos" : "; confira se os dados foram sincronizados");
    $("kpiReserve").textContent = money(a.liquid);
    const ok = !v.errors.length;
    $("kpiYearsToRetire").textContent = ok ? p.retireAge - p.currentAge : "—";
    $("kpiYearsToRetireSub").textContent = ok ? (p.horizonAge - p.retireAge) + " anos planejados na aposentadoria" : "";
    $("kpiCapacity").textContent = money(c.executed);
    $("kpiCapacitySub").textContent = c.executed < cap - 1 ? "Capacidade de " + money(cap) + ": folga de " + money(cap - c.executed) : c.executed > cap + 1 ? "Acima da capacidade informada (" + money(cap) + ")" : "Igual à capacidade de poupança";
    $("minLegacyHint").textContent = "R$ de hoje, aos " + p.horizonAge + " anos";
    $("whoLine").textContent = state.client.name || "Sem nome";
    renderAllocation();
    $("timelineViz").innerHTML = timelineSVG(true);
    $("timelineBig").innerHTML = timelineSVG(false) + '<div style="display:flex;gap:14px;font-size:11px;color:var(--ink-secondary);margin-top:6px;flex-wrap:wrap;"><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + cssVar("--series-1") + ';margin-right:5px;"></span>Acumulação</span><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + cssVar("--brand") + ';margin-right:5px;"></span>Aposentadoria</span></div>';
    const rt = Engine.ratesOf(state);
    $("realRateNote").textContent = "Taxa real (Fisher): " + pct2(rt.rrAcc * 100) + " a.a." + (state.rates.differentiate ? " · após a aposentadoria: " + pct2(rt.rrPost * 100) + " a.a." : "") + " — é ela que preserva ou consome poder de compra.";
    if (!ok) { clearApos(); return; }

    const an = Engine.analyze(state, 0);
    $("strategyCards").innerHTML =
      strategyCardHTML("Consumir a reserva", iconConsume, "Gasta o patrimônio financeiro até os " + p.horizonAge + " anos" + (c.minLegacy > 0 ? ", deixando " + money(c.minLegacy) : ""), an.consume, an) +
      strategyCardHTML("Preservar a reserva", iconPreserve, "Vive do retorno real; o valor real da reserva é mantido", an.preserve, an);
    renderAporteChoices(an);
    renderMiniBars(an);
    renderSensitivity(); renderStress(); renderPhases(); renderTax(); renderMc(an);
    const pa = Engine.paths(state, an);
    $("reserveSpark").innerHTML = sparklineSVG(pa.current.slice(0, p.retireAge - p.currentAge + 1).map((pt) => pt.bal), cssVar("--series-1"));
    renderMainChart(an);
    renderLedger(an);
  }

  /* ================= ABA 2 · IRPF MENSAL ================= */
  const nn = (x) => Math.max(0, Number(x) || 0);
  function irRow(label, value, cls) { return '<div class="rline ' + (cls || "") + '"><span>' + label + "</span><span>" + value + "</span></div>"; }

  function renderIrm() {
    const vig = state.irpf.vig, T = Irpf.TAX[vig].monthly, m = state.irpf.mensal;
    const inp = { rend: nn(m.rend), inss: nn(m.inss), dep: Math.floor(nn(m.dep)), pensao: nn(m.pensao), outras: nn(m.outras) };
    $("depHintM").textContent = money2(T.dep) + " de dedução por dependente ao mês.";
    const r = Irpf.monthly(inp, vig);
    let html = "";
    if (T.reducer && inp.rend > T.reducer.fullUntil && inp.rend <= T.reducer.partialUntil) html += '<div class="banner warn"><b>Faixa de transição:</b> rendimentos entre ' + money(T.reducer.fullUntil) + " e " + money(T.reducer.partialUntil) + " têm redução parcial do imposto.</div>";
    if (T.reducer && inp.rend <= T.reducer.fullUntil) html += '<div class="banner info"><b>Isento no mês:</b> rendimentos até ' + money(T.reducer.fullUntil) + " têm o imposto zerado pela redução da Lei 15.270/2025.</div>";
    html += '<div class="result-card"><h3>Resultado do mês</h3>' +
      irRow("Rendimentos tributáveis", money2(inp.rend)) +
      irRow("Deduções legais informadas <small>(INSS + dependentes + pensão + outras)</small>", money2(r.legal)) +
      irRow("Desconto simplificado mensal", money2(r.simplifiedValue)) +
      irRow("Dedução utilizada <small>(" + (r.mode === "legal" ? "deduções legais" : "desconto simplificado, mais vantajoso") + ")</small>", money2(r.used)) +
      irRow("Base de cálculo", money2(r.base)) +
      irRow("Imposto pela tabela progressiva", money2(r.gross)) +
      (r.red > 0 ? irRow("(−) Redução da Lei 15.270/2025", "−" + money2(r.red), "good") : "") +
      irRow("Imposto devido no mês", money2(r.tax), "total bad") +
      irRow("Alíquota efetiva sobre os rendimentos", pct2(r.effective * 100)) +
      irRow("Rendimento após imposto e INSS", money2(inp.rend - r.tax - inp.inss)) + "</div>";
    $("irmResult").innerHTML = html;
    $("irmSrc").textContent = Irpf.TAX[vig].label + ". " + Irpf.TAX[vig].source;
  }

  /* ================= ABA 3 · IRPF ANUAL & PGBL ================= */
  function renderIra() {
    const vig = state.irpf.vig, T = Irpf.TAX[vig].annual, m = state.irpf.anual;
    const inp = { rend: nn(m.rend), irrf: nn(m.irrf), inss: nn(m.inss), dep: Math.floor(nn(m.dep)), instr: nn(m.instr), med: nn(m.med), outras: nn(m.outras), aporte: m.aporte == null ? null : nn(m.aporte) };
    $("depHintA").textContent = money2(T.dep) + " de dedução por dependente ao ano.";
    $("instrHint").textContent = "Limite anual de " + money2(T.educationLimit) + " por pessoa (titular e cada dependente); teto total de " + money2((1 + inp.dep) * T.educationLimit) + ".";
    $("aporteHint").textContent = "Em branco: usa o teto de " + Math.round(T.pgblRate * 100) + "% dos rendimentos tributáveis (" + money2(inp.rend * T.pgblRate) + ").";
    const a = Irpf.annual(inp, vig), f = a.flags;
    let b = "";
    if (f.aporteClamped) b += '<div class="banner warn">O aporte informado excede o teto legal; a simulação usa <b>' + money2(a.aporte) + "</b> (" + Math.round(T.pgblRate * 100) + "% dos rendimentos).</div>";
    if (f.instrCapped) b += '<div class="banner warn">As despesas com instrução excedem o limite de ' + money2(f.instrCap) + "; apenas esse valor foi deduzido.</div>";
    if (f.simplifiedBeatsPgbl) b += '<div class="banner warn"><b>O modelo simplificado resulta em menos imposto</b> do que o completo com PGBL neste perfil. O PGBL só é dedutível no modelo completo; nesse caso ele não gera economia no ano.</div>';
const mt = Irpf.minimum(inp.rend + nn(m.div), a.best.tax, vig), mtP = Irpf.minimum(inp.rend + nn(m.div), a.P.tax, vig);
    if (mt.applies) b += '<div class="banner err"><b>Imposto mínimo da alta renda (IRPFM).</b> Com ' + money(mt.total) + " de renda no ano, a alíquota mínima é " + pct2(mt.rate * 100) + " (" + money(mt.due) + "). " + (mt.extra > 0 ? "Faltam <b>" + money(mt.extra) + "</b> além do IR do melhor modelo sem PGBL." + (a.saving > 0 ? " O PGBL não reduz esse piso: com ele o adicional sobe para " + money(mtP.extra) + ", e o ganho do ano pode sumir." : "") : "O IR pela tabela já supera esse piso: nada a acrescentar.") + " Estimativa sem o redutor pelo imposto pago na empresa e sem outros créditos; valide com o contador.</div>";
    if (a.saving > 0 && a.bestKey === "S") b += '<div class="banner info">Economia calculada contra o modelo simplificado, que é o melhor sem PGBL neste perfil.</div>';
    $("iraBanners").innerHTML = b;

    const sc = [a.S, a.C, a.P], names = ["Simplificado", "Completo", "Completo + PGBL"];
    const minTax = Math.min(...sc.map((s) => s.tax)), bestIdx = sc.findIndex((s) => s.tax === minTax);
    const th = names.map((n, i) => "<th" + (i === bestIdx ? ' class="best"' : "") + ">" + n + (i === bestIdx ? '<span class="badge-best">menor imposto</span>' : "") + "</th>").join("");
    const tr = (label, fn, cls) => "<tr" + (cls ? ' class="' + cls + '"' : "") + "><td>" + label + "</td>" + sc.map((s, i) => "<td" + (i === bestIdx ? ' class="best"' : "") + ">" + fn(s, i) + "</td>").join("") + "</tr>";
    const signed = (v) => (v >= 0 ? '<span class="pos">' + money2(v) + "</span>" : '<span class="neg">−' + money2(-v) + "</span>");
    $("iraResult").innerHTML = '<div class="form-card" style="padding-bottom:14px"><h3>Comparação dos modelos</h3><div class="table-scroll" style="margin-top:10px"><table class="cmp"><thead><tr><th>Item</th>' + th + "</tr></thead><tbody>" +
      tr("Deduções", (s, i) => money2(s.ded)) + tr("Base de cálculo", (s) => money2(s.base)) + tr("Imposto pela tabela", (s) => money2(s.gross)) +
      tr("(−) Redução Lei 15.270/2025", (s) => (s.red > 0 ? "−" + money2(s.red) : "—")) + tr("Imposto devido", (s) => money2(s.tax), "sum") +
      tr("IRRF já retido", () => money2(inp.irrf)) + tr("Restituição / (imposto a pagar)", (s) => signed(s.result), "sum") + "</tbody></table></div></div>" +
      '<div class="result-card"><h3>Efeito do PGBL</h3>' +
      irRow("Aporte em PGBL considerado <small>(teto " + money2(a.pgblLimit) + ")</small>", money2(a.aporte)) +
      irRow("Melhor modelo sem PGBL <small>(" + (a.bestKey === "S" ? "simplificado" : "completo") + ")</small>", money2(a.best.tax)) +
      irRow("Economia de IR no ano <small>(imposto adiado, não eliminado)</small>", money2(a.saving), a.saving > 0 ? "total good" : "total") +
      "</div>";
    $("iraSrc").textContent = Irpf.TAX[vig].label + ". " + Irpf.TAX[vig].source + " O PGBL será tributado no resgate; veja a aba “PGBL no longo prazo”.";

    const s1 = cssVar("--series-1"), grey = cssVar("--grey-line");
    mount("ira", "chartIra", {
      type: "bar",
      data: { labels: names, datasets: [{ data: sc.map((s) => s.tax), backgroundColor: sc.map((s, i) => (i === bestIdx ? s1 : grey)), borderRadius: 4, maxBarThickness: 64 }] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 22 } }, scales: { x: Object.assign({}, axisStyle(), { grid: { display: false } }), y: Object.assign({ beginAtZero: true }, axisStyle(), { ticks: { color: cssVar("--ink-secondary"), font: { size: 10.5 }, callback: axisMoney } }) }, plugins: { legend: { display: false }, valueLabels: true, tooltip: { callbacks: { label: (c) => "Imposto devido: " + money2(c.raw) } } } }
    });
  }

  /* ================= ABA 4 · PGBL NO LONGO PRAZO ================= */
  function renderPgbl() {
    const q = state.irpf.proj;
    const p = { renda: q.renda, pct: q.pct, cdi: q.cdi, taxa: q.taxa, anos: Math.max(3, Math.round(q.anos)), aliq: Number(q.aliq) };
    $("rv_renda").textContent = money(p.renda); $("rv_pct").textContent = pct1(p.pct); $("rv_cdi").textContent = pct1(p.cdi); $("rv_taxa").textContent = pct2(p.taxa); $("rv_anos").textContent = p.anos + " anos";
    const r = Irpf.project(p), L = r.last;
    const lead = L.adv >= 0;
    $("pgBanner").innerHTML = (r.breakEven === null || r.breakEven > p.anos)
      ? '<div class="banner warn"><b>Neste prazo o investimento comum rende mais, líquido de IR.</b> A tabela regressiva cobra até 35% sobre aportes recentes; o PGBL passa à frente depois de alguns anos' + (r.breakEven ? ' (a partir do ano ' + r.breakEven + ")." : " — aumente o prazo ou reduza a taxa de administração para ver o ponto de equilíbrio.") + "</div>"
      : '<div class="banner info">Ponto de equilíbrio: o PGBL passa à frente do investimento comum, líquido de IR, a partir do <b>ano ' + r.breakEven + "</b>.</div>";
    const tile = (label, value, sub, cls) => '<div class="stat-tile"><div class="tile-head"><div class="label">' + label + '</div></div><div class="value ' + (cls || "") + '">' + value + '</div><div class="sub">' + sub + "</div></div>";
    $("pgMetrics").innerHTML =
      tile("Aporte anual no PGBL", money(r.aporte), pct1(p.pct) + " da renda") +
      tile("Economia de IR por ano", money(r.econ), "Adiada: cobrada no resgate") +
      tile("Desembolso líquido total", money(r.totals.outOfPocket), "Aportes − economia de IR") +
      tile("Vantagem líquida no prazo", (L.adv >= 0 ? "+" : "−") + money(Math.abs(L.adv)), lead ? "PGBL à frente do comum" : "Comum à frente do PGBL", lead ? "pos" : "neg");
    $("pgCompare").innerHTML = "<thead><tr><th>Indicador</th><th>PGBL</th><th>Investimento comum</th><th>PGBL − comum</th></tr></thead><tbody>" +
      "<tr><td>Capital aplicado ao longo do prazo</td><td>" + money(r.totals.aportado) + "</td><td>" + money(r.totals.outOfPocket) + "</td><td>" + money(r.totals.aportado - r.totals.outOfPocket) + "</td></tr>" +
      "<tr><td>Saldo bruto ao final</td><td>" + money(L.balP) + "</td><td>" + money(L.balA) + "</td><td>" + money(L.balP - L.balA) + "</td></tr>" +
      "<tr><td>Imposto no resgate</td><td>−" + money(r.irP) + "</td><td>−" + money(r.irA) + "</td><td>" + money(r.irA - r.irP) + "</td></tr>" +
      '<tr class="sum"><td>Saldo líquido de IR</td><td>' + money(L.netP) + "</td><td>" + money(L.netA) + '</td><td class="' + (lead ? "pos" : "neg") + '">' + (lead ? "+" : "−") + money(Math.abs(L.adv)) + "</td></tr></tbody>";
    $("pgTable").innerHTML = "<thead><tr><th>Ano</th><th>Aporte PGBL</th><th>Economia de IR</th><th>Saldo PGBL (bruto)</th><th>Líquido PGBL</th><th>Saldo comum (bruto)</th><th>Líquido comum</th><th>Vantagem líquida</th></tr></thead><tbody>" +
      r.rows.map((x) => "<tr><td>" + x.y + "</td><td>" + money(x.aporte) + "</td><td>" + money(x.econ) + "</td><td>" + money(x.balP) + "</td><td>" + money(x.netP) + "</td><td>" + money(x.balA) + "</td><td>" + money(x.netA) + '</td><td class="' + (x.adv >= 0 ? "pos" : "neg") + '">' + (x.adv >= 0 ? "+" : "−") + money(Math.abs(x.adv)) + "</td></tr>").join("") + "</tbody>";
    const ink = cssVar("--ink-secondary"), s1 = cssVar("--series-1"), s2 = cssVar("--series-2"), surf = cssVar("--surface"), hair = cssVar("--hairline");
    mount("pgbl", "chartPgbl", {
      type: "line",
      data: { labels: r.rows.map((x) => x.y), datasets: [
        { label: "PGBL, líquido de IR", data: r.rows.map((x) => Math.round(x.netP)), borderColor: s1, backgroundColor: "transparent", borderWidth: 2.5, pointRadius: 0, tension: 0.15 },
        { label: "Investimento comum, líquido de IR", data: r.rows.map((x) => Math.round(x.netA)), borderColor: s2, backgroundColor: "transparent", borderWidth: 2.5, pointRadius: 0, tension: 0.15, borderDash: [5, 3] }
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: Object.assign({ title: { display: true, text: "Ano de resgate", color: ink, font: { size: 11 } } }, axisStyle()), y: Object.assign({}, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
        plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 3, font: { size: 11.5 } } }, tooltip: { backgroundColor: surf, titleColor: ink, bodyColor: ink, borderColor: hair, borderWidth: 1, callbacks: { title: (it) => "Resgate no ano " + it[0].label, label: (it) => it.dataset.label + ": " + money(it.raw) } } } }
    });
  }

  /* ================= FASE 2 · helpers ================= */
  const cloneState = (o) => JSON.parse(JSON.stringify(o));
  const durLabel = (m) => {
    if (!isFinite(m)) return "Não quita";
    if (m <= 0) return "Quitada";
    const y = Math.floor(m / 12), r = Math.round(m - y * 12);
    return (y ? y + (y === 1 ? " ano" : " anos") : "") + (y && r ? " e " : "") + (r ? r + (r === 1 ? " mês" : " meses") : "");
  };
  const ymLabel = (months) => { const d = new Date(); d.setMonth(d.getMonth() + Math.round(months)); return d.toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(".", "").replace(" de ", "/"); };
  const signed = (v, f) => (Math.abs(v) < 1e-9 ? "—" : (v > 0 ? "+" : "−") + f(Math.abs(v)));
  const altNetOf = () => (state.debtPlan.altReturn != null ? state.debtPlan.altReturn : state.rates.nominal);
  const taxOf = () => Irpf.withdrawalTax(state.taxRows, state.irpf.vig, state.retTax.manual);
  function gaugeHTML(label, value, color, note) {
    return '<div class="meter-row"><span>' + label + '</span><span class="pct" style="color:var(--' + color + ')">' + value + '</span></div>' + note;
  }

  /* ================= ABA · OBJETIVOS ================= */
  const G_STATUS = { financiada: ["good", "Financiada"], no_caminho: ["good", "No caminho"], parcial: ["warning", "Parcial"], sem_recursos: ["critical", "Sem recursos"], vencida: ["critical", "Data vencida"], sem_dados: ["neutral", "Preencha valor e ano"], pendente: ["neutral", "—"] };
  function renderObj() {
    const bs = Planning.balanco(state), fl = Planning.fluxo(state, bs);
    const v = Engine.validate(state), an = v.errors.length ? null : Engine.analyze(state, 0);
    const g = Goals.analyze(state, fl, bs, new Date(), an), T = g.totals;
    let ban = "";
    if (T.savedMismatch > 0) ban += '<div class="banner warn"><b>Reservado acima do balanço.</b> As metas somam ' + money(T.saved) + " já reservados, mas o Diagnóstico tem apenas " + money(T.pool) + ' com a finalidade “Outros objetivos”. Ajuste um dos dois.</div>';
    if (!g.ranked.length) ban += '<div class="banner info">Nenhuma meta com valor e ano preenchidos. Cadastre ao menos uma para ver o aporte necessário.</div>';
    if (settledMsg) ban += '<div class="banner ok" id="settledBannerObj">' + settledMsg + "</div>";
    $("objBanner").innerHTML = ban;
    $("objKpis").innerHTML =
      tileHTML("Metas ativas", g.ranked.length, money(T.amount) + " em valor de hoje") +
      tileHTML("Aporte necessário", money(T.required) + "/mês", "para financiar todas as metas") +
      tileHTML("Livre após o aporte da aposentadoria", money(T.available) + "/mês", "superávit " + money(T.surplus) + (T.redirected > 0 ? " − aporte que fica na aposentadoria " + money(T.retirement) + (T.budget > 0.5 ? " − mantido no orçamento da família " + money(T.budget) : "") : " − aporte atual " + money(T.executed))) +
      (T.gap > 0 ? tileHTML("Falta por mês", money(T.gap), "recursos livres menores que o necessário", "neg") : tileHTML("Folga por mês", money(T.slack), "depois de financiar as metas"));

    const order = g.ranked.concat(g.rows.filter((r) => !r.valid));
    const prioL = { essencial: "Essencial", importante: "Importante", desejo: "Desejo" };
    $("goalResult").innerHTML = order.length ?
      '<div class="sens-wrap" style="margin-top:0"><div class="table-scroll"><table class="sens"><thead><tr><th class="l">Meta</th><th>Prazo</th><th>Valor de hoje¹</th><th>Reservado<br>na data</th><th>Aporte<br>necessário</th><th>Alcança</th><th>Situação</th></tr></thead><tbody>' +
      order.map((r) => {
        const st = G_STATUS[r.status] || G_STATUS.pendente, sm = (t) => '<br><small style="color:var(--ink-muted)">' + t + "</small>";
        return '<tr><td class="l" style="min-width:150px"><b>' + esc(r.label) + "</b>" + sm(label(L_GKIND, r.kind) + " · " + prioL[r.priority]) + "</td>" +
          "<td>" + (r.valid ? r.year + sm(r.overdue ? "vencida" : mesesL(r.months)) : "—") + "</td>" +
          "<td>" + money(r.amount) + (r.valid ? sm("na data: " + money(r.future)) : "") + "</td><td>" + (r.valid ? money(r.fvSaved) : "—") + "</td>" +
          "<td>" + (r.valid && r.pmt > 0 ? money(r.pmt) + "/mês" + sm(r.redirect > 0 ? "do aporte da aposentadoria:<br>" + money(r.redirect) + "/mês × " + r.redirectMonths + (r.redirectMonths === 1 ? " aporte" : " aportes") + (r.alloc - r.viaRedirect > 0.5 ? " + " + money(r.alloc - r.viaRedirect) + " livres" : "") : r.alloc > 0 ? "alocado " + money(r.alloc) : "nada alocado") : "—") + "</td>" +
          '<td><div class="cell-bar"><span class="sbar" style="width:' + Math.round(r.reachPct * 40) + 'px;' + (r.reachPct < 1 ? "background:var(--status-warning)" : "background:var(--status-good)") + '"></span>' + pctMeta(r.reachPct) + "</div></td>" +
          '<td><span class="badge ' + st[0] + '">' + st[1] + "</span></td></tr>";
      }).join("") + '</tbody></table></div><div class="ledger-note">¹ “Na data” é o valor corrigido pela inflação das premissas (' + pct1(state.rates.inflation) + " a.a.). Aportes e valores reservados são calculados em termos reais, à taxa real de cada meta. “Alcança” é a fração do valor que os recursos alocados cobrem na data.</div></div>"
      : '<div class="empty-note">Sem metas cadastradas.</div>';

    // mapa de metas
    const items = g.ranked.slice().sort((a, b) => a.months - b.months);
    const cv = $("goalsCv");
    if (!items.length) { cv.style.display = "none"; if (charts.goals) { charts.goals.destroy(); charts.goals = null; } }
    else {
      cv.style.display = ""; cv.style.height = Math.max(150, 40 * items.length + 70) + "px";
      const now = new Date(), y0 = now.getFullYear() + now.getMonth() / 12, ink = cssVar("--ink-secondary");
      const col = (s) => cssVar(s === "financiada" || s === "no_caminho" ? "--status-good" : s === "parcial" ? "--status-warning" : "--status-critical");
      mount("goals", "chartGoals", {
        type: "bar",
        data: { labels: items.map((r) => r.label + " · " + moneyCompact(r.amount)), datasets: [{ data: items.map((r) => [y0, Math.max(y0 + 0.1, r.year)]), backgroundColor: items.map((r) => col(r.status)), borderRadius: 4, barThickness: 16 }] },
        options: {
          indexAxis: "y", responsive: true, maintainAspectRatio: false,
          scales: { x: Object.assign({}, axisStyle(), { min: Math.floor(y0), max: Math.ceil(Math.max(...items.map((r) => r.year))) + 1, ticks: { color: ink, font: { size: 10.5 }, stepSize: 1, callback: (x) => (Number.isInteger(x) ? x : "") } }), y: Object.assign({}, axisStyle(), { grid: { display: false }, ticks: { color: ink, font: { size: 11 } } }) },
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => { const r = items[c.dataIndex]; return money(r.amount) + " em " + r.year + " · " + (G_STATUS[r.status] || G_STATUS.pendente)[1]; } } } }
        }
      });
    }

    // origem dos recursos
    let fund = '<div class="result-card"><h3>Do superávit às metas (por mês)</h3>' +
      irRow("Superávit sustentável <small>(Diagnóstico)</small>", money(T.surplus)) +
      (T.redirected > 0 ? irRow("(−) Aporte que fica na aposentadoria <small>(" + money(T.executed) + " − " + money(T.redirected) + " redirecionados)</small>", "−" + money(T.retirement), "") : irRow("(−) Aporte atual para a aposentadoria", "−" + money(T.executed), "")) +
      (T.budget > 0.5 ? irRow("(−) Mantido no orçamento da família <small>(fora da aposentadoria, sem meta)</small>", "−" + money(T.budget), "") : "") +
      irRow("Disponível para metas", money(T.available), "") +
      irRow("Aporte necessário para todas as metas", money(T.required)) +
      (T.gap > 0 ? irRow("Falta por mês", money(T.gap), "total bad") : irRow("Folga por mês", money(T.slack), "total good")) + "</div>";
    const notes = [];
    const cand = g.ranked.find((r) => !r.overdue && r.need > 0 && r.alloc < r.pmt - 0.5 && !activeFor(r.id));
    if (an && T.executed - T.redirected > 0.5 && cand) {
      const ev = Tradeoff.evaluate(state, { goalId: cand.id, monthly: Tradeoff.eligible(state, new Date()).find((x) => x.id === cand.id).pmt, after: "aposentadoria" }, new Date());
      if (ev.ok) notes.push("<b>Usar parte do aporte da aposentadoria.</b> Destinar " + money(ev.monthly) + "/mês a “" + esc(cand.label) + "” por " + ev.months + " meses acumula " + money(ev.funded) + ". Se o aporte voltar depois, a renda projetada na aposentadoria cai " + money(Math.abs(ev.scenarios.during.income - ev.scenarios.none.income)) + "/mês; se o valor nunca voltar, cai " + money(Math.abs(ev.scenarios.keep.income - ev.scenarios.none.income)) + '/mês. <button class="btn-small" type="button" data-go="trade">Experimentar valores</button>');
    }
    if (T.redirected > 0) notes.push("<b>Decisões vigentes.</b> " + liveRedirects().map(redirectLine).join("; ") + '. <button class="btn-small" type="button" data-go="trade">Rever</button>');
    if (T.retirementExtra > 0) notes.push("<b>Aposentadoria.</b> Mesmo sem as metas, o plano de aposentadoria ainda pede " + money(T.retirementExtra) + "/mês adicionais para fechar o objetivo.");
    if (T.gap > 0) notes.push("<b>Outras saídas.</b> Adiar datas, reduzir valores, aumentar a receita ou cortar despesas discricionárias (hoje " + money(fl.discretionary) + "/mês).");
    if (notes.length) fund += '<div class="note-box"><ul>' + notes.map((x) => "<li>" + x + "</li>").join("") + "</ul></div>";
    $("goalFunding").innerHTML = fund;
    renderGoalDecisionBox();
  }

  /* ================= META COM O APORTE (Objetivos × Aposentadoria) =================
     Exploração: nada muda no plano até "Adotar". O plano vigente continua sendo a referência. */
  const trade = { goalId: null, monthly: null, after: "aposentadoria", sig: "", formSig: "" };
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const fdateBR = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "—");
  const addMonthsISO = (months) => { const d = new Date(); d.setMonth(d.getMonth() + months); return d.toLocaleDateString("sv-SE"); };
  function tween(el, to, fmt) {
    const from = Number(el.dataset.v), done = () => { el.dataset.v = to; el.textContent = fmt(to); };
    if (!isFinite(from) || reduceMotion() || document.body.classList.contains("pdf-mode") || Math.abs(to - from) < 0.5) return done();
    const t0 = performance.now(), dur = 420, id = (el._tw = (el._tw || 0) + 1);
    const step = (t) => { if (el._tw !== id) return; const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); else done(); };
    requestAnimationFrame(step);
  }
  const covInfo = (cov, D) => {
    if (cov == null) return { cls: "", word: "Defina a renda desejada", color: "--ink-muted" };
    if (cov >= 1) return { cls: "good", word: "Cobre a renda desejada", color: "--status-good" };
    if (cov >= 0.8) return { cls: "warning", word: "Abaixo da renda desejada", color: "--status-warning" };
    return { cls: "critical", word: "Muito abaixo da renda desejada", color: "--status-critical" };
  };
  function tradeEval() { return Tradeoff.evaluate(state, { goalId: trade.goalId, monthly: trade.monthly, after: trade.after }, new Date()); }

  function tradeSync() {
    const goals = Engine.validate(state).errors.length ? [] : Tradeoff.eligible(state, new Date());
    if (!goals.some((g) => g.id === trade.goalId)) { trade.goalId = goals.length ? goals[0].id : null; trade.monthly = null; }
    const g = goals.find((x) => x.id === trade.goalId), ad = g ? activeFor(g.id) : null;
    if (g && trade.monthly == null) { trade.monthly = ad ? ad.monthly : g.pmt; trade.after = ad ? ad.after : "aposentadoria"; }
    return goals;
  }

  function renderTrade() {
    const goals = tradeSync(), v = Engine.validate(state);
    const stage = $("tradeStage"), banner = $("tradeBanner");
    let ban = "";
    if (v.errors.length) ban = '<div class="banner err"><b>Corrija as premissas da Aposentadoria</b> para usar esta tela.</div>';
    else if (!goals.length) ban = '<div class="banner info"><b>Nenhuma meta no futuro com valor e ano.</b> Cadastre a meta em Objetivos para experimentar. <button class="btn-small" type="button" data-go="obj">Ir para Objetivos</button></div>';
    else if (state.cashflow.executed <= 0) ban = '<div class="banner info"><b>Não há aporte mensal para a aposentadoria</b> a redirecionar. Informe o aporte realizado na Aposentadoria.</div>';
    banner.innerHTML = ban;
    stage.hidden = !!ban; $("tradeDecideBlock").hidden = !!ban;
    if (ban) return;
    // metas (só reconstrói quando a lista muda, para não perder o foco)
    const sig = goals.map((g) => g.id + ":" + g.label + ":" + Math.round(g.amount) + ":" + g.months + ":" + (activeFor(g.id) ? 1 : 0)).join("|");
    if (sig !== trade.sig) {
      trade.sig = sig;
      $("tradeGoals").innerHTML = goals.map((g) => '<label class="ts-goal"><input type="radio" name="tradeGoal" value="' + g.id + '"><span><b>' + esc(g.label) + (activeFor(g.id) ? '<span class="ts-tag">decisão vigente</span>' : "") + "</b><small>" + moneyCompact(g.amount) + " · " + mesesL(g.months) + "</small></span></label>").join("");
      $("tradeGoals").querySelectorAll("input").forEach((inp) => inp.addEventListener("change", () => { trade.goalId = Number(inp.value); trade.monthly = null; renderTrade(); }));
    }
    $("tradeGoals").querySelectorAll("input").forEach((inp) => { inp.checked = Number(inp.value) === trade.goalId; });
    renderTradeResults();
  }

  function renderTradeResults(fromInput) {
    const ev = tradeEval();
    if (!ev.ok) {
      const c = $("tradeCards"); delete c.dataset.built; c.innerHTML = '<div class="empty-note">' + (ev.reason === "sem_aporte" ? "Todo o aporte já está destinado a outras metas. Desfaça ou reduza uma decisão para usar esta meta." : esc(ev.reason)) + "</div>";
      ["tradeCompare", "tradeWords", "tradeMemory", "tradeDecision", "tradeButtons"].forEach((id) => { $(id).innerHTML = ""; });
      if (ev.reason === "sem_aporte") $("tradeMax").textContent = "R$ 0 (todo o aporte já tem destino)";
      return;
    }
    trade.monthly = ev.monthly;
    const g = ev.goal, r = $("tradeRange"), amt = $("tradeAmount"), name = esc(g.label);
    r.max = String(Math.ceil(ev.maxMonthly)); if (fromInput !== "range") r.value = String(Math.round(ev.monthly / 25) * 25);
    if (fromInput !== "text") amt.value = moneyField(ev.monthly);
    $("tradeAmountOut").textContent = money(ev.monthly);
    $("tradeMax").textContent = money(ev.maxMonthly) + (ev.otherRedirects > 0 ? " (o que resta do aporte)" : " (todo o aporte)");
    const markPct = ev.maxMonthly > 0 ? Math.min(100, ev.pmt / ev.maxMonthly * 100) : 0, mk = $("tradeMark");
    mk.hidden = !(ev.pmt > 0 && ev.pmt <= ev.maxMonthly); mk.style.left = markPct + "%"; mk.textContent = "fecha a meta: " + money(ev.pmt);
    $("tradeExact").hidden = !(ev.pmt > 0 && ev.pmt <= ev.maxMonthly);
    $("tradeExact").textContent = "Usar " + money(ev.pmt) + ", o valor que fecha a meta" + (ev.months !== g.redirectMonths ? " em " + mesesL(ev.months) : "");
    document.querySelectorAll('input[name="tradeAfter"]').forEach((x) => { x.checked = x.value === ev.after; });
    $("tradeAfterA").textContent = ev.monthsAfter > 0 ? "de " + ev.endLabel + " até a aposentadoria, o aporte volta a " + money(ev.maxMonthly) + "/mês" : "a meta vence depois da aposentadoria";
    $("tradeAfterB").textContent = ev.monthsAfter > 0 ? "a aposentadoria segue com " + money(ev.maxMonthly - ev.monthly) + "/mês; o resto vai para o orçamento ou outra meta" : "a meta vence depois da aposentadoria";

    // fluxo do dinheiro
    const flow = $("tradeFlow"), tot = ev.maxMonthly;
    if (!flow.dataset.built) {
      flow.dataset.built = "1";
      flow.innerHTML = '<div class="flow-title" id="flowTitle"></div>' +
        '<div class="flow-row"><div class="flow-when"><span id="flowWhen1"></span><b id="flowDur1"></b></div><div class="flow-bar" role="img" id="flowBar1"><div class="flow-seg ret" id="fsR1"><span class="lbl"></span></div><div class="flow-seg goal" id="fsG1"><span class="lbl"></span></div></div></div>' +
        '<div class="flow-row" id="flowRow2"><div class="flow-when"><span id="flowWhen2"></span><b id="flowDur2"></b></div><div class="flow-bar" role="img" id="flowBar2"><div class="flow-seg ret" id="fsR2"><span class="lbl"></span></div><div class="flow-seg out" id="fsO2"><span class="lbl"></span></div></div></div>' +
        '<div class="flow-note" id="flowNote"></div><div class="flow-legend" id="flowLegend"></div>';
    }
    const seg = (id, val, text) => { const el = $(id); el.style.flexGrow = String(Math.max(0, val)); el.classList.toggle("zero", val <= 0.5); el.querySelector(".lbl").textContent = text; el.title = text; };
    $("flowTitle").innerHTML = "Para onde vai o aporte de <b>" + money(tot) + "</b> por mês" + (ev.otherRedirects > 0 ? " (o que resta depois de outras metas)" : "");
    $("flowWhen1").textContent = "Hoje até " + ev.endLabel; $("flowDur1").textContent = mesesL(ev.months);
    seg("fsR1", tot - ev.monthly, money(tot - ev.monthly)); seg("fsG1", ev.monthly, money(ev.monthly));
    $("flowBar1").setAttribute("aria-label", "Até " + ev.endLabel + ": " + money(tot - ev.monthly) + " para a aposentadoria e " + money(ev.monthly) + " para " + g.label);
    $("flowRow2").hidden = ev.monthsAfter <= 0;
    const back = ev.after === "aposentadoria";
    $("flowWhen2").textContent = "Depois, até a aposentadoria"; $("flowDur2").textContent = mesesL(ev.monthsAfter);
    seg("fsR2", back ? tot : tot - ev.monthly, money(back ? tot : tot - ev.monthly)); seg("fsO2", back ? 0 : ev.monthly, money(ev.monthly));
    $("flowBar2").setAttribute("aria-label", "Depois de " + ev.endLabel + ": " + money(back ? tot : tot - ev.monthly) + " para a aposentadoria" + (back ? "" : " e " + money(ev.monthly) + " fora do plano"));
    const note = $("flowNote"), noteTxt = ev.monthly <= 0.5 ? "Nada sai da aposentadoria." : ev.monthsAfter <= 0 ? "A meta vence depois da aposentadoria: o valor sai do aporte até a aposentadoria." : back ? '<span class="ar">↩</span> Em ' + ev.endLabel + ", os " + money(ev.monthly) + " voltam para a aposentadoria." : '<span class="ar">→</span> Depois de ' + ev.endLabel + ", os " + money(ev.monthly) + " continuam fora da aposentadoria.";
    if (note.dataset.k !== ev.after + ev.monthsAfter) { note.classList.remove("pulse"); void note.offsetWidth; note.classList.add("pulse"); note.dataset.k = ev.after + ev.monthsAfter; }
    note.innerHTML = noteTxt;
    $("flowLegend").innerHTML = '<span><span class="sw" style="background:var(--c-ret)"></span>Aposentadoria</span><span><span class="sw" style="background:var(--c-goal)"></span>' + name + "</span>" + (back ? "" : '<span><span class="sw out"></span>Fora do plano de aposentadoria</span>');
    requestAnimationFrame(() => setTimeout(() => { flow.querySelectorAll(".flow-seg").forEach((el) => { const l = el.querySelector(".lbl"); el.classList.toggle("tight", el.clientWidth < l.scrollWidth + 14); }); }, 650));

    // resultados
    const cards = $("tradeCards"), D = state.cashflow.desiredWithdrawal, ch = ev.chosen, ci = covInfo(ch.coverage, D);
    if (!cards.dataset.built) {
      cards.dataset.built = "1";
      cards.innerHTML =
        '<div class="ts-card"><div class="lab"><span class="sw" style="background:var(--c-goal)"></span>A família conquista</div><div class="val"><span id="tcGoal" data-v=""></span></div><div class="sub" id="tcGoalSub"></div></div>' +
        '<div class="ts-card"><div class="lab"><span class="sw" style="background:var(--c-ret)"></span>Continua investindo para a aposentadoria</div><div class="val"><span id="tcRet" data-v=""></span><small>/mês</small></div><div class="sub" id="tcRetSub"></div></div>' +
        '<div class="ts-card ts-hero"><div class="lab" id="tcIncLab">Renda mensal projetada na aposentadoria, em R$ de hoje</div><div class="val"><span id="tcInc" data-v=""></span><small>/mês</small></div><div id="tcDelta"></div>' +
        '<div class="ts-cov"><div class="meter2"><div class="f" id="tcCovF"></div><div class="t" id="tcCovT" title="Renda desejada"></div></div><p id="tcCovP"></p></div></div>';
    }
    tween($("tcGoal"), ev.funded, money);
    $("tcGoalSub").innerHTML = "para “" + name + "” em " + g.endLabel + " (R$ de hoje): " + (ev.shortfall > 0.5 ? "<b>" + pctMeta(ev.fundedPct) + "</b> da meta de " + money(g.amount) + "; faltariam " + money(ev.shortfall) : ev.excess > 0.5 ? money(ev.excess) + " acima da meta de " + money(g.amount) : "<b>100%</b> da meta de " + money(g.amount));
    tween($("tcRet"), ev.retirement.during, money);
    $("tcRetSub").textContent = ev.monthsAfter <= 0 ? "até a aposentadoria" : "até " + ev.endLabel + "; depois, " + money(ev.retirement.after) + "/mês" + (back ? " (o aporte volta inteiro)" : " (o valor segue fora)");
    tween($("tcInc"), ch.income, money);
    $("tcIncLab").textContent = state.cashflow.escalate ? "Renda mensal projetada na aposentadoria, em R$ de hoje" : "Renda mensal projetada na aposentadoria, fixa em R$ nominais (como o aporte): perde poder de compra com o tempo";
    const d = ev.delta;
    $("tcDelta").innerHTML = Math.abs(d) < 0.5 ? '<span class="ts-delta">Igual ao plano vigente</span>' : '<span class="ts-delta ' + (d < 0 ? "down" : "up") + '"><span class="ic" aria-hidden="true">' + (d < 0 ? "▼" : "▲") + "</span>" + (d < 0 ? "−" : "+") + money(Math.abs(d)) + "/mês em relação ao plano vigente (" + money(ev.vigente.income) + ")</span>";
    const cov = ch.coverage == null ? 0 : ch.coverage, scale = Math.max(1.25, cov * 1.05);
    $("tcCovF").style.width = Math.min(100, cov / scale * 100) + "%"; $("tcCovF").style.background = "var(" + ci.color + ")"; $("tcCovT").style.left = (1 / scale * 100) + "%";
    $("tcCovP").innerHTML = ch.coverage == null ? "Defina a renda desejada na Aposentadoria." : "<b>" + Math.round(cov * 100) + "% da renda desejada</b> de " + money(D) + "/mês. " +
      (cov >= 0.995 ? "Dá para viver como planejado" + (ch.income - D > 0.5 ? ", com folga de " + money(ch.income - D) + "/mês." : ".") : "Faltariam <b>" + money(D - ch.income) + " por mês</b> para viver como planejado, todos os meses, dos " + state.profile.retireAge + " aos " + state.profile.horizonAge + " anos.") +
      ' <span class="badge ' + ci.cls + '">' + ci.word + "</span>";
    $("tradeLive").innerHTML = "<span>Renda na aposentadoria</span><span><b>" + money(ch.income) + "</b>/mês" + (Math.abs(d) >= 0.5 ? " · " + (d < 0 ? "−" : "+") + money(Math.abs(d)) : "") + "</span>";

    // três caminhos
    const S = ev.scenarios, base = ev.scenarios.none, ad = ev.adopted;
    const vigKey = !ad ? "none" : Math.abs(ad.monthly - ev.monthly) < 0.5 ? (ad.after === "fora" ? "keep" : "during") : null;
    const card = (key, title, how, sc, retTxt, goalTxt, clickable) => {
      const dd = sc.income - base.income, sel = (key === "during" && ev.after === "aposentadoria") || (key === "keep" && ev.after === "fora");
      return "<" + (clickable ? 'button type="button" data-after="' + clickable + '" aria-pressed="' + sel + '"' : "div") + ' class="ts-sc' + (sel ? " sel" : "") + '">' + (vigKey === key ? '<span class="tag">plano vigente</span>' : "") +
        "<h4>" + title + '</h4><div class="how">' + how + '</div><div class="inc">' + money(sc.income) + "<small>/mês</small></div>" +
        "<dl><dt>Diferença na renda</dt><dd>" + (Math.abs(dd) < 0.5 ? "—" : (dd < 0 ? "−" : "+") + money(Math.abs(dd))) + "</dd><dt>Cobertura</dt><dd>" + (sc.coverage == null ? "—" : Math.round(sc.coverage * 100) + "%") + "</dd>" +
        "<dt>Reserva aos " + state.profile.retireAge + "</dt><dd>" + moneyCompact(sc.reserve) + "</dd><dt>Aposentadoria recebe</dt><dd>" + retTxt + "</dd><dt>A meta recebe</dt><dd>" + goalTxt + "</dd></dl></" + (clickable ? "button" : "div") + ">";
    };
    const tot2 = ev.maxMonthly, m = ev.monthly, gl = money(ev.funded);
    const howDuring = ad ? money(m) + "/mês por " + mesesL(ev.months) + ", até " + ev.endLabel + " (prazo salvo); depois o aporte volta inteiro." : money(m) + "/mês até " + ev.endLabel + "; depois o aporte volta inteiro.";
    let altCard = "";
    if (ev.alt) {   // nova simulação até a data da meta: não é o plano vigente
      const A = ev.alt, da = A.scenario.income - base.income;
      altCard = '<div class="ts-sc alt" id="tradeAlt"><span class="tag alt">alternativa</span><h4>Até a data da meta</h4><div class="how">Nova simulação: ' + money(m) + "/mês por " + mesesL(A.months) + ", até " + A.endLabel + (ev.after === "fora" ? "; depois o valor segue fora." : "; depois o aporte volta inteiro.") + " Para adotá-la, revise o prazo para " + A.months + ' aportes restantes.</div><div class="inc">' + money(A.scenario.income) + "<small>/mês</small></div>" +
        "<dl><dt>Diferença na renda</dt><dd>" + (Math.abs(da) < 0.5 ? "—" : (da < 0 ? "−" : "+") + money(Math.abs(da))) + "</dd><dt>Cobertura</dt><dd>" + (A.scenario.coverage == null ? "—" : Math.round(A.scenario.coverage * 100) + "%") + "</dd>" +
        "<dt>Reserva aos " + state.profile.retireAge + "</dt><dd>" + moneyCompact(A.scenario.reserve) + "</dd><dt>Aposentadoria recebe</dt><dd>" + money(tot2 - m) + (ev.after === "fora" ? "/mês" : " → " + money(tot2)) + "</dd><dt>A meta recebe</dt><dd>" + money(A.funded) + " (" + pctMeta(A.fundedPct) + ")</dd></dl></div>";
    }
    $("tradeCompare").classList.toggle("four", !!altCard);
    $("tradeCompare").innerHTML =
      card("none", "Sem redirecionar", "Todo o aporte segue para a aposentadoria.", S.none, money(tot2) + "/mês", "—", null) +
      card("during", "Só durante a meta", howDuring, S.during, money(tot2 - m) + " → " + money(tot2), gl, ev.monthsAfter > 0 ? "aposentadoria" : null) +
      card("keep", "Até a aposentadoria", money(m) + "/mês por " + Math.round(ev.n1 / 12) + " anos; o valor nunca volta.", S.keep, money(tot2 - m) + "/mês", gl, ev.monthsAfter > 0 ? "fora" : null) + altCard;
    $("tradeCompare").querySelectorAll("[data-after]").forEach((b) => b.addEventListener("click", () => { trade.after = b.dataset.after; renderTradeResults(); }));
    $("tradeWords").innerHTML = '<span class="k">Em uma frase</span>' + esc(Tradeoff.sentence(ev));
    $("tradeMemory").innerHTML = tradeMemoryHTML(ev);
    renderTradeDecision(ev);
  }

  function tradeMemoryHTML(ev) {
    const M = ev.memory, g = ev.goal, p = state.profile, f4 = (x) => fmtD(x, 4), f2 = (x) => fmtD(x, 2);
    const rows = [["none", "Sem redirecionar"], ["during", "Só durante a meta"], ["keep", "Até a aposentadoria"]];
    let h = '<div class="mem-h">Premissas</div><ul class="mem-list">' +
      "<li>Retorno nominal líquido de <b>" + pct2(M.nominal) + "</b> a.a. e inflação de <b>" + pct2(M.inflation) + "</b> a.a. → retorno real (Fisher) de <b>" + pct2(M.rrAcc * 100) + "</b> a.a. = <b>" + fmtD(M.rA * 100, 4) + "%</b> ao mês" + (M.differentiate ? "; após a aposentadoria, " + pct2(M.rrPost * 100) + " a.a. = " + fmtD(M.rP * 100, 4) + "% ao mês" : "") + ".</li>" +
      "<li>Aportes no <b>fim de cada mês</b>, " + (state.cashflow.escalate ? "<b>constantes em poder de compra</b> (reajustados pela inflação)" : "<b>fixos em R$ nominais</b>: cada parcela vale (1 + inflação)<sup>−t</sup> em R$ de hoje") + ". O valor que sai da aposentadoria é, mês a mês e em poder de compra, o mesmo que entra na meta. Todos os valores em <b>R$ de hoje</b>.</li>" +
      "<li>Patrimônio para a aposentadoria hoje: <b>" + money(M.liquid) + "</b>. Aporte mensal: <b>" + money(M.executed) + "</b>" + (ev.otherRedirects > 0 ? " (dos quais " + money(ev.otherRedirects) + " já vão para outras metas)" : "") + ".</li>" +
      "<li>Estratégia <b>Consumir a reserva</b>: renda constante dos " + p.retireAge + " aos " + p.horizonAge + " anos (" + M.nR + " meses), deixando <b>" + money(M.legacy) + "</b> de legado financeiro.</li>" +
      "<li>Meta “" + esc(g.label) + "”: " + money(g.amount) + " em " + g.endLabel + " (" + g.months + " meses), já reservado " + money(g.saved) + ", retorno real de <b>" + pct2(g.rate) + "</b> a.a. = " + fmtD(g.i * 100, 4) + "% ao mês.</li>" +
      (M.simple ? "" : "<li>O plano tem " + esc(M.reasons.join(", ")) + ": a renda vem da simulação mês a mês do motor; a fórmula fechada abaixo serve só de referência.</li>") + "</ul>";
    h += '<div class="keep"><div class="mem-h">Quanto a meta acumula</div><div class="mem-f">' + (M.escalate ? "Valor na data = já reservado × (1 + i)<sup>n</sup> + aporte × [(1 + i)<sup>k</sup> − 1] ÷ i" + (g.months > ev.months ? " × (1 + i)<sup>n−k</sup>" : "") : "Valor na data = já reservado × (1 + i)<sup>n</sup> + Σ aporte × (1 + inflação)<sup>−t</sup> × (1 + i)<sup>n−t</sup>, para t = 1 … k") + "<br>k = " + ev.months + " aportes" + (g.months > ev.months ? " (" + (ev.adopted ? "prazo salvo na decisão, até " + ev.endLabel : "até a aposentadoria") + "; a meta vence " + (g.months - ev.months) + " meses depois e o dinheiro segue rendendo)" : g.months < ev.months ? " (o prazo salvo vai até " + ev.endLabel + ", depois da data da meta: entram na conta os " + g.months + " aportes até " + g.endLabel + ")" : "") + "; n = " + g.months + " meses até a meta<br>= " + money(M.saved) + " × " + f4(Math.pow(1 + g.i, g.months)) + " + " + money2(ev.monthly) + " × " + f4(M.fvf) + " = <b>" + money2(ev.funded) + "</b>" +
      (ev.pmt > 0 ? "<br>Valor que fecha a meta" + (ev.months !== g.redirectMonths ? " em " + mesesL(ev.months) : "") + ": (" + money(g.amount) + " − " + money(M.fvSaved) + ") ÷ " + f4(M.fvf) + " = <b>" + money2(ev.pmt) + "/mês</b>" : "") + "</div></div>";
    h += '<div class="mem-h">Quanto a aposentadoria recebe e quanto rende</div><div class="mem-f">Reserva aos ' + p.retireAge + " = patrimônio × (1 + r)<sup>" + M.n1 + "</sup> + Σ aporte do mês t × (1 + r)<sup>" + M.n1 + "−t</sup><br>Renda mensal = (reserva − legado ÷ (1 + r)<sup>" + M.nR + "</sup>) ÷ fator de renda; fator de renda = [1 − (1 + r)<sup>−" + M.nR + "</sup>] ÷ r = <b>" + f4(M.annuity) + "</b><br>(1 + r)<sup>" + M.n1 + "</sup> = " + f4(M.grow) + "</div>";
    h += '<div class="table-scroll keep" style="margin-top:8px"><table class="mem-table"><thead><tr><th>Conta</th>' + rows.map((r) => "<th>" + r[1] + "</th>").join("") + "</tr></thead><tbody>" +
      "<tr><td>Patrimônio de hoje crescido até os " + p.retireAge + "</td>" + rows.map((r) => "<td>" + money(M[r[0]].growth) + "</td>").join("") + "</tr>" +
      "<tr><td>Aportes acumulados até os " + p.retireAge + "</td>" + rows.map((r) => "<td>" + money(M[r[0]].contribFV) + "</td>").join("") + "</tr>" +
      '<tr class="tot"><td>Reserva aos ' + p.retireAge + "</td>" + rows.map((r) => "<td>" + money(M[r[0]].reserve) + "</td>").join("") + "</tr>" +
      "<tr><td>Renda pela fórmula</td>" + rows.map((r) => "<td>" + money2(M[r[0]].income) + "</td>").join("") + "</tr>" +
      '<tr class="tot"><td>Renda pelo motor do plano</td>' + rows.map((r) => "<td>" + money2(ev.scenarios[r[0]].income) + "</td>").join("") + "</tr>" +
      "</tbody></table></div>";
    const okAll = M.simple && rows.every((r) => Math.abs(M[r[0]].income - ev.scenarios[r[0]].income) < 0.01);
    h += '<div class="card-hint">' + (M.simple ? (okAll ? '<span class="mem-ok">✓ Conferido:</span> a fórmula fechada e a simulação mês a mês do motor dão o mesmo resultado, ao centavo.' : "A fórmula fechada e o motor diferem; confira as premissas.") : "Com fases, renda complementar, IR ou fluxos extras, a fórmula fechada não se aplica: vale a linha do motor.") +
      (ev.compensate != null && ev.compensate > 0.5 ? " Para manter a renda sem redirecionar, este caminho pediria " + money(ev.compensate) + "/mês a mais de aporte até a aposentadoria." : "") + "</div>";
    return h;
  }

  function snapshotVersion(name, note) {
    if (state.versions.length >= Engine.MAX_VERSIONS) { const i = state.versions.findIndex((x) => x.auto); if (i >= 0) state.versions.splice(i, 1); }
    if (state.versions.length >= Engine.MAX_VERSIONS) return false;
    state.versions.push(Versions.make(state, name.slice(0, 80), note, new Date().toISOString(), false)); return true;
  }
  const FULL_VERSIONS = "Limite de " + Engine.MAX_VERSIONS + " versões: exclua uma em Versões antes de continuar (o histórico depende delas).";
  const monthsAheadISO = (k) => { const d = new Date(); return Engine.monthStartISO(new Date(d.getFullYear(), d.getMonth() + k, 1)); };
  const endLbl = (iso) => Tradeoff.endLabelOf(iso) || "a aposentadoria";
  const redRest = (r) => Math.max(0, state.cashflow.executed - state.redirects.filter((x) => x.id !== r.id).reduce((t, x) => t + redNow(x).out, 0));
  const leftOf = (r) => Math.min(Tradeoff.accMonths(state), Engine.monthsLeft(r, new Date()));
  function redirectLine(r) {
    if (!(r.goalId > 0)) return money(r.monthly) + "/mês ficam no orçamento da família, fora da aposentadoria, até a aposentadoria";
    if (redNow(r).status === "fora") return money(r.monthly) + "/mês seguem fora da aposentadoria até a aposentadoria (a meta “" + esc(r.goalLabel) + "” recebeu os aportes até " + endLbl(r.endsOn) + ")";
    if (!state.goals.some((g) => g.id === r.goalId)) return money(r.monthly) + "/mês do aporte ainda saem para “" + esc(r.goalLabel) + "”, meta que não existe mais: escolha o destino em Objetivos";
    return money(r.monthly) + "/mês do aporte vão para “" + esc(r.goalLabel) + "”: " + leftOf(r) + " de " + r.months + " aportes restantes, até " + endLbl(r.endsOn) + (r.after === "fora" ? "; depois, o valor não volta para a aposentadoria" : "; depois, volta para a aposentadoria");
  }

  function renderTradeDecision(ev) {
    const g = ev.goal, ad = ev.adopted, box = $("tradeDecision"), btns = $("tradeButtons");
    const sig = ad ? [ad.id, ad.endsOn, ad.owner, ad.review, ad.reviewedOn].join("|") : "novo:" + g.id;
    if (trade.formSig !== sig) {
      trade.formSig = sig;
      if (ad) { $("tradeOwner").value = ad.owner; $("tradeReview").value = ad.review; $("tradeLeft").value = String(ev.adoptedLeft); }
    }
    if (!$("tradeReview").value) $("tradeReview").value = addMonthsISO(state.ips.reviewMonths || 12);
    $("tradeLeftRow").hidden = !ad; $("tradeWordsRow").hidden = !!ad; $("tradeSentenceRow").hidden = !!ad;
    if (ad) {
      const L = Math.round(Number($("tradeLeft").value)) || 0;
      $("tradeLeftHint").textContent = L > 0 ? "Vence em " + endLbl(monthsAheadISO(L)) + ". Até a aposentadoria cabem " + ev.n1 + " aportes." : "Informe de 1 a " + ev.n1 + ".";
      const differs = Math.abs(ad.monthly - ev.monthly) >= 0.5 || ad.after !== ev.after;
      // na revisão: quanto a reserva da meta deveria ter hoje pelos aportes já feitos (aporte constante em R$ de hoje, à taxa da meta)
      const done = Math.max(0, ad.months - ev.adoptedLeft), expect = done > 0 ? ad.monthly * Goals.annuityFV(done, g.i) : 0;
      const savedHint = done > 0 && ad.goalId > 0 ? "<br>Pelo combinado, " + done + " aportes já deveriam ter ido para a meta: cerca de <b>" + money(expect) + "</b> reservados hoje (R$ de hoje). Em Objetivos, “Já reservado” está em " + money(g.saved) + (g.saved + 0.5 < expect ? ": atualize com o saldo real para o plano não contar a meta como atrasada." : ".") : "";
      box.innerHTML = '<div class="banner ok" style="margin:12px 0 4px"><b>Decisão vigente desde ' + fdateBR(ad.decidedOn) + ":</b> " + money(ad.monthly) + "/mês para “" + esc(ad.goalLabel) + "” por " + ad.months + " meses, até " + endLbl(ad.endsOn) + "; depois, " + (ad.after === "fora" ? "o valor continua fora da aposentadoria" : "o aporte volta inteiro para a aposentadoria") + ".<br><b>Prazo restante: " + ev.adoptedLeft + " de " + ad.months + " aportes.</b> Responsável: " + label(L_OWNER, ad.owner) + ". Próxima revisão: " + fdateBR(ad.review) + (ad.reviewedOn ? ". Última revisão: " + fdateBR(ad.reviewedOn) : "") + "." + savedHint +
        (ad.words ? "<br>Nas palavras do cliente: “" + esc(ad.words) + "”" : "") + '<br><button class="btn-small" type="button" data-go="plan">Ver no Plano de ação</button> <button class="btn-small" type="button" data-go="ips">Ver no Compromisso</button> <button class="btn-small" type="button" data-go="ver">Ver em Versões</button></div>' +
        '<div class="card-hint"><b>Revisão:</b> mude os aportes restantes, o responsável ou a data da próxima revisão. Valor e destino não mudam na revisão' + (differs ? ": os valores explorados acima são outra escolha. Para adotá-la, desfaça esta decisão e adote a nova; as duas ficam em Versões." : ".") + " O registro anterior é guardado em Versões a cada revisão.</div>";
      btns.innerHTML = '<button class="btn" id="tradeSaveReview" type="button">Salvar revisão</button> <button class="btn-danger" id="tradeUndo" type="button">Desfazer a decisão</button>';
      $("tradeSaveReview").addEventListener("click", saveTradeReview);
      armed($("tradeUndo"), "Clique de novo: desfazer", undoTrade);
      return;
    }
    box.innerHTML = '<div class="card-hint" style="padding-top:12px">Ao adotar, o plano passa a considerar esta escolha. Antes, uma <b>versão do plano vigente</b> é guardada em Versões. Entram também uma <b>ação</b> no Plano de ação, um <b>memorando de decisão</b> e um <b>compromisso</b> no IPS, com valor, prazo, responsável, destino do aporte ao fim da meta e data de revisão.</div>';
    btns.innerHTML = '<button class="btn" id="tradeAdopt" type="button"' + (ev.monthly > 0.5 ? "" : " disabled") + ">Adotar esta escolha no plano</button>";
    const a = $("tradeAdopt"); if (!a.disabled) armed(a, "Clique de novo para confirmar", adoptTrade);
  }

  /* ---------- documentos ligados a uma decisão: ação, memorando e compromisso ---------- */
  const PRIO_FROM_GOAL = { essencial: "alta", importante: "media", desejo: "baixa" };
  function decisionNext(r) {
    if (!(r.goalId > 0)) return "Usar " + money(r.monthly) + "/mês no orçamento da família; a aposentadoria segue com " + money(redRest(r) - r.monthly) + "/mês até a aposentadoria. Revisão em " + fdateBR(r.review) + ".";
    return "Programar a transferência mensal de " + money(r.monthly) + " para a reserva da meta. " + (r.after === "fora" ? "Depois de " + endLbl(r.endsOn) + ", manter " + money(redRest(r) - r.monthly) + "/mês para a aposentadoria." : "Em " + endLbl(r.endsOn) + ", devolver o valor ao aporte da aposentadoria (" + money(redRest(r)) + "/mês).") + " Revisão em " + fdateBR(r.review) + ".";
  }
  function syncDecisionDocs(r, note) {
    const src = Tradeoff.sourceOf(r), a = state.actions.find((x) => x.source === src), c = state.commitments.find((x) => x.source === src);
    if (a) {
      a.owner = r.owner; a.due = r.goalId > 0 ? r.endsOn : ""; a.next = decisionNext(r);
      if (r.goalId > 0) a.title = ("Destinar " + money(r.monthly) + "/mês do aporte da aposentadoria à meta “" + r.goalLabel + "” (" + r.months + " meses)").slice(0, 160);
      if (note) a.evidence = (a.evidence + " " + note).slice(0, 2000);
      const m = state.memos.find((x) => x.actionId === a.id); if (m) { m.owner = (label(L_OWNER, r.owner) + "; conferência pelos extratos da meta e da aposentadoria.").slice(0, 300); m.review = fdateBR(r.review); }
    }
    if (c) { c.text = Tradeoff.commitmentText(r, redRest(r)).slice(0, 300); c.value = r.monthly; c.due = r.goalId > 0 ? r.endsOn : ""; c.owner = r.owner; c.review = r.review; c.include = true; }
  }
  function closeDecisionDocs(r, note) {
    const src = Tradeoff.sourceOf(r), tag = "encerrada:" + src + ":" + todayISO();
    state.actions.filter((x) => x.source === src).forEach((a) => { a.status = "cancelada"; a.source = tag.slice(0, 60); a.next = (note + " " + a.next).slice(0, 400); });
    state.commitments.filter((x) => x.source === src).forEach((c) => { c.include = false; c.source = tag.slice(0, 60); c.text = (note + " " + c.text).slice(0, 300); });
  }

  /* Grava uma decisão a partir da avaliação do simulador (quem chama guarda a versão antes). */
  function recordDecision(ev, meta) {
    const g = ev.goal, iso = todayISO(), src = "redirect:" + g.id;
    const red = { id: rowSeq++, goalId: g.id, goalLabel: g.label, monthly: Math.round(ev.monthly * 100) / 100, months: ev.months, after: ev.after, owner: meta.owner, review: meta.review, decidedOn: iso, endsOn: monthsAheadISO(ev.months), reviewedOn: "", words: meta.words || "" };
    state.redirects = state.redirects.filter((r) => !(r.goalId === g.id && redNow(r).toGoal)).concat([red]);
    const S = ev.scenarios, base = S.none, sc = (x) => money(x.income) + "/mês (" + (x.coverage == null ? "—" : Math.round(x.coverage * 100) + "%") + " da renda desejada)";
    const act = { id: rowSeq++, title: "", priority: PRIO_FROM_GOAL[g.priority] || "media", owner: red.owner, dep: "", due: red.endsOn, cost: "",
      evidence: ("Decisão de " + fdateBR(iso) + ". Renda projetada na aposentadoria: " + sc(ev.chosen) + "; sem redirecionar: " + sc(base) + "." + (meta.origin ? " " + meta.origin : "")).slice(0, 2000), status: "nao_iniciada", next: "", source: src };
    state.actions = state.actions.filter((x) => x.source !== src).concat([act]);
    const memo = { id: rowSeq++, title: "Financiar “" + g.label + "” com parte do aporte da aposentadoria", frame: "planejamento",
      problem: ("Juntar " + money(g.amount) + " (R$ de hoje) para “" + g.label + "” até " + g.endLabel + " (" + g.months + " meses). O valor que fecha a meta é " + money(g.pmt) + "/mês" + (g.afterRetire ? ", com " + ev.months + " aportes até a aposentadoria" : "") + "." + (meta.origin ? " " + meta.origin : "")).slice(0, 2000),
      evidence: "Simulação de " + fdateBR(iso) + ", estratégia Consumir a reserva, em R$ de hoje. Sem redirecionar: " + sc(base) + ", reserva de " + money(base.reserve) + " aos " + state.profile.retireAge + " anos.",
      alternatives: "A) Não redirecionar: " + sc(base) + "; a meta depende de outros recursos.\nB) " + money(red.monthly) + "/mês durante " + red.months + " meses e depois o aporte volta: " + sc(S.during) + ".\nC) " + money(red.monthly) + "/mês até a aposentadoria: " + sc(S.keep) + ".",
      chosen: ((red.after === "fora" ? "C" : "B") + ". " + Tradeoff.sentence(ev) + (red.words ? "\nNas palavras do cliente: “" + red.words + "”" : "")).slice(0, 2000),
      assumptions: "Retorno nominal de " + pct1(state.rates.nominal) + " a.a. e inflação de " + pct1(state.rates.inflation) + " a.a. (real de " + pct2(ev.memory.rrAcc * 100) + " a.a.); meta a " + pct1(g.rate) + " real a.a.; aportes no fim do mês, " + (state.cashflow.escalate ? "constantes em poder de compra" : "fixos em R$ nominais (o valor que sai da aposentadoria e o que entra na meta perdem o mesmo poder de compra)") + "; renda até os " + state.profile.horizonAge + " anos com legado de " + money(state.cashflow.minLegacy) + ".",
      risks: "A reserva aos " + state.profile.retireAge + " cai " + money(base.reserve - ev.chosen.reserve) + " (R$ de hoje). Retorno abaixo do previsto amplia o efeito." + (red.after === "aposentadoria" && ev.monthsAfter > 0 ? " Se o aporte não voltar em " + endLbl(red.endsOn) + ", a renda cai para " + money(S.keep.income) + "/mês." : "") + (ev.compensate > 0.5 ? " Compensar exigiria " + money(ev.compensate) + "/mês a mais de aporte até a aposentadoria." : ""),
      inaction: "Sem recursos destinados, a meta “" + g.label + "” fica sem financiamento até " + g.endLabel + ".", owner: "", review: "", actionId: act.id };
    state.memos = state.memos.filter((x) => x.actionId !== act.id).concat([memo]);
    state.commitments = state.commitments.filter((x) => x.source !== src).concat([{ id: rowSeq++, text: "", kind: "meta", value: red.monthly, freq: "mensal", due: red.endsOn, owner: red.owner, include: true, source: src, review: red.review }]);
    syncDecisionDocs(red, "");
    return red;
  }
  function adoptTrade() {
    const ev = tradeEval(), toast = $("tradeToast"); if (!ev.ok || ev.monthly <= 0.5) return;
    if (!snapshotVersion("Antes da decisão: " + ev.goal.label, "Plano vigente antes de destinar parte do aporte à meta")) { toast.textContent = FULL_VERSIONS; return; }
    recordDecision(ev, { owner: $("tradeOwner").value, review: $("tradeReview").value || addMonthsISO(12), words: $("tradeClientWords").value.trim().slice(0, 1000) });
    ["actions", "memos", "commitments"].forEach(renderCards);
    trade.sig = ""; trade.formSig = ""; saveNow(); renderAll();
    $("tradeToast").textContent = "Escolha adotada. A versão anterior está em Versões; a ação, o memorando e o compromisso já estão no plano.";
  }
  // Revisão: só prazo (aportes restantes até o vencimento), responsável e data da próxima revisão. A versão anterior fica guardada.
  function saveTradeReview() {
    const ev = tradeEval(), toast = $("tradeToast"); if (!ev.ok || !ev.adopted) return;
    const r = state.redirects.find((x) => x.id === ev.adopted.id), left = Math.round(Number($("tradeLeft").value));
    if (!(left >= 1 && left <= ev.n1)) { toast.textContent = "Informe de 1 a " + ev.n1 + " aportes restantes: depois da aposentadoria não há aporte."; return; }
    const owner = $("tradeOwner").value, review = $("tradeReview").value || addMonthsISO(12), iso = todayISO(), prevLeft = ev.adoptedLeft;
    if (prevLeft === left && r.owner === owner && r.review === review) { toast.textContent = "Nada mudou na decisão."; return; }
    if (!snapshotVersion("Antes da revisão de " + fdateBR(iso) + ": " + r.goalLabel, "Registro da decisão antes da revisão")) { toast.textContent = FULL_VERSIONS; return; }
    const changes = [];
    if (prevLeft !== left) changes.push("prazo de " + prevLeft + " para " + left + " aportes restantes (vencimento " + endLbl(monthsAheadISO(left)) + ")");
    if (r.owner !== owner) changes.push("responsável: " + label(L_OWNER, owner));
    if (r.review !== review) changes.push("próxima revisão em " + fdateBR(review));
    r.months = Math.max(0, r.months - prevLeft) + left; r.endsOn = monthsAheadISO(left); r.owner = owner; r.review = review; r.reviewedOn = iso;
    syncDecisionDocs(r, "Revisão de " + fdateBR(iso) + ": " + changes.join("; ") + ".");
    ["actions", "memos", "commitments"].forEach(renderCards);
    trade.formSig = ""; saveNow(); renderAll();
    $("tradeToast").textContent = "Revisão salva: " + changes.join("; ") + ". O registro anterior está em Versões.";
  }
  function undoTrade() {
    const ev = tradeEval(), toast = $("tradeToast"); if (!ev.ok || !ev.adopted) return;
    const r = ev.adopted, src = Tradeoff.sourceOf(r), act = state.actions.find((x) => x.source === src);
    if (!snapshotVersion("Antes de desfazer: " + r.goalLabel, "Plano com a decisão, antes de desfazê-la")) { toast.textContent = FULL_VERSIONS; return; }
    state.redirects = state.redirects.filter((x) => x.id !== r.id);
    state.actions = state.actions.filter((x) => x.source !== src);
    if (act) state.memos = state.memos.filter((x) => x.actionId !== act.id);
    state.commitments = state.commitments.filter((x) => x.source !== src);
    ["actions", "memos", "commitments"].forEach(renderCards);
    trade.sig = ""; trade.formSig = ""; trade.monthly = null; saveNow(); renderAll();
    $("tradeToast").textContent = "Decisão desfeita: o plano voltou a enviar esse valor para a aposentadoria. O plano com a decisão ficou em Versões.";
  }

  /* ---------- meta excluída (ou ausente) com decisão vigente: para onde vai o aporte ---------- */
  const goalDel = { goalId: null, choice: "aposentadoria", target: null };
  function pendingDecision() {
    if (goalDel.goalId != null) { const r = activeFor(goalDel.goalId); if (r) return { r: r, orphan: false }; goalDel.goalId = null; }
    const o = state.redirects.find((x) => x.goalId > 0 && redNow(x).toGoal && !state.goals.some((g) => g.id === x.goalId));
    return o ? { r: o, orphan: true } : null;
  }
  function decisionOptions(r) {
    const base = JSON.parse(JSON.stringify(state)); base.redirects = base.redirects.filter((x) => x.id !== r.id); base.goals = base.goals.filter((g) => g.id !== r.goalId);
    const inc = (s) => Engine.analyze(s, 0).consume.maxSpend;
    const targets = Engine.validate(base).errors.length ? [] : Tradeoff.eligible(base, new Date()).filter((g) => !base.redirects.some((x) => x.goalId === g.id && Engine.redirectNow(base, x, new Date()).toGoal));
    const target = targets.find((g) => g.id === goalDel.target) || targets[0] || null;
    const out = { base: base, targets: target ? targets : [], target: target, income: { aposentadoria: inc(base) } };
    if (target) { const sm = JSON.parse(JSON.stringify(base)); sm.redirects.push({ id: 0, goalId: target.id, goalLabel: target.label, monthly: r.monthly, months: target.redirectMonths, after: r.after }); out.income.meta = inc(sm); }
    const sf = JSON.parse(JSON.stringify(base)); sf.redirects.push({ id: 0, goalId: 0, goalLabel: "Orçamento da família", monthly: r.monthly, months: 0, after: "fora" }); out.income.fora = inc(sf);
    return out;
  }
  function renderGoalDecisionBox() {
    const box = $("goalDecisionBox"), pd = pendingDecision();
    if (!pd) { box.innerHTML = ""; return; }
    const r = pd.r, o = decisionOptions(r);
    if (goalDel.choice === "meta" && !o.target) goalDel.choice = "aposentadoria";
    const opt = (v, title, txt, extra) => '<label class="dc-opt"><input type="radio" name="goalDest" value="' + v + '"' + (goalDel.choice === v ? " checked" : "") + (v === "meta" && !o.target ? " disabled" : "") + "><span><b>" + title + "</b>" + (extra || "") + "<small>" + txt + "</small></span></label>";
    box.innerHTML = '<div class="dc-box"><h4>' + (pd.orphan ? "A meta “" + esc(r.goalLabel) + "” não existe mais, mas a decisão continua valendo" : "Antes de excluir “" + esc(r.goalLabel) + "”: para onde vai o aporte?") + "</h4>" +
      "<p>Decisão vigente: " + redirectLine(r) + ". Escolha o destino desse valor a partir de agora. A versão anterior fica em Versões; a ação e o compromisso antigos ficam encerrados, com o registro preservado.</p>" +
      '<div class="dc-opts">' +
      opt("aposentadoria", "Volta para a aposentadoria", "O aporte volta a " + money(redRest(r)) + "/mês. Renda projetada: " + money(o.income.aposentadoria) + "/mês.") +
      opt("meta", "Passa para outra meta", o.target ? money(r.monthly) + "/mês para a meta escolhida, por " + o.target.redirectMonths + " aportes. Renda projetada: " + money(o.income.meta) + "/mês." : "Nenhuma outra meta futura sem decisão vigente.", o.target ? ' <select id="goalDestTarget" aria-label="Meta que recebe o valor">' + o.targets.map((g) => '<option value="' + g.id + '"' + (g.id === o.target.id ? " selected" : "") + ">" + esc(g.label) + "</option>").join("") + "</select>" : "") +
      opt("fora", "Fica no orçamento da família", money(r.monthly) + "/mês saem da aposentadoria até a aposentadoria. Renda projetada: " + money(o.income.fora) + "/mês.") +
      '</div><div class="card-actions"><button class="btn" id="goalDestApply" type="button">' + (pd.orphan ? "Aplicar o destino" : "Excluir a meta e aplicar") + "</button>" + (pd.orphan ? "" : ' <button class="btn ghost" id="goalDestCancel" type="button">Cancelar</button>') + '<span class="toast" id="goalDestToast"></span></div></div>';
    box.querySelectorAll('input[name="goalDest"]').forEach((x) => x.addEventListener("change", () => { goalDel.choice = x.value; renderGoalDecisionBox(); }));
    const sel = $("goalDestTarget"); if (sel) sel.addEventListener("change", () => { goalDel.target = Number(sel.value); goalDel.choice = "meta"; renderGoalDecisionBox(); });
    const c = $("goalDestCancel"); if (c) c.addEventListener("click", () => { goalDel.goalId = null; renderGoalDecisionBox(); });
    armed($("goalDestApply"), "Clique de novo para confirmar", () => applyGoalDecision(r, goalDel.choice, o.target, o.income));
  }
  function applyGoalDecision(r, choice, target, income) {
    const iso = todayISO(), lbl = r.goalLabel, goal = state.goals.find((g) => g.id === r.goalId), toast = $("goalDestToast");
    if (!snapshotVersion((goal ? "Antes de excluir a meta: " : "Antes de redirecionar o aporte de: ") + lbl, "Plano com a decisão vigente para a meta")) { toast.textContent = FULL_VERSIONS; return; }
    const dest = choice === "meta" && target ? "o valor passou para a meta “" + target.label + "”" : choice === "fora" ? "o valor ficou no orçamento da família" : "o valor voltou para a aposentadoria";
    closeDecisionDocs(r, "Encerrada em " + fdateBR(iso) + ": meta “" + lbl + "” excluída; " + dest + ".");
    state.redirects = state.redirects.filter((x) => x.id !== r.id);
    if (goal) state.goals = state.goals.filter((g) => g.id !== r.goalId);
    if (choice === "meta" && target) {
      const ev = Tradeoff.evaluate(state, { goalId: target.id, monthly: r.monthly, after: r.after }, new Date());
      if (ev.ok) recordDecision(ev, { owner: r.owner, review: r.review, words: r.words, origin: "Valor transferido da meta “" + lbl + "”, excluída em " + fdateBR(iso) + "." });
    } else if (choice === "fora") {
      const nr = { id: rowSeq++, goalId: 0, goalLabel: "Orçamento da família", monthly: r.monthly, months: 0, after: "fora", owner: r.owner, review: r.review, decidedOn: iso, endsOn: "", reviewedOn: "", words: "" };
      state.redirects.push(nr);
      const src = Tradeoff.sourceOf(nr);
      state.actions.push({ id: rowSeq++, title: ("Manter " + money(nr.monthly) + "/mês do aporte no orçamento da família (antes destinado a “" + lbl + "”)").slice(0, 160), priority: "media", owner: nr.owner, dep: "", due: "", cost: "", evidence: "Decisão de " + fdateBR(iso) + " ao excluir a meta “" + lbl + "”.", status: "nao_iniciada", next: "", source: src });
      state.commitments.push({ id: rowSeq++, text: "", kind: "aporte", value: nr.monthly, freq: "mensal", due: "", owner: nr.owner, include: true, source: src, review: nr.review });
      syncDecisionDocs(nr, "");
    }
    const opts = "A) Voltar para a aposentadoria: renda de " + money(income.aposentadoria) + "/mês.\nB) Passar para outra meta" + (target ? " (“" + target.label + "”): renda de " + money(income.meta) + "/mês." : ": não havia outra meta disponível.") + "\nC) Manter no orçamento da família: renda de " + money(income.fora) + "/mês.";
    state.memos.push({ id: rowSeq++, title: ("Destino do aporte após excluir “" + lbl + "”").slice(0, 160), frame: "planejamento", problem: ("A meta “" + lbl + "” foi excluída em " + fdateBR(iso) + " com uma decisão vigente de " + money(r.monthly) + "/mês do aporte da aposentadoria.").slice(0, 2000), evidence: "Renda projetada em R$ de hoje, estratégia Consumir a reserva.", alternatives: opts, chosen: (choice === "meta" ? "B" : choice === "fora" ? "C" : "A") + ". " + dest.charAt(0).toUpperCase() + dest.slice(1) + ".", assumptions: "Mesmas premissas do plano vigente.", risks: "", inaction: "Sem escolha, o valor continuaria saindo da aposentadoria sem destino definido.", owner: label(L_OWNER, r.owner), review: fdateBR(r.review), actionId: 0 });
    goalDel.goalId = null; goalDel.choice = "aposentadoria"; goalDel.target = null; trade.sig = ""; trade.formSig = "";
    ["goals", "actions", "memos", "commitments"].forEach(renderCards);
    saveNow(); renderAll();
    $("objToast").textContent = "Meta “" + lbl + "”: " + dest + ". O plano anterior está em Versões.";
  }

  /* ---------- vencimento: a decisão chegou ao fim do prazo acordado ----------
     Com retorno à aposentadoria: o valor volta, a ação fica concluída e o compromisso sai dos vigentes do IPS (continua na lista,
     desmarcado, como “Cumprido”). Com o valor mantido fora: ele passa ao orçamento da família até a aposentadoria, com ação e compromisso
     próprios. Antes, uma versão guarda o registro como estava. Roda ao abrir o plano e a cada renderização; só age uma vez por decisão. */
  function settleDecisions() {
    const now = new Date(), due = state.redirects.filter((r) => r.goalId > 0 && r.monthly > 0 && Engine.monthsLeft(r, now) === 0);
    if (!due.length) return false;
    snapshotVersion("Antes do vencimento: " + due.map((r) => r.goalLabel).join(", "), "Decisões como estavam antes do vencimento");   // sem espaço em Versões, o registro segue nas ações e compromissos
    const msgs = [];
    due.forEach((r) => {
      const src = Tradeoff.sourceOf(r), end = endLbl(r.endsOn), tag = ("concluida:" + src + ":" + r.endsOn).slice(0, 60), fora = r.after === "fora", rest = redRest(r);
      const note = "Concluída em " + end + ": " + money(r.monthly) + "/mês foram para “" + r.goalLabel + "” por " + r.months + " aportes; " +
        (fora ? "o valor segue fora da aposentadoria, no orçamento da família, até a aposentadoria (a aposentadoria segue com " + money(rest - r.monthly) + "/mês)." : "o valor voltou para a aposentadoria (" + money(rest) + "/mês).");
      state.actions.filter((x) => x.source === src).forEach((a) => { a.status = "concluida"; a.source = tag; a.next = (note + " " + a.next).slice(0, 400); });
      state.commitments.filter((x) => x.source === src).forEach((c) => { c.include = false; c.source = tag; c.text = ("Cumprido até " + end + ": " + c.text).slice(0, 300); });
      state.redirects = state.redirects.filter((x) => x.id !== r.id);
      if (fora) {
        const nr = { id: rowSeq++, goalId: 0, goalLabel: "Orçamento da família", monthly: r.monthly, months: 0, after: "fora", owner: r.owner, review: r.review, decidedOn: r.endsOn, endsOn: "", reviewedOn: "", words: r.words || "" };
        state.redirects.push(nr);
        const ns = Tradeoff.sourceOf(nr);
        state.actions.push({ id: rowSeq++, title: ("Manter " + money(nr.monthly) + "/mês do aporte no orçamento da família (depois de “" + r.goalLabel + "”)").slice(0, 160), priority: "media", owner: nr.owner, dep: "", due: "", cost: "", evidence: ("Decisão de " + fdateBR(r.decidedOn) + ": ao fim da meta, o valor fica fora da aposentadoria. " + note).slice(0, 2000), status: "em_curso", next: "", source: ns });
        state.commitments.push({ id: rowSeq++, text: "", kind: "aporte", value: nr.monthly, freq: "mensal", due: "", owner: nr.owner, include: true, source: ns, review: nr.review });
        syncDecisionDocs(nr, "");
      }
      msgs.push("“" + esc(r.goalLabel) + "”: " + money(r.monthly) + "/mês até " + end + "; " + (fora ? "o valor segue fora da aposentadoria, no orçamento da família" : "o valor voltou para a aposentadoria"));
    });
    // o compromisso geral do aporte, se foi gerado pelo sistema, passa a refletir o que voltou
    const cur = state.commitments.find((x) => x.source === "aporte_apos");
    if (cur && /redirecionados/.test(cur.text)) { const sug = Synthesis.commitments(Synthesis.context(state), { taxVisited: taxSeen() }).find((x) => x.source === "aporte_apos"); if (sug) { cur.text = sug.text; cur.value = sug.value; } }
    settledMsg = "<b>Decisão concluída no vencimento.</b> " + msgs.join("; ") + '. O registro está no Plano de ação, na lista de compromissos (desmarcado, como cumprido) e em Versões.';
    trade.sig = ""; trade.formSig = ""; trade.monthly = null;
    ["actions", "memos", "commitments"].forEach(renderCards);
    saveNow();
    return true;
  }

  let tradeRAF = 0;
  $("tradeRange").addEventListener("input", () => { trade.monthly = Number($("tradeRange").value) || 0; cancelAnimationFrame(tradeRAF); tradeRAF = requestAnimationFrame(() => renderTradeResults("range")); });
  $("tradeAmount").addEventListener("input", () => { trade.monthly = Engine.parseLocaleNumber($("tradeAmount").value); renderTradeResults("text"); });
  $("tradeAmount").addEventListener("blur", () => { $("tradeAmount").value = moneyField(trade.monthly || 0); });
  $("tradeExact").addEventListener("click", () => { const ev = tradeEval(); if (ev.ok) { trade.monthly = ev.pmt; renderTradeResults(); } });
  document.querySelectorAll('input[name="tradeAfter"]').forEach((x) => x.addEventListener("change", () => { trade.after = x.value; renderTradeResults(); }));
  $("tradeLeft").addEventListener("input", () => { const L = Math.round(Number($("tradeLeft").value)) || 0, n1 = Tradeoff.accMonths(state); $("tradeLeftHint").textContent = L >= 1 && L <= n1 ? "Vence em " + endLbl(monthsAheadISO(L)) + ". Até a aposentadoria cabem " + n1 + " aportes." : "Informe de 1 a " + n1 + "."; });
  $("tradeUseSentence").addEventListener("click", () => { const ev = tradeEval(); if (ev.ok) { $("tradeClientWords").value = Tradeoff.sentence(ev).slice(0, 1000); $("tradeClientWords").focus(); } });

  /* ================= ABA · CAIXA E DÍVIDAS ================= */
  const DEBT_FLAG = { sem_prestacao: "Sem prestação informada: a dívida não amortiza no modelo.", nao_amortiza: "A prestação não cobre os juros: o saldo cresce.", prazo_diverge: "O prazo informado difere do calculado com saldo, CET e prestação." };
  function renderCx() {
    const bs = Planning.balanco(state), fl = Planning.fluxo(state, bs), rs = Planning.reserva(state, fl, bs);
    const liabs = state.diag.bsLiabilities.filter((l) => l.balance > 0), extra = state.debtPlan.extra, altNet = altNetOf();
    $("altHint").textContent = "% a.a. nominal, já líquido de IR e custos. Em branco: usa o retorno nominal líquido das premissas (" + pct1(state.rates.nominal) + ").";
    $("cxBanner").innerHTML = liabs.length ? "" : '<div class="banner info">Nenhuma dívida com saldo cadastrada. Cadastre os passivos na aba Diagnóstico para comparar estratégias.</div>';
    const cmp = Debt.compare(liabs, extra), base = cmp.none, chk = Debt.consistency(liabs);

    $("cxKpis").innerHTML =
      tileHTML("Superávit sustentável", money(fl.surplus) + "/mês", fl.incomeRec > 0 ? pct1(fl.surplus / fl.incomeRec * 100) + " da renda recorrente" : "Sem renda recorrente", fl.surplus < 0 ? "neg" : "") +
      tileHTML("Dívidas", money(bs.totalLiab), liabs.length + (liabs.length === 1 ? " contrato" : " contratos")) +
      tileHTML("Prestações", money(bs.serviceDebt) + "/mês", fl.incomeRec > 0 ? pct1(bs.serviceDebt / fl.incomeRec * 100) + " da renda recorrente" : "—") +
      tileHTML("Quitação nos contratos", liabs.length ? durLabel(base.months) : "—", liabs.length && isFinite(base.months) ? "até " + ymLabel(base.months) : liabs.length ? "revise prestação, CET e saldo" : "sem dívidas");

    // cascata
    const cas = Debt.cascade({ surplus: fl.surplus, reserveGap: rs.gap, debts: liabs, altNetPct: altNet });
    const s1 = cssVar("--series-1"), s2 = cssVar("--series-2"), grey = cssVar("--grey-line");
    const total = cas.steps.reduce((t, x) => t + (x.months || 0), 0);
    let casHtml = '<div class="result-card"><h3>Se o superávit de ' + money(fl.surplus) + "/mês fosse direcionado, nesta ordem</h3>";
    if (fl.surplus <= 0) casHtml += '<div class="banner warn" style="margin-top:6px">Sem superávit sustentável: antes de qualquer ordem de prioridade, o orçamento precisa fechar.</div>';
    cas.steps.forEach((st, i) => {
      casHtml += '<div class="step-row"><div class="n">' + (i + 1) + '</div><div><div class="t">' + st.label + '</div><div class="d">' + esc(st.note) + '</div></div><div class="v">' + (st.done ? "Concluída" : money(st.amount) + "<small>" + (st.months === null ? "sem superávit" : "≈ " + fmtD(st.months, 1) + " meses") + "</small>") + "</div></div>";
    });
    casHtml += '<div class="step-row"><div class="n">3</div><div><div class="t">Metas e aposentadoria</div><div class="d">' + esc(cas.nextUses) + '</div></div><div class="v">' + (cas.freeAfter == null ? "—" : "a partir de " + ymLabel(cas.freeAfter)) + "</div></div>";
    if (fl.surplus > 0 && total > 0) {
      casHtml += '<div class="tl-bar">' + cas.steps.filter((x) => x.months).map((x) => '<span title="' + esc(x.label) + '" style="width:' + x.months / total * 100 + "%;background:" + (x.key === "reserva" ? s1 : s2) + '"></span>').join("") + '</div><div class="tl-legend"><span class="li"><span class="sw" style="background:' + s1 + '"></span>Reserva</span><span class="li"><span class="sw" style="background:' + s2 + '"></span>Dívidas caras</span></div>';
    }
    casHtml += '<div class="ind-meta" style="margin-top:10px">Prazos aproximados: dividem o valor de cada etapa pelo superávit, sem juros sobre os saldos. Dívida cara = CET acima do retorno líquido da alternativa (' + pct1(altNet) + " a.a.). O aporte atual da aposentadoria (" + money(state.cashflow.executed) + "/mês) faz parte desse superávit: redirecioná-lo é uma decisão, não algo automático.</div></div>";
    $("cxCascade").innerHTML = casHtml;

    // tabela de dívidas
    $("cxDebtTable").innerHTML = liabs.length ?
      '<div class="sens-wrap" style="margin-top:0"><div class="table-scroll"><table class="sens"><thead><tr><th class="l">Dívida</th><th>Saldo</th><th>CET a.a.</th><th>Prestação</th><th>Prazo informado</th><th>Prazo calculado</th><th class="l">Observação</th></tr></thead><tbody>' +
      liabs.map((l, i) => { const c = chk[i]; return '<tr><td class="l"><b>' + esc(l.label || "Dívida") + "</b></td><td>" + money(l.balance) + "</td><td>" + pct1(l.cet) + "</td><td>" + money(l.payment) + "</td><td>" + (l.months ? l.months + " meses" : "—") + "</td><td>" + (isFinite(c.impliedMonths) ? c.impliedMonths + " meses" : "Não quita") + '</td><td class="l">' + (c.flag ? '<span style="color:var(--status-warning)">' + DEBT_FLAG[c.flag] + "</span>" : "—") + "</td></tr>"; }).join("") +
      '<tr class="hl"><td class="l">Total</td><td>' + money(bs.totalLiab) + "</td><td></td><td>" + money(bs.serviceDebt) + "</td><td></td><td></td><td></td></tr></tbody></table></div></div>"
      : '<div class="empty-note">Sem dívidas cadastradas.</div>';

    // estratégias
    const keys = ["none", "avalanche", "bola", "fluxo"], sel = state.debtPlan.strategy;
    $("cxCompare").innerHTML = liabs.length ?
      '<div class="sens-wrap" style="margin-top:0"><p class="lead">Mesmo recurso extra de <b>' + money(extra) + "/mês</b>" + (extra > 0 ? "" : " (nenhum)") + ", mais as prestações das dívidas já quitadas, em cada estratégia. “Só as prestações atuais” é a referência." + (liabs.length < 2 ? " Com um único contrato as três estratégias coincidem; a diferença aparece com duas ou mais dívidas." : "") + "</p>" +
      '<div class="table-scroll"><table class="sens"><thead><tr><th class="l">Estratégia</th><th>Quita em</th><th>Juros totais</th><th>Juros poupados</th><th>Tempo poupado</th></tr></thead><tbody>' +
      keys.map((k) => { const r = cmp[k]; return '<tr class="' + (k === sel ? "hl" : "") + '"><td class="l"><b>' + Debt.STRATEGY_INFO[k].label + '</b><br><small style="color:var(--ink-muted)">' + Debt.STRATEGY_INFO[k].desc + "</small></td><td>" + (r.never ? "Não quita" : durLabel(r.months) + "<br><small style=\"color:var(--ink-muted)\">" + ymLabel(r.months) + "</small>") + "</td><td>" + (r.never ? "—" : money(r.totalInterest)) + "</td><td>" + (r.interestSaved == null || k === "none" ? "—" : '<span class="pos">' + money(r.interestSaved) + "</span>") + "</td><td>" + (r.monthsSaved == null || k === "none" ? "—" : r.monthsSaved + " meses") + "</td></tr>"; }).join("") +
      '</tbody></table></div><div class="ledger-note">Juros e prazos nominais, com CET e prestação constantes. A avalanche minimiza o juro total; a bola de neve e o fluxo de caixa trocam um pouco de juro por disciplina ou por alívio mensal. Confira multas, tarifas e a regra de abatimento proporcional de juros do contrato antes de amortizar.</div></div>'
      : "";
    const cvEl = $("chartDebt").parentNode;
    if (!liabs.length) { cvEl.style.display = "none"; if (charts.debt) { charts.debt.destroy(); charts.debt = null; } }
    else {
      cvEl.style.display = "";
      const cols = { none: cssVar("--grey-line"), avalanche: s1, bola: s2, fluxo: cssVar("--series-3") }, ink = cssVar("--ink-secondary");
      const maxLen = Math.min(240, Math.max(...keys.map((k) => cmp[k].series.length)));
      const pad = (arr) => Array.from({ length: maxLen }, (_, i) => (i < arr.length ? Math.round(arr[i]) : 0));
      mount("debt", "chartDebt", {
        type: "line",
        data: { labels: Array.from({ length: maxLen }, (_, i) => i), datasets: keys.map((k) => ({ label: Debt.STRATEGY_INFO[k].label.split(" (")[0], data: pad(cmp[k].series), borderColor: cols[k], borderWidth: k === sel ? 3 : 1.8, borderDash: k === "none" ? [5, 3] : [], pointRadius: 0, tension: 0.1 })) },
        options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
          scales: { x: Object.assign({ title: { display: true, text: "Meses a partir de hoje", color: ink, font: { size: 11 } } }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 10 } }), y: Object.assign({}, axisStyle(), { beginAtZero: true, ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
          plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 3, font: { size: 11.5 } } }, tooltip: { callbacks: { title: (it) => "Mês " + it[0].label, label: (it) => it.dataset.label + ": " + money(it.raw) } } } }
      });
    }

    // amortizar × investir
    const pickEl = $("aoiPick");
    pickEl.innerHTML = liabs.map((l) => '<option value="' + l.id + '"' + (l.id === state.debtPlan.pickId ? " selected" : "") + ">" + esc((l.label || "Dívida") + " · " + money(l.balance)) + "</option>").join("") || "<option>Sem dívidas</option>";
    const pick = liabs.find((l) => l.id === state.debtPlan.pickId) || liabs[0];
    if (!pick) { $("cxAoi").innerHTML = ""; return; }
    const r = Debt.amortizeOrInvest(pick, state.debtPlan.lump, altNet);
    if (!r.ok) { $("cxAoi").innerHTML = '<div class="banner warn">' + esc(r.reason) + "</div>"; return; }
    const vb = { amortizar: ["info", "<b>Amortizar rende mais.</b> A dívida custa " + pct1(pick.cet) + " a.a. e a alternativa rende " + pct1(altNet) + " a.a. líquidos: quitar é um retorno certo, sem oscilação."], investir: ["warn", "<b>A dívida é mais barata que a alternativa.</b> Com CET de " + pct1(pick.cet) + " contra " + pct1(altNet) + " líquidos esperados, manter a dívida e investir tende a render mais, mas o retorno do investimento não é garantido e a dívida é."], indiferente: ["info", "<b>Empate.</b> Custo da dívida e retorno esperado praticamente iguais; decidam pela liquidez e pela tranquilidade."] }[r.verdict];
    $("cxAoi").innerHTML = '<div class="banner ' + vb[0] + '">' + vb[1] + "</div>" +
      '<div class="result-card"><h3>' + esc(pick.label || "Dívida") + ": " + money(r.lump) + "</h3>" +
      irRow("Prazo do contrato hoje", durLabel(r.months)) + irRow("Prazo se amortizar", durLabel(r.monthsAfter)) + irRow("Juros poupados ao amortizar", money(r.interestSaved), "good") +
      irRow("Patrimônio ao fim do prazo: amortizar e investir a prestação liberada", money(r.wealthAmortize)) +
      irRow("Patrimônio ao fim do prazo: investir o valor e manter a dívida", money(r.wealthInvest)) +
      irRow("Diferença a favor de " + (r.diff >= 0 ? "amortizar" : "investir"), money(Math.abs(r.diff)), "total " + (r.diff >= 0 ? "good" : "bad")) +
      irRow("Retorno líquido da alternativa que empataria", pct2(r.breakEvenPct) + " a.a.") + "</div>" +
      '<div class="note-box"><b>Antes de decidir:</b><ul><li>A reserva de contingência precisa estar completa' + (rs.gap > 0 ? " (hoje faltam " + money(rs.gap) + ")" : "") + ": amortizar com a reserva incompleta troca juro por risco de nova dívida cara.</li><li>Confirme no contrato multa, tarifas e como o banco abate os juros na quitação antecipada.</li><li>Valores nominais, retorno constante e sem imposto sobre ganhos além do informado. O comparativo ignora a liquidez perdida ao amortizar.</li></ul></div>";
  }

  /* ================= ABA · PROTEÇÃO ================= */
  function protCard(title, r, sub, kind) {
    const have = kind === "death" ? state.protect.existingLife : kind === "illness" ? state.protect.existingIll : state.protect.existingDisab;
    const st = { ok: ["good", "Coberta"], warn: ["warning", "Cobertura parcial"], crit: ["critical", "Lacuna relevante"], na: ["neutral", "Sem necessidade calculada"] }[r.status];
    const color = { ok: "status-good", warn: "status-warning", crit: "status-critical", na: "ink-muted" }[r.status];
    const cov = r.coverage == null ? 0 : Math.min(100, r.coverage * 100);
    return '<div class="panel"><h3>' + title + '</h3><div class="sub">' + sub + "</div>" +
      '<div class="gapnum ' + (r.gap > 0 ? (r.status === "warn" ? "warn" : "bad") : "good") + '">' + (r.gap > 0 ? money(r.gap) : "Sem lacuna") + '</div><div class="sub-note">' + (r.gap > 0 ? "capital que falta" : "recursos cobrem a necessidade estimada") + "</div>" +
      '<div class="meter"><div class="track" style="background:var(--surface-2)"></div><div class="fill" style="width:' + cov + "%;background:var(--" + color + ')"></div></div>' +
      '<div style="margin-bottom:10px"><span class="badge ' + st[0] + '">' + st[1] + '</span> <span class="sub-note">' + (r.coverage == null ? "" : "recursos cobrem " + Math.round(r.coverage * 100) + "% da necessidade") + "</span></div>" +
      r.parts.filter((p) => p.value > 0).map((p) => irRow(esc(p.label), money(p.value))).join("") + irRow("<b>Necessidade total</b>", "<b>" + money(r.need) + "</b>") +
      irRow("(−) Recursos disponíveis", "−" + money(r.resources - have)) +
      irRow("(−) Cobertura já contratada", "−" + money(have)) + "</div>";
  }
  function renderProt() {
    const bs = Planning.balanco(state), fl = Planning.fluxo(state, bs);
    const v = Engine.validate(state), an = v.errors.length ? null : Engine.analyze(state, 0);
    const g = Goals.analyze(state, fl, bs, new Date(), an), r = Protection.analyze(state, { fl, bs, goals: g }), p = state.protect;
    const chip = (t, x) => '<span class="sum-chip"><span>' + t + "</span><b class=\"" + (x.gap > 0 ? "neg" : "pos") + "\">" + (x.gap > 0 ? "lacuna " + money(x.gap) : "sem lacuna") + "</b></span>";
    $("protSticky").innerHTML = chip("Morte", r.death) + chip("Invalidez", r.disability) + chip("Doença grave", r.illness) + '<span class="sum-chip"><span>Recursos</span><b>' + money(r.death.resources - p.existingLife) + "</b></span>";
    $("protKpis").innerHTML =
      tileHTML("Lacuna em caso de morte", r.death.gap > 0 ? money(r.death.gap) : "Sem lacuna", "necessidade " + money(r.death.need), r.death.gap > 0 ? "neg" : "") +
      tileHTML("Lacuna em caso de invalidez", r.disability.gap > 0 ? money(r.disability.gap) : "Sem lacuna", "necessidade " + money(r.disability.need), r.disability.gap > 0 ? "neg" : "") +
      tileHTML("Recursos que a família usaria", money(r.death.resources - p.existingLife), "reserva e outros objetivos" + (r.inputs.retirementShare > 0 ? " + " + money(r.inputs.retirementShare) + " da aposentadoria" : "")) +
      tileHTML("Cobertura já contratada", money(p.existingLife), "morte · invalidez " + money(p.existingDisab) + " · doença grave " + money(p.existingIll));
    $("protResult").innerHTML = '<div class="prot-grid">' + protCard("Em caso de morte", r.death, "Dinheiro para a família manter o rumo sem a renda de quem falece.", "death") + protCard("Em caso de doença grave", r.illness, "Dinheiro para atravessar o tratamento sem a renda do trabalho e sem mexer na aposentadoria.", "illness") + protCard("Em caso de invalidez", r.disability, "Dinheiro para sustentar a casa e o cuidado até a aposentadoria.", "disab") + "</div>";
    $("protNotes").innerHTML = '<div class="note-box"><b>Premissas usadas.</b><ul>' +
      "<li>Despesa mensal do Diagnóstico: " + money(r.inputs.expense) + "; em caso de morte a família mantém " + pct1(p.needPct) + " (" + money(r.death.monthlyNeed + p.survivorIncome + p.pension) + "/mês), com renda de quem fica de " + money(p.survivorIncome) + (p.pension ? " e benefício de " + money(p.pension) : "") + " → reposição de " + money(r.death.monthlyNeed) + "/mês por " + p.supportYears + " anos.</li>" +
      "<li>Em caso de invalidez a família mantém 100% do custo de vida (" + money(r.inputs.expense) + "/mês) até a aposentadoria (" + r.disability.yearsToRetire + " anos), com renda de quem fica" + (p.disabPension ? " e benefício de " + money(p.disabPension) : "") + " → reposição de " + money(r.disability.monthlyGap) + "/mês" + (p.careMonthly ? ", mais " + money(p.careMonthly) + "/mês de cuidados por " + p.careYears + " anos" : "") + ".</li>" +
      "<li>Em caso de doença grave: " + p.illMonths + " meses de custo de vida, descontada a renda de quem fica" + (p.illExtra > 0 ? ", mais " + money(p.illExtra) + " de despesas não cobertas" : "; nenhuma despesa médica extra informada") + ". Os três eventos são alternativas: não some as lacunas.</li>" +
      "<li>Rendas futuras trazidas a valor presente à taxa real de " + pct1(p.rate) + " a.a. Tudo em R$ de hoje.</li>" +
      "<li>Recursos considerados: reserva e recursos de outros objetivos (exceto bens ilíquidos) = " + money(r.inputs.liquidUsable) + (p.usePct > 0 ? ", mais " + pct1(p.usePct) + " do capital de aposentadoria" : "; o capital de aposentadoria não é tocado") + ".</li></ul>" +
      "<b>Limites.</b><ul><li>Estimativa por necessidade, não é cálculo atuarial nem oferta de cobertura. Pensão por morte, benefícios por incapacidade e coberturas existentes devem ser confirmados nos documentos.</li><li>Não considera inflação médica acima da geral, mudanças na família, nem a necessidade de proteger a renda do cônjuge em caso de invalidez dele.</li><li>Escolher e contratar cobertura é uma etapa à parte, com profissional habilitado (corretor de seguros). Este material não indica produto.</li></ul></div>";
  }

  /* ================= ABA · VERSÕES ================= */
  let verSel = { a: null, b: "cur" };
  const fmtVal = (fmt, v, h) => {
    if (v == null) return "—";
    switch (fmt) {
      case "money": return money(v);
      case "num1": return fmtD(v, 1);
      case "pct0": return Math.round(v) + "%";
      case "pct": return pct2(v);
      case "age": return h != null && v > h ? "Não esgota até " + h : Math.round(v) + " anos";
      case "months": return durLabel(v);
      case "int": return String(v);
      case "bool": return v ? "Sim" : "Não";
      default: return String(v);
    }
  };
  const fmtDelta = (fmt, d) => (d == null ? "—" : fmt === "money" ? signed(d, money) : fmt === "pct0" ? signed(d, (x) => Math.round(x) + " p.p.") : fmt === "num1" ? signed(d, (x) => fmtD(x, 1)) : fmt === "age" ? signed(d, (x) => Math.round(x) + " anos") : fmt === "months" ? signed(d, (x) => Math.round(x) + " meses") : signed(d, (x) => String(x)));
  const fmtDate = (iso) => { if (!iso) return "—"; const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
  const verState = (id) => (id === "cur" ? state : (state.versions.find((v) => String(v.id) === String(id)) || {}).state);
  const verName = (id) => (id === "cur" ? "Plano atual" : ((state.versions.find((v) => String(v.id) === String(id)) || {}).name || "—"));

  function renderVer() {
    const vers = state.versions;
    if (verSel.a != null && verSel.a !== "cur" && !vers.some((v) => String(v.id) === String(verSel.a))) verSel.a = null;
    if (verSel.b !== "cur" && !vers.some((v) => String(v.id) === String(verSel.b))) verSel.b = "cur";
    if (verSel.a == null) verSel.a = vers.length ? String(vers[vers.length - 1].id) : "cur";
    const opts = (cur) => '<option value="cur">Plano atual (não salvo)</option>' + vers.slice().reverse().map((v) => '<option value="' + v.id + '">' + esc(v.name) + " · " + fmtDate(v.date) + "</option>").join("");
    $("verPickA").innerHTML = opts(); $("verPickA").value = String(verSel.a);
    $("verPickB").innerHTML = opts(); $("verPickB").value = String(verSel.b);

    $("verList").innerHTML = vers.length ? vers.slice().reverse().map((v) =>
      '<div class="ver-row"><div><div class="vn">' + esc(v.name) + (v.auto ? ' <span class="badge neutral">automática</span>' : "") + '</div><div class="vm">' + fmtDate(v.date) + (v.note ? " · " + esc(v.note) : "") + " · " + (v.state.client.name ? esc(v.state.client.name) + " · " : "") + "patrimônio líquido " + money(Planning.balanco(v.state).net) + '</div></div><div class="vb no-pdf"><button class="btn-small" type="button" data-vcmp="' + v.id + '">Comparar com o atual</button><button class="btn-small" type="button" data-vrest="' + v.id + '">Restaurar</button><button class="btn-danger" type="button" data-vdel="' + v.id + '">Excluir</button></div></div>').join("")
      : '<div class="empty-note">Nenhuma versão salva ainda. Salve a primeira antes de mudar premissas.</div>';
    $("verList").querySelectorAll("[data-vcmp]").forEach((b) => b.addEventListener("click", () => { verSel = { a: b.dataset.vcmp, b: "cur" }; renderVer(); $("verCompare").scrollIntoView({ block: "nearest" }); }));
    $("verList").querySelectorAll("[data-vrest]").forEach((b) => armed(b, "Clique de novo: substituir o plano atual", () => restoreVersion(b.dataset.vrest)));
    $("verList").querySelectorAll("[data-vdel]").forEach((b) => armed(b, "Clique de novo: excluir", () => { state.versions = state.versions.filter((x) => String(x.id) !== b.dataset.vdel); saveNow(); renderVer(); }));

    const sa = verState(verSel.a), sb = verState(verSel.b);
    if (!sa || !sb) { $("verCompare").innerHTML = ""; return; }
    if (verSel.a === verSel.b) { $("verCompare").innerHTML = '<div class="banner info">Escolha duas versões diferentes para comparar.</div>'; return; }
    const rows = Versions.compare(sa, sb, new Date()), ch = Versions.changes(sa, sb);
    const badge = { better: '<span class="badge good">melhor</span>', worse: '<span class="badge critical">pior</span>', changed: '<span class="badge neutral">mudou</span>', same: "—" };
    const better = rows.filter((r) => r.verdict === "better").length, worse = rows.filter((r) => r.verdict === "worse").length;
    $("verCompare").innerHTML = '<div class="sens-wrap" style="margin-top:0"><p class="lead"><b>' + esc(verName(verSel.a)) + "</b> → <b>" + esc(verName(verSel.b)) + "</b>: " + better + " indicador(es) melhoraram, " + worse + " pioraram. “Melhor” e “pior” seguem o sentido de cada indicador (mais patrimônio é melhor; mais dívida, pior).</p>" +
      '<div class="table-scroll"><table class="sens"><thead><tr><th class="l">Indicador</th><th>' + esc(verName(verSel.a)) + "</th><th>" + esc(verName(verSel.b)) + "</th><th>Variação</th><th>Leitura</th></tr></thead><tbody>" +
      rows.map((r) => "<tr><td class=\"l\">" + r.label + "</td><td>" + fmtVal(r.fmt, r.a, r.ha) + "</td><td>" + fmtVal(r.fmt, r.b, r.hb) + '</td><td class="delta ' + (r.verdict === "better" ? "better" : r.verdict === "worse" ? "worse" : "") + '">' + fmtDelta(r.fmt, r.delta) + "</td><td>" + badge[r.verdict] + "</td></tr>").join("") + "</tbody></table></div></div>" +
      '<div class="sens-wrap"><h4>O que mudou nas premissas e nos cadastros</h4>' + (ch.length ?
        '<div class="table-scroll"><table class="sens"><thead><tr><th class="l">Item</th><th>Antes</th><th>Depois</th></tr></thead><tbody>' + ch.map((c) => '<tr><td class="l">' + esc(c.label) + "</td><td>" + (c.fmt === "text" && c.a == null ? "—" : esc(fmtVal(c.fmt, c.a))) + "</td><td>" + (c.fmt === "text" && c.b == null ? "—" : esc(fmtVal(c.fmt, c.b))) + "</td></tr>").join("") + "</tbody></table></div>"
        : '<p class="lead">Nenhuma premissa ou cadastro mudou entre as duas versões.</p>') + "</div>";
  }
  function restoreVersion(id) {
    const v = state.versions.find((x) => String(x.id) === String(id)); if (!v) return;
    const msg = $("verToast");
    if (state.versions.length >= Engine.MAX_VERSIONS) { const i = state.versions.findIndex((x) => x.auto); if (i >= 0) state.versions.splice(i, 1); }
    if (state.versions.length < Engine.MAX_VERSIONS) state.versions.push(Versions.make(state, "Antes de restaurar “" + v.name + "”", "Cópia automática do plano atual", new Date().toISOString(), true));
    else msg.textContent = "Lista cheia: não foi possível criar a cópia automática do plano atual.";
    const restored = Versions.restoreState(v, state.versions);
    applyState(Engine.normalizeState(restored));
    $("verToast").textContent = "Versão restaurada. O plano anterior foi guardado como versão automática.";
  }
  $("btnVerSave").addEventListener("click", () => {
    const toast = $("verToast");
    if (state.versions.length >= Engine.MAX_VERSIONS) { toast.textContent = "Limite de " + Engine.MAX_VERSIONS + " versões: exclua uma antes de salvar."; return; }
    const v = Versions.make(state, $("verName").value.trim(), $("verNote").value.trim(), new Date().toISOString(), false);
    state.versions.push(v); $("verName").value = ""; $("verNote").value = "";
    verSel = { a: String(v.id), b: "cur" };
    saveNow(); renderVer(); toast.textContent = "Versão “" + v.name + "” salva.";
  });
  $("verPickA").addEventListener("change", () => { verSel.a = $("verPickA").value; renderVer(); });
  $("verPickB").addEventListener("change", () => { verSel.b = $("verPickB").value; renderVer(); });

  /* ================= APOSENTADORIA · fases de gasto e IR no resgate ================= */
  function renderPhases() {
    const on = state.phases.on, off = cloneState(state); off.phases.on = false;
    const aOff = Engine.analyze(off, 0), aOn = Engine.analyze(state, 0), prof = Engine.spendingProfile(state);
    const covTxt = (a) => (a.consume.coverage == null ? "—" : Math.round(a.consume.coverage * 100) + "%");
    $("phaseResult").innerHTML = (on && !state.phaseRows.length ? '<div class="banner warn">O gasto por fases está ativo, mas não há nenhuma fase cadastrada.</div>' : "") +
      '<div class="kpi-row" style="margin-bottom:14px">' +
      tileHTML("Gasto desejado no início", money(state.cashflow.desiredWithdrawal) + "/mês", "aos " + state.profile.retireAge + " anos, em R$ de hoje") +
      tileHTML("Cobertura sem fases", covTxt(aOff), "gasto constante até o fim") +
      tileHTML("Cobertura com as fases", on ? covTxt(aOn) : "Desativado", on ? "efeito: " + signed((aOn.consume.coverage - aOff.consume.coverage) * 100, (x) => Math.round(x) + " p.p.") : "ative o interruptor para aplicar") +
      tileHTML("Aporte adicional", on ? (isFinite(aOn.consume.X) ? money(aOn.consume.X) + "/mês" : "Inviável") : (isFinite(aOff.consume.X) ? money(aOff.consume.X) + "/mês" : "Inviável"), on ? "sem fases: " + (isFinite(aOff.consume.X) ? money(aOff.consume.X) + "/mês" : "inviável") : "estratégia consumir a reserva") + "</div>" +
      '<div class="chart-box"><h3>Gasto e origem do dinheiro ao longo da aposentadoria</h3><div class="sub">R$ de hoje por mês. A parte escura vem da carteira; a clara, de renda como INSS e aluguéis.</div><div class="cv"><canvas id="chartPhase"></canvas></div></div>';
    const ink = cssVar("--ink-secondary"), s1 = cssVar("--series-1"), s2 = cssVar("--series-2");
    mount("phase", "chartPhase", {
      type: "bar",
      data: { labels: prof.map((r) => r.age), datasets: [
        { label: "Renda da aposentadoria", data: prof.map((r) => Math.min(r.income, r.spend)), backgroundColor: s2, stack: "a" },
        { label: "Saque da carteira", data: prof.map((r) => r.draw), backgroundColor: s1, stack: "a" }
      ] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
        scales: { x: Object.assign({ stacked: true, title: { display: true, text: "Idade", color: ink, font: { size: 11 } } }, axisStyle(), { grid: { display: false }, ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 14 } }), y: Object.assign({ stacked: true }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
        plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 8, font: { size: 11.5 } } }, tooltip: { callbacks: { title: (it) => "Idade " + it[0].label, footer: (it) => "Gasto: " + money(prof[it[0].dataIndex].spend), label: (it) => it.dataset.label + ": " + money(it.raw) } } } }
    });
  }

  const REG_ROWS = [["até 2 anos", 0.35], ["2 a 4 anos", 0.30], ["4 a 6 anos", 0.25], ["6 a 8 anos", 0.20], ["8 a 10 anos", 0.15], ["mais de 10 anos", 0.10]];
  function renderTax() {
    const on = state.retTax.on, tx = taxOf(), off = cloneState(state); off.retTax.on = false;
    const aOff = Engine.analyze(off, 0), aOn = Engine.analyze(state, 0), prof = Engine.spendingProfile(state), p0 = prof[0] || { draw: 0 };
    const gross = tx.tau < 1 ? p0.draw / (1 - tx.tau) : p0.draw;
    $("taxResult").innerHTML =
      (on && !state.taxRows.length && state.retTax.manual == null ? '<div class="banner warn">O IR sobre o resgate está ativo, mas não há estrutura cadastrada nem alíquota manual: nenhum IR foi aplicado.</div>' : "") +
      '<div class="kpi-row" style="margin-bottom:14px">' +
      tileHTML("IR efetivo estimado", pct1(tx.tau * 100), tx.manual ? "alíquota manual" : tx.parts.length ? "média ponderada de " + tx.parts.length + " linha(s)" : "sem estrutura cadastrada") +
      tileHTML("Padrão de vida sustentável", money(on ? aOn.consume.maxSpend : aOff.consume.maxSpend) + "/mês", on ? "sem IR: " + money(aOff.consume.maxSpend) + "/mês" : "sem considerar IR") +
      tileHTML("Cobertura", on ? (aOn.consume.coverage == null ? "—" : Math.round(aOn.consume.coverage * 100) + "%") : "Desativado", on ? "sem IR: " + (aOff.consume.coverage == null ? "—" : Math.round(aOff.consume.coverage * 100) + "%") : "ative o interruptor para aplicar") +
      tileHTML("Saque bruto no 1º ano", money(gross) + "/mês", "para " + money(p0.draw) + "/mês líquidos da carteira") + "</div>" +
      (tx.parts.length ? '<div class="sens-wrap" style="margin-top:0"><div class="table-scroll"><table class="sens"><thead><tr><th class="l">Linha</th><th class="l">Tipo</th><th>Valor</th><th>Base tributável</th><th>Alíquota</th><th>IR estimado</th><th class="l">Regra usada</th></tr></thead><tbody>' +
        tx.parts.map((x) => '<tr><td class="l"><b>' + esc(x.label) + '</b></td><td class="l">' + label(L_TAXKIND, x.kind) + "</td><td>" + money(x.value) + "</td><td>" + money(x.base) + "</td><td>" + pct1(x.rate * 100) + "</td><td>" + money(x.tax) + '</td><td class="l">' + esc(x.note) + "</td></tr>").join("") +
        '<tr class="hl"><td class="l">Total</td><td></td><td>' + money(tx.value) + "</td><td></td><td>" + pct1(tx.tau * 100) + "</td><td>" + money(tx.tax) + "</td><td></td></tr></tbody></table></div>" +
        '<div class="ledger-note">Tabela regressiva (PGBL e VGBL): ' + REG_ROWS.map((r) => r[0] + " " + Math.round(r[1] * 100) + "%").join(" · ") + ". Dedução do IR no cálculo: aplicado ao saque líquido da carteira (a renda de INSS e semelhantes não entra). Estimativa, sem o ajuste anual e sem o IR dos rendimentos durante a acumulação.</div></div>" : "");
  }

  /* ================= ABA · SUCESSÃO ================= */
  function renderSucc() {
    const bs = Planning.balanco(state), r = Succession.analyze(state, { bs }), c = state.succ;
    const s1 = cssVar("--series-1"), s2 = cssVar("--series-2"), s3 = cssVar("--series-3"), grey = cssVar("--grey-line");
    $("succCommonRow").style.display = c.regime === "comunhao_parcial" && c.spouse ? "" : "none";
    $("succBracketBox").style.display = c.itcmdMode === "faixas" ? "" : "none"; $("succRateRow").style.display = r.byBracket ? "none" : "";
    const rateTxt = r.byBracket ? pct1(r.itcmdRate) + " em média, por faixas" : pct1(c.itcmd);
    $("succPensionHint").textContent = "Em branco: soma os ativos cujo nome indica PGBL, VGBL ou previdência (hoje " + money(r.pensionAuto) + ").";
    const chip = (t, v, cls) => '<span class="sum-chip"><span>' + t + "</span><b" + (cls ? ' class="' + cls + '"' : "") + ">" + v + "</b></span>";
    $("succSticky").innerHTML = chip("Custo estimado", money(r.total)) + chip("Liquidez fora do inventário", money(r.liquidOutside)) + chip(r.gap > 0 ? "Lacuna de caixa" : "Folga", money(r.gap > 0 ? r.gap : r.liquidOutside - r.total), r.gap > 0 ? "neg" : "pos");
    $("succKpis").innerHTML =
      tileHTML("Monte-mor líquido", money(r.monte), "ativos − previdência − dívidas") +
      tileHTML("Custo estimado", money(r.total), r.totalPct == null ? "—" : pct1(r.totalPct) + " do monte-mor") +
      tileHTML("Liquidez fora do inventário", money(r.liquidOutside), "previdência " + money(r.pension) + " + cobertura de morte " + money(r.life)) +
      (r.gap > 0 ? tileHTML("Lacuna de caixa", money(r.gap), "custo − liquidez fora do inventário", "neg") : tileHTML("Folga de caixa", money(r.liquidOutside - r.total), "a liquidez fora do inventário cobre o custo"));

    $("succFlow").innerHTML = '<div class="result-card"><h3>Da herança à base do imposto</h3>' +
      irRow("Ativos totais <small>(Diagnóstico)</small>", money(r.assets)) +
      irRow("(−) Previdência privada <small>(paga aos beneficiários, fora do inventário)</small>", "−" + money(r.pension)) +
      irRow("(−) Dívidas", "−" + money(r.debts)) +
      irRow("<b>Monte-mor líquido</b>", "<b>" + money(r.monte) + "</b>") +
      (r.community ? irRow("(−) Meação do cônjuge <small>(" + Succession.REGIME_LABEL[c.regime].toLowerCase() + (c.regime === "comunhao_parcial" ? ", " + pct1(c.commonPct) + " em comum" : "") + ")</small>", "−" + money(r.meacao)) : irRow("Meação do cônjuge <small>(" + (c.spouse ? Succession.REGIME_LABEL[c.regime].toLowerCase() : "sem cônjuge") + ")</small>", money(0))) +
      irRow("Base de cálculo do ITCMD", money(r.base), "total") +
      (c.heirs > 0 ? '<div class="ind-meta" style="margin-top:8px">Com herdeiros necessários, ' + money(r.legitima) + " (50% da herança, isto é, do monte líquido menos a meação) é a parte indisponível, a legítima. " + c.heirs + (c.heirs === 1 ? " herdeiro informado." : " herdeiros informados.") + "</div>" : "") + "</div>";

    $("succCosts").innerHTML = '<div class="two-col"><div class="panel"><h3>Custos estimados do inventário</h3>' +
      stackBar([{ label: "ITCMD", value: r.itcmd, color: s1 }, { label: "Honorários", value: r.fees, color: s2 }, { label: "Custas", value: r.costs, color: s3 }, { label: "Manutenção dos bens", value: r.carry, color: grey }]) +
      '<div style="margin-top:10px">' + r.parts.map((p) => irRow(esc(p.label) + (p.key === "itcmd" ? " <small>(" + rateTxt + (r.byBracket ? ", " + r.shares + (r.shares === 1 ? " quinhão" : " quinhões") + " de " + money(r.base / r.shares) : " sobre a base") + ")</small>" : p.key === "fees" ? " <small>(" + pct1(c.fees) + " do monte)</small>" : p.key === "costs" ? " <small>(" + pct1(c.costs) + " do monte)</small>" : " <small>(" + money(c.carry) + " × " + c.months + " meses)</small>"), money(p.value))).join("") + irRow("Total", money(r.total), "total bad") + "</div></div>" +
      '<div class="panel"><h3>Caixa para pagar</h3>' +
      irRow("Previdência privada <small>(fora do inventário)</small>", money(r.pension)) + irRow("Cobertura de morte já contratada <small>(aba Proteção)</small>", money(r.life)) + irRow("Liquidez fora do inventário", money(r.liquidOutside)) + irRow("Custo estimado", money(r.total)) +
      (r.gap > 0 ? irRow("Lacuna imediata de caixa", money(r.gap), "total bad") : irRow("Folga de caixa", money(r.liquidOutside - r.total), "total good")) +
      '<div class="ind-meta" style="margin-top:10px">Contas e investimentos no nome de quem falece (' + money(r.liquidInside) + " em liquidez imediata ou curta) em geral ficam bloqueados até a autorização do inventário" + (r.gap > 0 ? (r.gapAfterRelease > 0 ? ", e mesmo depois dela não cobririam toda a lacuna" : ": depois dela cobririam a lacuna, mas a família passaria o período sem esse caixa") : "") + ". Bens ilíquidos (imóveis, participações) são " + pct1(r.illiquidShare) + " do patrimônio no inventário: se a liquidez faltar, a alternativa passa a ser vender bens sob pressão de prazo.</div></div></div>";

    const sens = Succession.sensitivity(state, { bs });
    $("succSens").innerHTML = '<div class="sens-wrap" style="margin-top:0"><p class="lead">A alíquota do ITCMD é fixada pelo estado e pode ser progressiva. Veja quanto o custo e a lacuna mudam dentro da faixa usual; as demais premissas ficam como estão.</p><div class="table-scroll"><table class="sens"><thead><tr><th class="l">ITCMD</th><th>Custo total</th><th>% do monte-mor</th><th>Lacuna de caixa</th></tr></thead><tbody>' +
      sens.map((x) => '<tr class="' + (!r.byBracket && Math.abs(x.itcmd - c.itcmd) < 1e-9 ? "hl" : "") + '"><td class="l">' + x.itcmd + "%" + (!r.byBracket && Math.abs(x.itcmd - c.itcmd) < 1e-9 ? " (premissa atual)" : "") + "</td><td>" + money(x.total) + "</td><td>" + (x.totalPct == null ? "—" : pct1(x.totalPct)) + "</td><td>" + (x.gap > 0 ? '<span class="neg">' + money(x.gap) + "</span>" : "sem lacuna") + "</td></tr>").join("") + "</tbody></table></div></div>";

    $("succNotes").innerHTML = '<div class="note-box"><b>Premissas usadas.</b><ul>' +
      "<li>" + (c.spouse ? "Há cônjuge sobrevivente; regime: " + Succession.REGIME_LABEL[c.regime].toLowerCase() + (c.regime === "comunhao_parcial" ? " (" + pct1(c.commonPct) + " do patrimônio em comum)" : "") + "." : "Sem cônjuge sobrevivente: não há meação.") + "</li>" +
      "<li>ITCMD de " + rateTxt + " sobre a base (sem a meação)" + (r.byBracket ? ", supondo quinhões iguais entre os herdeiros" : "") + "; honorários de " + pct1(c.fees) + " e custas de " + pct1(c.costs) + " sobre o monte-mor; inventário de " + c.months + " meses, com " + money(c.carry) + "/mês para manter os bens.</li>" +
      "<li>Previdência privada e cobertura de morte tratadas como pagas a beneficiários, fora do inventário e sem ITCMD.</li></ul>" +
      "<b>Limites.</b><ul>" +
      "<li>Estimativa de ordem de grandeza, não cálculo de inventário. O tratamento de previdência e de capital segurado pelo ITCMD, o regime de bens e as tabelas de honorários variam por estado, comarca e decisão judicial.</li>" +
      "<li>Não considera imposto de renda sobre ganho de capital em bens transmitidos, dívidas ocultas, partilha de empresas, bens no exterior nem planejamento prévio (doação, testamento, estruturas societárias): são matéria jurídica e tributária específica, com advogado e contador.</li>" +
      "<li>Planejamento sucessório não é recomendação de produto. Este material não indica instrumentos nem valores mobiliários.</li></ul></div>";
  }
  armed($("succRN"), "Clique de novo: substituir as faixas", () => { const P = Succession.BRACKET_PRESETS.RN; state.succ.brackets = P.rows.map((x) => Object.assign({ id: rowSeq++ }, x)); renderCards("brackets"); renderAll(); scheduleSave(); $("succToast").textContent = P.label + ": " + P.source + ". Conferida só em fontes secundárias, e há notícia de lei estadual nova para 2026: confirme na SEFAZ-RN antes de usar."; });
  const succPreset = (k) => () => { Object.assign(state.succ, { fees: Succession.PRESETS[k].fees, costs: Succession.PRESETS[k].costs, months: Succession.PRESETS[k].months }); fillAll(); renderAll(); scheduleSave(); $("succToast").textContent = "Aplicado: " + Succession.PRESETS[k].label + ". São pontos de partida; confirme com o advogado."; };

  /* ================= APOSENTADORIA · cenários simulados (Monte Carlo) ================= */
  const MC_VOLS = [6, 10, 14, 18];
  let mcCache = { key: "", val: null };
  function mcCompute(an) {
    const m = state.mc, X = m.scenario === "consumir" && isFinite(an.consume.X) ? an.consume.X : 0;
    const key = JSON.stringify([state.profile, state.assets.liquid, state.rates, state.cashflow, state.extraMonthly, state.extraAnnual, state.retIncome, state.phases, state.phaseRows, state.retTax, state.taxRows, state.irpf.vig, m, X]);
    if (mcCache.key === key) return mcCache.val;
    const base = Engine.monteCarlo(state, { sims: m.sims, vol: m.vol, dist: m.dist, seed: m.seed, X: X });
    const sens = MC_VOLS.map((v) => Engine.monteCarlo(state, { sims: Math.min(m.sims, 1000), vol: v, dist: m.dist, seed: m.seed, X: X }));
    const seq = Engine.sequenceDemo(state, { vol: m.vol, X: X });
    const val = { X: X, base: base, sens: sens, seq: seq };
    mcCache = { key: key, val: val };
    return val;
  }
  const rangeCompact = (a, b) => (a >= 1e6 && b >= 1e6 ? "R$ " + (a / 1e6).toFixed(1).replace(".", ",") + " a " + (b / 1e6).toFixed(1).replace(".", ",") + " mi" : moneyCompact(Math.max(0, a)) + " a " + moneyCompact(b));
  const floor0 = (arr) => arr.map((v) => Math.max(0, Math.round(v)));
  const balTxt = (v) => (v <= 0.5 ? "Esgotada" : money(v));
  const exTxt = (age, h) => (age == null ? "não esgota até " + h : "aos " + age + " anos");
  function renderMc(an) {
    const m = state.mc, R = mcCompute(an), B = R.base, p = state.profile, ri = p.retireAge - p.currentAge, last = B.ages.length - 1;
    const rt = Engine.ratesOf(state), distTxt = m.dist === "tstudent" ? "caudas pesadas (t de Student, 4 g.l., mesma volatilidade)" : "normal";
    const s1 = cssVar("--series-1"), s1w = cssVar("--series-1-wash"), grey = cssVar("--grey-line"), ink = cssVar("--ink-secondary"), s2 = cssVar("--series-2"), s3 = cssVar("--series-3");
    const ageIdx = [ri, ri + 10, ri + 20, last].filter((v, i, a) => v <= last && a.indexOf(v) === i);
    const band = (k, i) => B.bands[k][i];
    $("mcResult").innerHTML =
      '<div class="banner warn"><b>Isto não é probabilidade de sucesso nem previsão.</b> É a faixa de resultados que as premissas abaixo produzem. Com outra volatilidade, outra distribuição ou outro plano, a faixa muda, e ninguém conhece essas premissas com precisão. Use a faixa para conversar sobre margem de segurança e regras de ajuste de gasto, não para prometer um resultado.</div>' +
      (m.vol === 0 ? '<div class="banner info">Com volatilidade zero todos os cenários coincidem com o caminho determinístico.</div>' : "") +
      '<div class="note-box" style="margin-bottom:14px"><b>Premissas desta simulação.</b><ul>' +
      "<li>" + fmtD(B.sims, 0) + " cenários; retornos reais mensais independentes, média igual à das premissas (" + pct2(rt.rrAcc * 100) + " a.a. na acumulação, " + pct2(rt.rrPost * 100) + " a.a. na aposentadoria) e volatilidade de " + pct1(m.vol) + " a.a.; distribuição " + distTxt + ". Semente " + m.seed + " (mesma semente, mesmo resultado).</li>" +
      "<li>Plano: " + (m.scenario === "consumir" && R.X > 0 ? "aporte realizado + " + money(R.X) + "/mês adicionais (consumir a reserva)" : "aporte realizado de " + money(state.cashflow.executed) + "/mês") + "; gasto desejado de " + money(state.cashflow.desiredWithdrawal) + "/mês a partir dos " + p.retireAge + " anos, horizonte de " + p.horizonAge + " anos" + (state.phases.on ? ", com gasto por fases" : "") + (an.P.tau > 0 ? ", com IR de " + pct1(an.P.tau * 100) + " sobre os saques" : "") + ". Valores em R$ de hoje; inflação não oscila.</li>" +
      "<li>Não modelam: inflação variável, correlação entre retornos de anos diferentes, mudança de comportamento de gasto, longevidade incerta nem custos de transação.</li></ul></div>" +
      '<div class="kpi-row" style="margin-bottom:14px">' +
      tileHTML("Saldo na aposentadoria", balTxt(band("p50", ri)), "mediana; determinístico " + balTxt(B.det[ri])) +
      tileHTML("Faixa na aposentadoria", rangeCompact(band("p10", ri), band("p90", ri)), "do percentil 10 ao 90") +
      tileHTML("Saldo aos " + p.horizonAge + " anos", balTxt(band("p50", last)), "mediana; determinístico " + balTxt(B.det[last])) +
      tileHTML("Caminho desfavorável", exTxt(B.exhaust.p10, p.horizonAge), "percentil 10: a reserva dura até") + "</div>" +
      '<div class="chart-box"><h3>Faixa de saldos da reserva financeira</h3><div class="sub">R$ de hoje. A faixa escura vai do percentil 25 ao 75; a clara, do 10 ao 90. Saldos negativos aparecem como zero (reserva esgotada).</div><div class="cv" style="height:330px"><canvas id="chartMc"></canvas></div></div>' +
      '<div class="sens-wrap" style="margin-top:0"><h4>Faixas por idade</h4><div class="table-scroll"><table class="sens"><thead><tr><th class="l">Idade</th><th>Percentil 10</th><th>Percentil 25</th><th>Mediana</th><th>Percentil 75</th><th>Percentil 90</th><th>Determinístico</th></tr></thead><tbody>' +
      ageIdx.map((i) => '<tr><td class="l">' + B.ages[i] + (i === ri ? " (aposentadoria)" : i === last ? " (horizonte)" : "") + "</td><td>" + balTxt(band("p10", i)) + "</td><td>" + balTxt(band("p25", i)) + "</td><td>" + balTxt(band("p50", i)) + "</td><td>" + balTxt(band("p75", i)) + "</td><td>" + balTxt(band("p90", i)) + "</td><td>" + balTxt(B.det[i]) + "</td></tr>").join("") +
      '</tbody></table></div><div class="ledger-note">Até quando a reserva dura em cada caminho: mediana ' + exTxt(B.exhaust.p50, p.horizonAge) + "; percentil 25, " + exTxt(B.exhaust.p25, p.horizonAge) + "; percentil 10, " + exTxt(B.exhaust.p10, p.horizonAge) + "; caminho determinístico, " + exTxt(B.exhaust.det, p.horizonAge) + ". A mediana fica abaixo do determinístico porque, com a mesma média de retorno, a oscilação reduz o crescimento composto.</div></div>" +
      '<div class="sens-wrap"><h4>E se a volatilidade for outra?</h4><p class="lead">Mesmo plano, mesma média de retorno, só a volatilidade muda (' + fmtD(R.sens[0].sims, 0) + " cenários cada). A diferença mostra o quanto a faixa depende de uma premissa que ninguém conhece com precisão.</p>" +
      '<div class="table-scroll"><table class="sens"><thead><tr><th class="l">Volatilidade</th><th>Saldo na aposentadoria: P10</th><th>Mediana</th><th>P90</th><th>Saldo ao fim: P10</th><th>Percentil 10: reserva dura até</th></tr></thead><tbody>' +
      R.sens.map((x) => '<tr class="' + (Math.abs(x.vol - m.vol) < 1e-9 ? "hl" : "") + '"><td class="l">' + pct1(x.vol) + (Math.abs(x.vol - m.vol) < 1e-9 ? " (atual)" : "") + "</td><td>" + balTxt(x.bands.p10[ri]) + "</td><td>" + balTxt(x.bands.p50[ri]) + "</td><td>" + balTxt(x.bands.p90[ri]) + "</td><td>" + balTxt(x.terminal.p10) + "</td><td>" + exTxt(x.exhaust.p10, p.horizonAge) + "</td></tr>").join("") + "</tbody></table></div></div>" +
      '<div class="chart-box"><h3>A ordem dos retornos importa</h3><div class="sub">Mesmo conjunto de ' + R.seq.years + " retornos anuais na aposentadoria (do pior ao melhor ano: " + pct1(R.seq.worst * 100) + " e " + pct1(R.seq.best * 100) + "), mesmo aporte e mesmo gasto. Só mudam de lugar os " + R.seq.window + " piores e os " + R.seq.window + " melhores anos: " + (R.seq.bad.exhaust == null ? "nenhuma das duas ordens esgota a reserva" : "com os piores no início a reserva esgota " + exTxt(R.seq.bad.exhaust, p.horizonAge) + (R.seq.good.exhaust == null ? "; com os melhores no início, ela não esgota" : ", e com os melhores no início, " + exTxt(R.seq.good.exhaust, p.horizonAge))) + '.</div><div class="cv" style="height:240px"><canvas id="chartSeq"></canvas></div></div>' +
      '<div class="note-box"><b>Por que a seção não mostra uma “probabilidade de sucesso”.</b><ul>' +
      "<li>Ela depende de volatilidade e distribuição, que ninguém conhece: a tabela acima mostra como o mesmo plano muda de resultado.</li>" +
      "<li>Retornos reais têm caudas pesadas e dependência no tempo, que modelos simples subestimam; e ninguém gasta de forma mecânica: a família ajusta o gasto no meio do caminho.</li>" +
      "<li>Um número único passa precisão que a análise não tem. A decisão útil é qual margem de segurança e qual regra de ajuste de gasto o cliente aceita; veja também os testes de estresse e o gasto por fases.</li></ul></div>";

    const dsBand = (label, data, fill, color) => ({ label: label, data: floor0(data), borderColor: "transparent", backgroundColor: color, borderWidth: 0, pointRadius: 0, fill: fill, tension: 0.15 });
    mount("mc", "chartMc", {
      type: "line",
      data: { labels: B.ages, datasets: [
        dsBand("_p10", B.bands.p10, false, "transparent"),
        dsBand("Faixa P10 a P90", B.bands.p90, "-1", s1w),
        dsBand("_p25", B.bands.p25, false, "transparent"),
        dsBand("Faixa P25 a P75", B.bands.p75, "-1", s1w),
        { label: "Mediana", data: floor0(B.bands.p50), borderColor: s1, backgroundColor: "transparent", borderWidth: 2.5, pointRadius: 0, tension: 0.15 },
        { label: "Caminho determinístico (retorno constante)", data: floor0(B.det), borderColor: grey, backgroundColor: "transparent", borderWidth: 2, borderDash: [5, 3], pointRadius: 0, tension: 0.15 }
      ] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
        scales: { x: Object.assign({ title: { display: true, text: "Idade", color: ink, font: { size: 11 } } }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 12 } }), y: Object.assign({ beginAtZero: true }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
        plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 8, font: { size: 11.5 }, filter: (i) => i.text[0] !== "_" } },
          tooltip: { filter: (it) => it.dataset.label[0] !== "_", callbacks: { title: (it) => "Idade " + it[0].label, label: (it) => it.dataset.label + ": " + balTxt(it.raw) } },
          retirementLine: { age: p.retireAge, color: cssVar("--brand"), label: "Aposentadoria" } } }
    });
    const sq = R.seq;
    mount("seq", "chartSeq", {
      type: "line",
      data: { labels: sq.flat.yearly.map((x) => x.age), datasets: [
        { label: "Piores anos no início", data: floor0(sq.bad.yearly.map((x) => x.bal)), borderColor: s2, backgroundColor: "transparent", borderWidth: 2.5, pointRadius: 0, tension: 0.15 },
        { label: "Melhores anos no início", data: floor0(sq.good.yearly.map((x) => x.bal)), borderColor: s3, backgroundColor: "transparent", borderWidth: 2.5, pointRadius: 0, tension: 0.15 },
        { label: "Retorno constante (determinístico)", data: floor0(sq.flat.yearly.map((x) => x.bal)), borderColor: grey, backgroundColor: "transparent", borderWidth: 2, borderDash: [5, 3], pointRadius: 0, tension: 0.15 }
      ] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
        scales: { x: Object.assign({ title: { display: true, text: "Idade", color: ink, font: { size: 11 } } }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 12 } }), y: Object.assign({ beginAtZero: true }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
        plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 3, font: { size: 11.5 } } }, tooltip: { callbacks: { title: (it) => "Idade " + it[0].label, label: (it) => it.dataset.label + ": " + balTxt(it.raw) } },
          retirementLine: { age: p.retireAge, color: cssVar("--brand"), label: "Aposentadoria" } } }
    });
  }

  /* ================= COMPRA E CRÉDITO ================= */
  function renderCred() {
    const c = state.credit, opp = c.opp != null ? c.opp : state.rates.nominal, r = Credit.analyze(c, opp), by = {}; r.list.forEach((x) => { by[x.key] = x; });
    $("credOppHint").textContent = "% a.a. nominal, já sem IR e custos. Em branco: retorno nominal das premissas (" + pct1(state.rates.nominal) + ").";
    const has = c.value > 0, cap = Planning.fluxo(state, Planning.balanco(state)).surplus, best = r.best && by[r.best];
    let b = "";
    if (!has) b = '<div class="banner warn">Informe o valor do bem para comparar.</div>';
    else {
      if (c.contemp > c.consMonths) b += '<div class="banner warn">A contemplação foi limitada ao fim do grupo (mês ' + c.consMonths + ").</div>";
      if (by.price.first > Math.max(0, cap)) b += '<div class="banner warn"><b>A parcela não cabe no superávit de hoje.</b> Price começa em ' + money(by.price.first) + " e SAC em " + money(by.sac.first) + "; o superávit do Diagnóstico é " + money(cap) + " por mês.</div>";
    }
    $("credBanner").innerHTML = b;
    $("credKpis").innerHTML = !has ? "" :
      tileHTML("Menor custo hoje", esc(best.label), money(best.pv) + " em valor presente", "txt") +
      tileHTML("Parcela Price", money(by.price.first), "fixa por " + by.price.months + " meses") +
      tileHTML("Parcela SAC", money(by.sac.first), "cai até " + money(by.sac.last)) +
      tileHTML("Parcela do consórcio", money(by.cons.first), "sobe até " + money(by.cons.max) + "; bem no mês " + by.cons.ready);
    const row = (l, fn) => "<tr><td>" + l + "</td>" + r.list.map((x) => "<td" + (x.key === r.best ? ' class="best"' : "") + ">" + fn(x) + "</td>").join("") + "</tr>";
    $("credTable").innerHTML = !has ? "" : '<div class="table-scroll"><table class="cmp"><thead><tr><th>Item</th>' + r.list.map((x) => "<th" + (x.key === r.best ? ' class="best"' : "") + ">" + x.label + (x.key === r.best ? '<span class="badge-best">menor custo</span>' : "") + "</th>").join("") + "</tr></thead><tbody>" +
      row("Sai do bolso no começo", (x) => money(x.upfront)) + row("Primeira parcela", (x) => (x.months ? money(x.first) : "—")) + row("Última parcela", (x) => (x.months ? money(x.last) : "—")) + row("Parcelas", (x) => (x.months ? x.months + " meses" : "—")) +
      row("Quando tem o bem", (x) => (x.ready ? "mês " + x.ready : "na hora")) + row("Lance e aluguel", (x) => (x.key === "cons" ? money(x.bidPaid + x.rent) : "—")) + row("Total desembolsado", (x) => money(x.total)) +
      "<tr class=\"sum\">" + row("Custo em valor de hoje", (x) => money(x.pv)).slice(4) + row("Diferença para pagar à vista", (x) => (x.key === "vista" ? "—" : signed(x.pv - by.vista.pv, money))) + "</tbody></table></div>" +
      '<div class="ledger-note">O total soma reais de épocas diferentes; por isso a decisão deve olhar o custo em valor de hoje, descontado a ' + pct1(opp) + " a.a. No consórcio, a carta no mês " + by.cons.ready + " vale " + money(by.cons.letter) + " (reajuste de " + pct1(c.adj) + " a.a.).</div>";
    const box = $("chartCred").closest("section"); box.style.display = has ? "" : "none";
    if (has) {
      const cols = { price: cssVar("--series-1"), sac: cssVar("--series-2"), cons: cssVar("--series-3") }, ink = cssVar("--ink-secondary"), n = Math.max(...r.list.map((x) => x.months));
      mount("cred", "chartCred", { type: "line",
        data: { labels: Array.from({ length: n }, (_, i) => i + 1), datasets: ["price", "sac", "cons"].map((k) => ({ label: by[k].label, data: Array.from({ length: n }, (_, i) => (i < by[k].flows.length ? Math.round(by[k].flows[i]) : null)), borderColor: cols[k], borderWidth: 2.2, pointRadius: 0, tension: 0 })) },
        options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 8 } }, interaction: { mode: "index", intersect: false },
          scales: { x: Object.assign({ title: { display: true, text: "Mês", color: ink, font: { size: 11 } } }, axisStyle(), { ticks: { color: ink, font: { size: 10.5 }, maxTicksLimit: 10 } }), y: Object.assign({}, axisStyle(), { beginAtZero: true, ticks: { color: ink, font: { size: 10.5 }, callback: axisMoney } }) },
          plugins: { legend: { position: "top", align: "start", labels: { color: ink, boxWidth: 14, boxHeight: 3, font: { size: 11.5 } } }, tooltip: { callbacks: { title: (it) => "Mês " + it[0].label, label: (it) => it.dataset.label + ": " + money(it.raw) } } } } });
    }
    $("credCont").innerHTML = !has ? "" : '<div class="table-scroll"><table class="sens"><thead><tr><th class="l">Contemplação</th><th>Aluguel até lá</th><th>Total desembolsado</th><th>Custo em valor de hoje</th></tr></thead><tbody>' + Credit.contemplation(c, opp).map((x) => '<tr><td class="l">Mês ' + x.month + "</td><td>" + money(x.rent) + "</td><td>" + money(x.total) + "</td><td>" + money(x.pv) + "</td></tr>").join("") + "</tbody></table></div>" +
      '<div class="ledger-note">Esperar adia o lance, mas a parcela continua subindo e o aluguel se acumula. Como o mês depende de sorteio ou lance, olhe a faixa inteira, não só a hipótese escolhida.</div>';
    $("credNotes").innerHTML = '<div class="note-box"><b>Premissas usadas.</b><ul><li>Financiamento de ' + money(r.P) + " a " + pct1(c.cet) + " a.a. de CET, convertido para " + pct2(r.i * 100) + " ao mês. A parcela já inclui os seguros embutidos no CET.</li>" +
      "<li>Consórcio de " + c.consMonths + " meses: carta mais " + pct1(c.adm) + " de administração e " + pct1(c.reserve) + " de fundo de reserva, com parcelas iguais em percentual da carta.</li>" +
      "<li>O dinheiro que não sai do bolso fica investido a " + pct1(opp) + " a.a. líquidos. Se ele for gasto, pagar à vista passa a ser melhor.</li></ul>" +
      "<b>Limites.</b><ul><li>Não considera TR ou IPCA no saldo do financiamento, uso do FGTS, ITBI e cartório, seguro do consórcio, devolução do fundo de reserva, inadimplência do grupo nem a valorização do bem.</li><li>Pagar à vista não pode consumir a reserva de emergência.</li><li>Não indica banco, administradora, grupo nem produto.</li></ul></div>";
  }

  /* ================= etapas da reunião ================= */
  const STAGES = [
    { id: "open", name: "Abertura", panes: ["open"], ask: "Quem é o cliente, o que ele espera da reunião e o que já trouxe?" },
    { id: "diag", name: "Diagnóstico", panes: ["diag"], ask: "Qual é a situação de hoje: patrimônio, fluxo, reserva, dívidas e qualidade dos dados?" },
    { id: "obj", name: "Objetivos", panes: ["obj"], ask: "O que o cliente quer realizar, até quando e em que ordem de importância?" },
    { id: "ana", name: "Análises", panes: ["cx", "prot", "apos", "trade", "cred", "succ"], ask: "Os recursos dão conta dos objetivos? Como proteger a família e o patrimônio?" },
    { id: "tax", name: "Tributação", panes: ["irm", "ira", "pgbl"], optional: true, ask: "Há eficiência tributária a avaliar com o contador? (etapa opcional)" },
    { id: "syn", name: "Síntese e plano", panes: ["syn", "plan"], ask: "O que priorizar? Quem faz o quê, e até quando?" },
    { id: "ips", name: "Compromisso", panes: ["ips"], ask: "O cliente assume estes compromissos? Registre o aceite e gere o documento." }
  ];
  const PANE_LABEL = { open: "Abertura", diag: "Diagnóstico", obj: "Objetivos", cx: "Caixa e dívidas", prot: "Proteção", apos: "Aposentadoria", trade: "Meta com o aporte", cred: "Compra e crédito", succ: "Sucessão", irm: "IRPF mensal", ira: "IRPF anual e PGBL", pgbl: "PGBL no longo prazo", syn: "Diagnóstico final", plan: "Plano de ação", ips: "Compromisso (IPS)", ver: "Versões" };
  const FLOW = STAGES.flatMap((x) => x.panes), TABS = ["home"].concat(FLOW, ["ver"]);
  const stageOf = (t) => { const x = STAGES.find((y) => y.panes.includes(t)); return x ? x.id : null; };
  const stageLast = {};
  const seenList = () => Object.keys(state.meeting.seen).filter((k) => state.meeting.seen[k]);
  const taxSeen = () => ["irm", "ira", "pgbl"].some((k) => state.meeting.seen[k]);
  const fdate = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "—");

  function renderStages() {
    const st = Synthesis.stages(state, seenList()), m = {};
    st.list.forEach((x) => { m[x.id] = x; });
    document.querySelectorAll(".stage[data-stage]").forEach((b) => { const x = m[b.dataset.stage]; b.classList.toggle("done", !!(x && x.done)); b.classList.toggle("optional", !!(x && x.optional)); });
    if (typeof renderJourney === "function") renderJourney();
  }
  const OPT_PANES = (STAGES.find((x) => x.optional) || { panes: [] }).panes;
  // Fora da etapa opcional, o "próximo" e o "anterior" a pulam; um botão extra oferece entrar nela.
  function navTargets(t) {
    const inOpt = OPT_PANES.includes(t), flow = inOpt ? FLOW : FLOW.filter((x) => !OPT_PANES.includes(x)), i = flow.indexOf(t), fi = FLOW.indexOf(t);
    return { prev: i > 0 ? flow[i - 1] : null, next: i >= 0 && i < flow.length - 1 ? flow[i + 1] : null, opt: !inOpt && i >= 0 && i < flow.length - 1 && FLOW[fi + 1] !== flow[i + 1] ? FLOW[fi + 1] : null };
  }
  function renderStepNav() {
    const box = document.querySelector("#pane-" + active + " .stepnav"); if (!box) return;
    const g = STAGES.find((x) => x.id === stageOf(active)); if (!g) { box.innerHTML = ""; return; }
    const nv = navTargets(active);
    box.innerHTML = (nv.prev ? '<button class="btn ghost" type="button" data-go="' + nv.prev + '">← ' + esc(PANE_LABEL[nv.prev]) + "</button>" : "<span></span>") +
      '<span class="hint">Etapa ' + (STAGES.indexOf(g) + 1) + " de " + STAGES.length + " · " + esc(g.name) + (g.panes.length > 1 ? " (" + (g.panes.indexOf(active) + 1) + "/" + g.panes.length + ")" : "") + "</span>" +
      '<span class="nxt">' + (nv.opt ? '<button class="btn ghost" type="button" data-go="' + nv.opt + '">Tributação (opcional)</button>' : "") + (nv.next ? '<button class="btn" type="button" data-go="' + nv.next + '">' + esc(PANE_LABEL[nv.next]) + " →</button>" : "") + "</span>";
  }

  /* ---------- Início (home): visão geral, fora das 7 etapas ---------- */
  const GOAL_RANK = { essencial: 0, importante: 1, desejo: 2 };
  const listPT = (a) => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " e " + a[a.length - 1]);
  function homeMilestones() {
    const p = state.profile, y0 = new Date().getFullYear(), cur = p.currentAge;
    const gs = state.goals.filter((g) => g.amount > 0 && g.year >= y0).map((g) => ({ age: cur + (g.year - y0), label: g.label || "Objetivo", rank: GOAL_RANK[g.priority] == null ? 3 : GOAL_RANK[g.priority] }))
      .filter((x) => x.age > cur && x.age < p.horizonAge).sort((a, b) => a.rank - b.rank || a.age - b.age).slice(0, 3);
    return [{ age: cur, label: Synthesis.stages(state, seenList()).list.find((x) => x.id === "diag").done ? "Diagnóstico pronto" : "Início do plano", today: true }].concat(gs, [{ age: p.retireAge, label: "Aposentadoria", k: true }, { age: p.horizonAge, label: "Legado" }])
      .sort((a, b) => a.age - b.age || (a.today ? -1 : b.today ? 1 : 0));
  }
  function homeTarget() {
    const st = Synthesis.stages(state, seenList());
    if (resumeTab) return resumeTab;
    const g = STAGES.find((x) => x.id === st.next); return g ? g.panes[0] : "syn";
  }
  function renderHome() {
    const p = state.profile, st = Synthesis.stages(state, seenList()), nDone = st.list.filter((x) => x.done).length;
    const bs = Planning.balanco(state), fl = Planning.fluxo(state, bs);
    const goals = state.goals.filter((g) => g.amount > 0), gl = goals.map((g) => g.label || "Objetivo");
    const nextG = STAGES.find((x) => x.id === st.next);
    $("homeKicker").textContent = state.client.name ? "A jornada de " + state.client.name : "Sua jornada de planejamento";
    $("homeTitle").innerHTML = "Dos " + p.currentAge + " aos " + p.horizonAge + " anos, <em>cada sonho</em> com data e caminho.";
    $("homeSub").textContent = "Uma linha do tempo única para " + (gl.length ? listPT(gl.slice(0, 3).map((x) => x.charAt(0).toLowerCase() + x.slice(1))) + " e a aposentadoria" : "os objetivos e a aposentadoria") + ". " + (nextG ? "Próxima etapa da reunião: " + nextG.name + "." : "Todas as etapas da reunião estão concluídas.");
    const started = !!resumeTab || nDone > 0;
    $("homeGo").textContent = started ? "Continuar a jornada →" : "Começar pela Abertura →";
    // estrada com os marcos da vida do cliente
    const ms = homeMilestones(), n = ms.length, tt = (i) => 0.06 + i * (0.88 / Math.max(1, n - 1));
    $("homeRoad").innerHTML = '<svg viewBox="0 0 1400 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 170 Q700 40 1400 170" fill="none" class="jr-base"/><path d="' + jrPart(tt(0)) + '" fill="none" class="jr-done"/></svg>' +
      ms.map((m, i) => '<div class="jr-ms' + (m.k ? " k" : "") + (m.today ? " done" : "") + '" style="left:' + (tt(i) * 100).toFixed(2) + "%;top:" + jrY(tt(i)).toFixed(1) + 'px"><b>' + (m.today ? "Hoje · " + m.age : m.age + '<span class="jr-u"> anos</span>') + '</b><span class="jr-l">' + esc(m.label) + "</span><i></i></div>").join("");
    // três cartões
    const card = (kick, h, num, txt, go) => '<div class="hc"' + (go ? ' data-go="' + go + '" role="button" tabindex="0"' : "") + '><small>' + kick + "</small><h3>" + h + '</h3><div class="n">' + num + "</div><p>" + txt + "</p></div>";
    $("homeCards").innerHTML =
      card("Onde estamos", "Patrimônio líquido", money(bs.net), money(bs.financial) + " em recursos financeiros e superávit de " + money(fl.surplus) + " por mês" + (fl.incomeRec > 0 ? " (" + pct1(fl.surplus / fl.incomeRec * 100) + " da renda)." : "."), "diag") +
      card("O que importa", goals.length + (goals.length === 1 ? " objetivo cadastrado" : " objetivos cadastrados"), Math.max(0, p.retireAge - p.currentAge) + " <span>anos até aposentar</span>", esc(gl.length ? listPT(gl.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x))) + "; aposentadoria aos " + p.retireAge + "." : "Aposentadoria aos " + p.retireAge + ". Cadastre os demais objetivos na etapa 3."), "obj") +
      card("Próximo passo", nextG ? esc(nextG.name) : "Plano completo", nDone + " <span>de " + STAGES.length + " etapas concluídas</span>", esc(nextG ? nextG.ask : "Revise o compromisso e salve uma versão do plano."), nextG ? (stageLast[nextG.id] || nextG.panes[0]) : "ips");
    // atalhos
    const LINKS = [["open", "Abertura", "Cliente, documentos, percepção de risco e escopo"], ["diag", "Diagnóstico", "Balanço patrimonial, fluxo de caixa e indicadores"], ["apos", "Aposentadoria", "Estimativa, premissas e cenários"], ["syn", "Diagnóstico final", "O retrato de tudo o que foi visto"], ["plan", "Plano de ação", "Quem faz o quê, e até quando"], ["ips", "Compromisso (IPS)", "Documento para o cliente assinar"], ["ver", "Versões", "Fotografias do plano e comparação"]];
    renderClients();
    $("homeLinks").innerHTML = LINKS.map((l) => '<button class="hl" type="button" data-go="' + l[0] + '"><b>' + l[1] + "</b><span>" + l[2] + '</span><i aria-hidden="true">→</i></button>').join("");
  }
  $("homeGo").addEventListener("click", () => setTab(homeTarget()));
  $("homeCards").addEventListener("keydown", (e) => { const c = e.target.closest && e.target.closest(".hc[data-go]"); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setTab(c.dataset.go); } });
  $("brandHome").addEventListener("click", () => setTab("home"));
  $("brandHome").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTab("home"); } });

  /* ---------- Abertura: roteiro ---------- */
  function renderOpen() {
    const st = Synthesis.stages(state, seenList()), byId = {};
    st.list.forEach((x) => { byId[x.id] = x; });
    $("roadmap").innerHTML = '<div class="road">' + STAGES.map((g, i) => {
      const x = byId[g.id], cls = x.done ? " done" : st.next === g.id ? " next" : "";
      const chip = x.done ? '<span class="badge good">Concluída</span>' : st.next === g.id ? '<span class="badge warning">Próxima</span>' : g.optional ? '<span class="badge neutral">Opcional</span>' : "";
      return '<div class="road-item' + cls + '"><div class="n">' + String(i + 1).padStart(2, "0") + '</div><div><div class="t">' + esc(g.name) + " " + chip + '</div><div class="q">' + esc(g.ask) + '</div></div><button class="btn-small no-pdf" type="button" data-go="' + (stageLast[g.id] || g.panes[0]) + '">' + (x.done ? "Revisar" : "Abrir") + "</button></div>";
    }).join("") + "</div>";
  }

  /* ---------- Diagnóstico final ---------- */
  const AREA_BADGE = { ok: ["good", "Em ordem"], warn: ["warning", "Atenção"], crit: ["critical", "Prioridade"], info: ["neutral", "Informativo"], na: ["neutral", "Sem dado"] };
  function renderSyn() {
    const c = Synthesis.context(state), list = Synthesis.areas(c, { taxVisited: taxSeen() }), sm = Synthesis.summary(list), ex = Synthesis.executive(c, list);
    $("synSummary").innerHTML = '<div class="sum-lines">' + ex.map((l) => "<p>" + esc(l) + "</p>").join("") + "</div>" +
      '<div class="sum-chips">' + (sm.counts.crit ? '<span class="badge critical">' + sm.counts.crit + " prioridade" + (sm.counts.crit > 1 ? "s" : "") + "</span>" : "") + (sm.counts.warn ? '<span class="badge warning">' + sm.counts.warn + " em atenção</span>" : "") + '<span class="badge good">' + sm.counts.ok + " em ordem</span>" + (sm.counts.na ? '<span class="badge neutral">' + sm.counts.na + " sem dado</span>" : "") + "</div>";
    $("synAreas").innerHTML = '<div class="area-wrap"><table class="area-table"><thead><tr><th>Área</th><th>Situação</th><th>Leitura</th><th class="no-pdf"></th></tr></thead><tbody>' + list.map((a) => {
      const b = AREA_BADGE[a.status] || AREA_BADGE.na;
      return '<tr><td class="a">' + esc(a.label) + '</td><td class="s"><span class="badge ' + b[0] + '">' + b[1] + '</span></td><td><div class="hd">' + esc(a.headline) + "</div>" + (a.detail ? '<div class="dt">' + esc(a.detail) + "</div>" : "") + '</td><td class="go no-pdf"><button class="btn-small" type="button" data-go="' + a.tab + '">' + esc(a.tabLabel) + "</button></td></tr>";
    }).join("") + "</tbody></table></div>";
    const open = openActionsSorted();
    if (open.length) $("synTop3").innerHTML = top3HTML();
    else {
      const sug = computeSuggestions(c).slice(0, 3);
      $("synTop3").innerHTML = (sug.length ? '<div class="empty-note" style="padding-top:0">O plano de ação ainda está vazio. Estas são as prioridades apontadas pelos números; transforme-as em ações na etapa seguinte.</div><div class="top3">' + sug.map((x, i) => '<div class="t"><div class="n">' + (i + 1) + '</div><div><div class="tt">' + esc(x.title) + '</div><div class="tm">' + esc(x.evidence) + '</div></div><span class="badge ' + PRIO_BADGE[x.priority] + '">' + label(L_PRIORITY, x.priority) + "</span></div>").join("") + "</div>" : '<div class="empty-note">Sem prioridades apontadas pelos números. Registre as decisões da reunião no plano de ação.</div>') +
        '<div class="actions no-pdf" style="margin-top:12px"><button class="btn" type="button" data-go="plan">Montar o plano de ação</button></div>';
    }
  }

  /* ---------- Compromisso (IPS) ---------- */
  const FREQ_TXT = { mensal: " por mês", anual: " por ano", unico: "", na: "" };
  const commitValue = (x) => (x.freq === "na" || !(x.value > 0) ? "—" : money(x.value) + (FREQ_TXT[x.freq] || ""));
  const TOL_TXT = { conservadora: "conservadora (prefere previsibilidade)", moderada: "moderada (aceita oscilar um pouco)", arrojada: "arrojada (aceita oscilar bastante)" };
  const kv = (k, v, pre) => "<dt>" + esc(k) + "</dt><dd" + (pre ? ' style="white-space:pre-wrap"' : "") + ">" + esc(v) + "</dd>";
  function ipsDocHTML(m, altered) {
    const id = m.identification, inv = m.investment, ac = m.acceptance;
    const stamp = ac.status === "aceito" ? '<span class="stamp ok">Aceito em ' + fdate(ac.acceptedOn) + "</span>" + (altered ? '<span class="stamp draft">com alterações posteriores</span>' : "") : '<span class="stamp draft">Rascunho: ainda não aceito</span>';
    let h = '<div class="ips-doc"><div class="ips-title"><div class="kicker">Declaração de política de planejamento</div><h3>Compromisso de planejamento financeiro ' + stamp + "</h3></div>";
    h += "<h4>1. Identificação</h4><dl class=\"kv\">" + kv("Cliente", id.client || "—") + kv("Planejador", id.planner ? id.planner + (id.cert ? " · " + id.cert : "") : "—") +
      kv("Habilitação na CVM", id.cvm === "sim" ? "Consultor de valores mobiliários" + (id.cvmNo ? " · " + id.cvmNo : "") : id.cvm === "assessor" ? "Assessor de investimento" + (id.intermediary ? ", preposto de " + id.intermediary : "") + (id.cvmNo ? " · " + id.cvmNo : "") : "Não possui; este documento não recomenda valores mobiliários") + kv("Data", fdate(id.date)) + kv("Revisão do plano", "a cada " + id.reviewMonths + " meses; próxima em " + fdate(id.nextReview)) + "</dl>";
    h += '<h4>2. Situação na data</h4><dl class="kv">' + m.situation.map((x) => kv(x.label, x.value)).join("") + "</dl>";
    h += "<h4>3. Objetivos do cliente</h4>" + (m.objectives.length ? "<ul>" + m.objectives.map((o) => "<li><b>" + esc(o.label) + ".</b> " + esc(o.detail) + "</li>").join("") + "</ul>" : "<p>Nenhum objetivo cadastrado.</p>");
    h += "<h4>4. Premissas do plano</h4><ul>" + m.assumptions.map((a) => "<li>" + esc(a) + "</li>").join("") + "</ul>";
    const hasRev = m.commitments.some((x) => x.review);
    h += "<h4>5. Compromissos assumidos</h4>" + (m.commitments.length ? '<table><thead><tr><th>#</th><th>Compromisso</th><th>Valor</th><th>Prazo</th><th>Responsável</th>' + (hasRev ? "<th>Revisão</th>" : "") + "</tr></thead><tbody>" + m.commitments.map((x, i) => "<tr><td>" + (i + 1) + "</td><td>" + esc(x.text) + '</td><td class="r">' + esc(commitValue(x)) + '</td><td class="r">' + esc(fdate(x.due)) + "</td><td>" + esc(label(L_OWNER, x.owner)) + "</td>" + (hasRev ? '<td class="r">' + esc(x.review ? fdate(x.review) : "—") + "</td>" : "") + "</tr>").join("") + "</tbody></table>" : "<p>Nenhum compromisso incluído.</p>");
    state.redirects.filter((r) => r.words && m.commitments.some((x) => x.source === "redirect:" + r.goalId)).forEach((r) => { h += '<p style="margin-top:10px">Nas palavras do cliente, sobre “' + esc(r.goalLabel) + "”: <i>“" + esc(r.words) + "”</i></p>"; });
    h += "<h4>6. Regras de decisão e revisão</h4><table><thead><tr><th>Regra</th><th>Critério</th><th>Hoje</th></tr></thead><tbody>" + m.rules.map((r) => "<tr><td><b>" + esc(r.label) + "</b></td><td>" + esc(r.rule) + "</td><td>" + (r.current ? esc(r.current) : "") + (r.status === "ok" ? ' <span class="badge good">dentro</span>' : r.status === "crit" ? ' <span class="badge critical">fora</span>' : "") + "</td></tr>").join("") + "</tbody></table>";
    h += '<h4>7. Responsabilidades</h4><div class="two"><div><b>Do cliente</b><ul>' + m.responsibilities.client.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul></div><div><b>Do planejador</b><ul>" + m.responsibilities.planner.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul></div></div>";
    h += '<h4>8. Escopo, remuneração e conflitos de interesse</h4><dl class="kv">' + kv("Escopo do serviço", m.scope.scope || "[preencher na Abertura]", true) + kv("Remuneração", m.scope.fee || "[preencher na Abertura]", true) + kv("Conflitos de interesse", m.scope.conflicts || "[preencher na Abertura]", true) + "</dl>";
    h += "<h4>9. Investimentos</h4>";
    if (inv.mode === "autorizado") {
      h += "<p>Diretrizes de responsabilidade do profissional habilitado (" + (id.cvm === "assessor" ? "assessor, conforme a política de suitability do intermediário" : "consultor") + ")" + (inv.profileDate ? "; perfil de investidor de " + fdate(inv.profileDate) : "") + ".</p><p style=\"white-space:pre-wrap\">" + esc(inv.policy || "[diretrizes não preenchidas]") + "</p>";
      if (inv.tolerance || inv.drawdown) h += "<p>Percepção de risco declarada: " + esc(TOL_TXT[inv.tolerance] || "não informada") + "; queda suportada sem mudar o plano: " + pct1(inv.drawdown) + ".</p>";
    } else {
      h += "<p>Este documento <b>não define alocação de ativos nem recomenda valores mobiliários</b>: o planejador não possui habilitação na CVM (consultor ou assessor). A escolha dos investimentos cabe ao cliente, com profissional habilitado. As necessidades e restrições abaixo orientam essa escolha:</p><ul>" + inv.needs.map((n) => "<li><b>" + esc(n.label) + ":</b> " + esc(n.detail) + "</li>").join("") + "</ul>";
      h += "<p>Percepção de risco declarada pelo cliente: " + esc(TOL_TXT[inv.tolerance] || "não informada") + "; queda do patrimônio financeiro que suportaria sem mudar o plano: " + pct1(inv.drawdown) + ".</p>";
    }
    if (state.ips.notes) h += "<h4>10. Observações</h4><p style=\"white-space:pre-wrap\">" + esc(state.ips.notes) + "</p>";
    h += '<div class="keep"><h4>' + (state.ips.notes ? "11" : "10") + ". Aviso</h4><p style=\"font-size:11.5px;color:var(--ink-secondary)\">" + m.disclaimer.lines.map(esc).join(" ") + "</p>";
    h += '<div class="sign"><div>' + esc(id.client || "Cliente") + "<br>Cliente · data: ____/____/________</div><div>" + esc(id.planner || "Planejador") + "<br>Planejador · data: ____/____/________</div></div></div>";
    if (ac.status === "aceito") h += '<p style="margin-top:14px;font-size:11.5px;color:var(--ink-muted)">Aceite registrado na ferramenta em ' + fdate(ac.acceptedOn) + ". Os valores acima correspondem ao plano nessa data.</p>";
    return h + "</div>";
  }
  function acceptedVersion() { return state.ips.acceptedVersion ? state.versions.find((v) => v.id === state.ips.acceptedVersion) || null : null; }

  function acceptIps() {
    const toast = $("ipsToast");
    if (state.versions.length >= Engine.MAX_VERSIONS) { const i = state.versions.findIndex((x) => x.auto); if (i >= 0) state.versions.splice(i, 1); }
    if (state.versions.length >= Engine.MAX_VERSIONS) { toast.textContent = "Limite de " + Engine.MAX_VERSIONS + " versões: exclua uma na aba Versões antes de registrar o aceite."; return; }
    const iso = todayISO(), nextId = state.versions.reduce((mx, v) => Math.max(mx, v.id || 0), 0) + 1;
    state.ips.status = "aceito"; state.ips.acceptedOn = iso; state.ips.acceptedVersion = nextId;
    state.versions.push(Versions.make(state, "Compromisso aceito em " + fdate(iso), "Fotografia do plano no momento do aceite do IPS", new Date().toISOString(), false));
    saveNow(); renderAll();
    $("ipsToast").textContent = "Aceite registrado e versão guardada. Salve o PDF e um backup em arquivo.";
  }
  function reopenIps() { state.ips.status = "rascunho"; state.ips.acceptedOn = ""; saveNow(); renderAll(); $("ipsToast").textContent = "Documento reaberto como rascunho. A versão aceita continua guardada em Versões."; }

  function suggestCommitments(refresh) {
    const c = Synthesis.context(state), list = Synthesis.commitments(c, { taxVisited: taxSeen() });
    let added = 0, updated = 0;
    list.forEach((x) => {
      const cur = state.commitments.find((y) => y.source === x.source);
      if (!cur) { state.commitments.push(Object.assign({ id: rowSeq++ }, x)); added++; }
      else if (refresh && (cur.text !== x.text || cur.value !== x.value)) { cur.text = x.text; cur.value = x.value; updated++; }
    });
    renderCards("commitments"); renderAll(); scheduleSave();
    $("commitToast").textContent = refresh ? (updated ? updated + " compromisso(s) atualizado(s) com os números atuais." : "Os valores já estão atualizados.") : (added ? added + " compromisso(s) sugerido(s). Marque os que o cliente decidiu assumir." : "Nenhum compromisso novo: o plano atual já está coberto.");
  }

  function renderIps() {
    const c = Synthesis.context(state), m = Synthesis.ipsModel(c, { taxVisited: taxSeen() }), av = acceptedVersion();
    const ch = av ? Versions.changes(av.state, state).filter((x) => x.group !== "Compromissos") : [], chC = av ? Versions.changes(av.state, state).filter((x) => x.group === "Compromissos") : [];
    const altered = !!av && (ch.length > 0 || chC.length > 0);
    $("ipsWarnings").innerHTML = m.warnings.length ? '<div class="banner warn"><b>Antes de apresentar o documento:</b><ul>' + m.warnings.map((w) => "<li>" + esc(w) + "</li>").join("") + "</ul></div>" : '<div class="banner ok"><b>Sem pendências.</b> O documento está completo com os dados atuais.</div>';
    $("ipsReserveHint").textContent = "Meses de despesas essenciais. Em branco: usa o valor calculado no Diagnóstico (" + fmtD(c.rs.months, 1) + " meses).";
    $("ipsInvestForm").style.display = state.pro.cvm !== "nao" ? "" : "none";
    $("ipsDoc").innerHTML = ipsDocHTML(m, altered);
    let a = "";
    if (state.ips.status === "aceito") {
      a += '<div class="banner ok" style="margin-bottom:10px"><b>Aceito em ' + fdate(state.ips.acceptedOn) + ".</b> " + (av ? "Versão guardada: “" + esc(av.name) + "”." : "A versão guardada no aceite não está mais na lista.") + "</div>";
      if (altered) a += '<div class="banner warn"><b>Há alterações desde o aceite (' + (ch.length + chC.length) + "):</b><ul>" + ch.concat(chC).slice(0, 8).map((x) => "<li>" + esc(x.label) + (x.fmt === "text" && x.a == null && x.b == null ? "" : ": " + esc(fmtVal(x.fmt, x.a)) + " → " + esc(fmtVal(x.fmt, x.b))) + "</li>").join("") + (ch.length + chC.length > 8 ? "<li>… e mais " + (ch.length + chC.length - 8) + " (compare em Versões)</li>" : "") + "</ul>Se o cliente concordou com as mudanças, registre um novo aceite.</div>";
      a += '<div class="actions"><button class="btn" id="btnIpsRenew" type="button">Registrar novo aceite</button><button class="btn ghost" id="btnIpsReopen" type="button">Reabrir para edição</button><button class="btn ghost" id="btnIpsBackup" type="button"' + (downloadsNS ? "" : " hidden") + '>Salvar backup (.json)</button><span class="toast" id="ipsToast"></span></div>';
    } else {
      const blocked = !state.client.name || !m.commitments.length;
      a += '<div class="card-hint" style="padding:0 0 10px">O aceite guarda uma fotografia completa do plano em <b>Versões</b>, para comparar nas revisões. Registre-o só depois de o cliente ler o documento acima e concordar.</div>';
      a += '<div class="actions"><button class="btn" id="btnIpsAccept" type="button"' + (blocked ? " disabled" : "") + '>Registrar aceite do cliente</button><span class="toast" id="ipsToast">' + (blocked ? "Informe o nome do cliente e inclua ao menos um compromisso." : "") + "</span></div>";
    }
    $("ipsAccept").innerHTML = a;
    const arm = (id, lbl, fn) => { const b = $(id); if (b) armed(b, lbl, fn); };
    arm("btnIpsAccept", "Clique de novo: registrar o aceite", acceptIps);
    arm("btnIpsRenew", "Clique de novo: registrar novo aceite", acceptIps);
    arm("btnIpsReopen", "Clique de novo: reabrir como rascunho", reopenIps);
    const bk = $("btnIpsBackup"); if (bk) bk.addEventListener("click", exportBackup);
  }

  /* ================= abas, render global e tema ================= */
  // o app sempre abre no Início; a última tela vista vira o destino de "Continuar a jornada"
  let active = "home", resumeTab = null;
  try { const t = localStorage.getItem(TABKEY); if (TABS.includes(t) && t !== "home") resumeTab = t; } catch (e) { /* ignore */ }
  const RENDER = { home: renderHome, open: renderOpen, diag: renderDiag, obj: renderObj, cx: renderCx, prot: renderProt, succ: renderSucc, apos: renderApos, trade: renderTrade, cred: renderCred, irm: renderIrm, ira: renderIra, pgbl: renderPgbl, syn: renderSyn, plan: renderPlan, ips: renderIps, ver: renderVer };
  function renderAll() {
    settleDecisions();
    document.querySelectorAll("[data-client-line]").forEach((el) => { el.textContent = state.client.name ? "Cliente: " + state.client.name : "Cenário sem nome de cliente"; });
    $("whoLine").textContent = state.client.name || "Sem nome";
    const today = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
    document.querySelectorAll("[data-today]").forEach((el) => { el.textContent = today; });
    RENDER[active]();
    renderStages(); renderStepNav(); renderDisclaimers(); renderDataSafety();
    const bk = $("backupExport").closest("details"); if (bk && bk.open) $("backupExport").value = JSON.stringify(state, null, 2);
  }
  function markSeen(t) { if (state.meeting.seen[t] === false) { state.meeting.seen[t] = true; scheduleSave(); } }
  function syncBarHeight() { const h = $("appbar").offsetHeight; if (h) document.documentElement.style.setProperty("--topbar", h + "px"); }
  function setTab(t) {
    if (!TABS.includes(t)) return;
    active = t; markSeen(t);
    const sid = stageOf(t), g = STAGES.find((x) => x.id === sid), multi = !!g && g.panes.length > 1;
    if (sid) stageLast[sid] = t;
    document.querySelectorAll(".stage").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.stage ? b.dataset.stage === sid : b.dataset.tab === t)));
    document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
    $("substrip").classList.toggle("on", multi);
    document.querySelectorAll(".sub-group").forEach((gr) => gr.classList.toggle("on", multi && gr.dataset.stage === sid));
    document.querySelectorAll(".pane").forEach((pn) => pn.classList.toggle("active", pn.id === "pane-" + t));
    syncBarHeight();
    const cur = document.querySelector('#stages .stage[aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (t !== "home") { resumeTab = t; try { localStorage.setItem(TABKEY, t); } catch (e) { /* ignore */ } }
    const pane = $("pane-" + t); if (pane) { const sc = pane.querySelector(".canvas") || pane; sc.scrollTop = 0; }
    renderAll();
  }
  const stageTarget = (b) => (b.dataset.stage ? stageLast[b.dataset.stage] || STAGES.find((x) => x.id === b.dataset.stage).panes[0] : b.dataset.tab);
  document.querySelectorAll(".stage").forEach((b) => {
    b.title = b.dataset.stage ? STAGES.find((x) => x.id === b.dataset.stage).ask : "Fotografias do plano e comparação entre versões";
    b.addEventListener("click", () => setTab(stageTarget(b)));
    b.addEventListener("keydown", (e) => {
      const all = [...document.querySelectorAll(".stage")], i = all.indexOf(b);
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; n.focus(); setTab(stageTarget(n)); }
    });
  });
  document.querySelectorAll(".tab").forEach((b) => {
    b.addEventListener("click", () => setTab(b.dataset.tab));
    b.addEventListener("keydown", (e) => {
      const tabs = [...b.parentElement.querySelectorAll(".tab")], i = tabs.indexOf(b);
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); setTab(n.dataset.tab); }
    });
  });
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-go]"); if (b && TABS.includes(b.dataset.go)) setTab(b.dataset.go); });
  window.addEventListener("resize", syncBarHeight);
  $("scenarioPick").addEventListener("change", renderAll);
  let themeTimer = null;
  const rerenderTheme = () => { clearTimeout(themeTimer); themeTimer = setTimeout(renderAll, 80); };
  new MutationObserver(rerenderTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  /* tema: automático (segue o sistema), claro ou escuro; a escolha fica só neste navegador */
  const THEMEKEY = "asset-planning-theme";
  const THEME_ICON = {
    auto: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="6.6" stroke="currentColor" stroke-width="1.5"/><path d="M10 3.4a6.6 6.6 0 0 1 0 13.2z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="3.6" stroke="currentColor" stroke-width="1.5"/><path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    dark: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M15.9 12.7A6.7 6.7 0 0 1 7.3 4.1a6.7 6.7 0 1 0 8.6 8.6z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  };
  const THEME_LABEL = { auto: "Tema automático (segue o sistema)", light: "Tema claro", dark: "Tema escuro" };
  let themeMode = "auto";
  try { const tm = localStorage.getItem(THEMEKEY); if (tm === "light" || tm === "dark") themeMode = tm; } catch (e) { /* ignore */ }
  function applyThemeMode() {
    const root = document.documentElement, b = $("themeBtn");
    if (themeMode === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", themeMode);
    if (b) { b.innerHTML = THEME_ICON[themeMode]; b.title = THEME_LABEL[themeMode] + ". Clique para trocar."; b.setAttribute("aria-label", b.title); }
  }
  applyThemeMode();
  // linha de contexto no cabeçalho de cada tela: em que etapa da reunião ela está
  const KICKER = { open: "Etapa 1 de 7 · Abertura", diag: "Etapa 2 de 7 · Diagnóstico", obj: "Etapa 3 de 7 · Objetivos", cx: "Etapa 4 de 7 · Análises", prot: "Etapa 4 de 7 · Análises", apos: "Etapa 4 de 7 · Análises", trade: "Etapa 4 de 7 · Análises", cred: "Etapa 4 de 7 · Análises", succ: "Etapa 4 de 7 · Análises", irm: "Etapa 5 de 7 · Tributação", ira: "Etapa 5 de 7 · Tributação", pgbl: "Etapa 5 de 7 · Tributação", syn: "Etapa 6 de 7 · Síntese e plano", plan: "Etapa 6 de 7 · Síntese e plano", ips: "Etapa 7 de 7 · Compromisso", ver: "Histórico do plano" };
  Object.keys(KICKER).forEach((k) => { const pn = $("pane-" + k), mh = pn && pn.querySelector(".masthead > div"); if (mh && !mh.querySelector(".mh-kicker")) mh.insertAdjacentHTML("afterbegin", '<div class="mh-kicker no-pdf">' + KICKER[k] + "</div>"); });
  /* visual "Jornada de vida": no pé de cada cabeçalho, as 7 etapas da reunião como marcos de uma estrada em arco.
     Só apresentação: clicar num marco equivale a clicar na etapa do menu. */
  const JR_STAGES = [...document.querySelectorAll("#stages .stage[data-stage]")].map((b) => ({ id: b.dataset.stage, n: b.querySelector(".num").textContent, lbl: b.querySelector(".lbl").textContent }));
  const jrY = (t) => (1 - t) * (1 - t) * 170 + 2 * t * (1 - t) * 40 + t * t * 170;        // curva Q(0,170)-(700,40)-(1400,170)
  const jrT = (i) => 0.06 + i * (0.88 / Math.max(1, JR_STAGES.length - 1));
  function jrPart(t) { const x01 = 700 * t, y01 = 170 - 130 * t; return "M0 170 Q" + x01.toFixed(1) + " " + y01.toFixed(1) + " " + (1400 * t).toFixed(1) + " " + jrY(t).toFixed(1); }
  document.querySelectorAll(".pane .masthead").forEach((mh) => {
    if (mh.querySelector(".jr") || mh.classList.contains("home-hero")) return;
    const ms = JR_STAGES.map((x, i) => { const t = jrT(i); return '<button type="button" class="jr-ms" data-jr="' + x.id + '" style="left:' + (t * 100).toFixed(2) + "%;top:" + jrY(t).toFixed(1) + 'px"><b>' + (i === 0 ? '<span class="jr-pre">Etapa </span>' : "") + x.n + '</b><span class="jr-l">' + x.lbl + "</span><i></i></button>"; }).join("");
    mh.insertAdjacentHTML("beforeend", '<div class="jr no-pdf" aria-label="Etapas da reunião"><svg viewBox="0 0 1400 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 170 Q700 40 1400 170" fill="none" class="jr-base"/><path d="" fill="none" class="jr-done"/></svg>' + ms + "</div>");
  });
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest(".jr-ms"); if (!b) return; const s = document.querySelector('#stages .stage[data-stage="' + b.dataset.jr + '"]'); if (s) s.click(); });
  function renderJourney() {
    const cur = stageOf(active), ci = JR_STAGES.findIndex((x) => x.id === cur);
    document.querySelectorAll(".jr:not(.home-jr)").forEach((jr) => {
      jr.querySelectorAll(".jr-ms").forEach((b) => { const sb = document.querySelector('#stages .stage[data-stage="' + b.dataset.jr + '"]'); b.classList.toggle("k", b.dataset.jr === cur); b.classList.toggle("done", !!(sb && sb.classList.contains("done"))); });
      jr.querySelector(".jr-done").setAttribute("d", ci >= 0 ? jrPart(jrT(ci)) : "");
    });
  }
  $("themeBtn").addEventListener("click", () => {
    themeMode = themeMode === "auto" ? "light" : themeMode === "light" ? "dark" : "auto";
    try { if (themeMode === "auto") localStorage.removeItem(THEMEKEY); else localStorage.setItem(THEMEKEY, themeMode); } catch (e) { /* ignore */ }
    applyThemeMode();
  });
  if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", rerenderTheme);

  /* ================= backup, privacidade e arquivos ================= */
  const PDF_SHEETS = { btnPdfCred: ["sheetCred", "asset-planning-compra-e-credito.pdf"], btnPdfDiag: ["sheetDiag", "asset-planning-diagnostico.pdf"], btnPdfPlan: ["sheetPlan", "asset-planning-plano-de-acao.pdf"], btnPdfApos: ["sheetApos", "asset-planning-aposentadoria.pdf"], btnPdfIrm: ["sheetIrm", "asset-planning-irpf-mensal.pdf"], btnPdfIra: ["sheetIra", "asset-planning-irpf-anual-pgbl.pdf"], btnPdfPgbl: ["sheetPgbl", "asset-planning-pgbl-longo-prazo.pdf"], btnPdfObj: ["sheetObj", "asset-planning-objetivos.pdf"], btnPdfCx: ["sheetCx", "asset-planning-caixa-e-dividas.pdf"], btnPdfProt: ["sheetProt", "asset-planning-protecao.pdf"], btnPdfSucc: ["sheetSucc", "asset-planning-sucessao.pdf"], btnPdfVer: ["sheetVer", "asset-planning-versoes.pdf"], btnPdfSyn: ["sheetSyn", "asset-planning-diagnostico-final.pdf"], btnPdfIps: ["sheetIps", "asset-planning-ips-compromisso.pdf"], btnPdfTrade: ["sheetTrade", "asset-planning-meta-com-o-aporte.pdf"] };
  let downloadsNS = null;
  function updateDownloadUI() {
    const has = !!downloadsNS, pdfOk = has && typeof window.html2pdf === "function";
    $("btnExportFile").hidden = !has; $("btnBackupOpen").hidden = !has; $("btnBackupHome").hidden = !has;
    const ib = $("btnIpsBackup"); if (ib) ib.hidden = !has;
    Object.keys(PDF_SHEETS).forEach((id) => { $(id).hidden = !pdfOk; });
  }
  // Fora do claude.ai (arquivo aberto no navegador, site próprio): o salvamento vira um download comum.
  function anchorSave(opts) {
    return new Promise((resolve, reject) => {
      try {
        const data = opts.data, blob = data instanceof Blob ? data : new Blob([data], { type: /\.json$/i.test(opts.filename) ? "application/json" : "text/plain" });
        const url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = opts.filename; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000); resolve({ status: "saved" });
      } catch (e) { reject(e); }
    });
  }
  (async function () {
    try {
      if (window.claude && typeof window.claude.use === "function") downloadsNS = await window.claude.use("downloads");
      else if (typeof window.claude === "undefined") downloadsNS = { save: anchorSave };
    } catch (e) { downloadsNS = null; }
    updateDownloadUI();
  })();
  const say = (msg) => { $("saveIndicator").textContent = msg; };

  /* ================= segurança dos dados: backup, armazenamento persistente, instalação ================= */
  const LASTBK = "asset-planning-lastbackup", BACKUP_DAYS = 14;
  const buildId = () => { const m = document.querySelector('meta[name="build-id"]'); return m ? m.content : ""; };
  const isStandaloneApp = () => (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isHosted = () => document.documentElement.dataset.host === "pages";
  let storagePersisted = null, installEvt = null;
  function lastBackup() { try { const v = localStorage.getItem(LASTBK); return v ? new Date(v) : null; } catch (e) { return null; } }
  function markBackup() { try { localStorage.setItem(LASTBK, new Date().toISOString()); } catch (e) { /* ignore */ } renderDataSafety(); }
  function backupAgeDays() { const d = lastBackup(); return d && !isNaN(d) ? Math.floor((Date.now() - d.getTime()) / 864e5) : null; }
  function renderDataSafety() {
    const age = backupAgeDays(), d = lastBackup();
    const overdue = age == null || age > BACKUP_DAYS;
    let html = '<div class="safety-box ' + (overdue ? "warn" : "ok") + '"><b>' + (age == null ? "Nenhum backup em arquivo neste aparelho." : "Último backup: " + d.toLocaleDateString("pt-BR") + " (" + (age === 0 ? "hoje" : "há " + age + (age === 1 ? " dia" : " dias")) + ").") + "</b> " +
      (overdue ? "Os dados ficam só neste navegador: se o histórico for limpo ou o aparelho trocado, eles se perdem. Salve um backup em arquivo e guarde em local seguro." : "Mantenha o hábito: salve um novo backup depois de cada reunião.") + "</div>";
    if (storagePersisted === false) html += '<div class="safety-note">O navegador ainda não marcou este armazenamento como permanente; o backup em arquivo é a garantia.</div>';
    if (isIOS() && !isStandaloneApp() && isHosted()) html += '<div class="safety-note"><b>iPhone e iPad:</b> o Safari pode apagar os dados de um site sem uso por 7 dias. Para evitar, toque em Compartilhar e em “Adicionar à Tela de Início”, e abra o app por esse ícone.</div>';
    if (installEvt) html += '<div class="safety-note"><button class="btn-small primary" type="button" data-install="1">Instalar como aplicativo</button> Abre em janela própria e funciona sem internet.</div>';
    if (buildId()) html += '<div class="safety-note">Versão do app: ' + esc(buildId()) + (isStandaloneApp() ? " (instalado)" : "") + "</div>";
    document.querySelectorAll(".data-safety-slot").forEach((el) => { el.innerHTML = html; el.querySelectorAll("[data-install]").forEach((b) => b.addEventListener("click", async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* ignore */ } installEvt = null; renderDataSafety(); })); });
  }
  async function askPersist() {
    try { if (navigator.storage && navigator.storage.persist) { storagePersisted = (await navigator.storage.persisted()) || (await navigator.storage.persist()); renderDataSafety(); } } catch (e) { /* ignore */ }
  }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; renderDataSafety(); });
  window.addEventListener("appinstalled", () => { installEvt = null; renderDataSafety(); });
  document.addEventListener("pointerdown", askPersist, { once: true });
  if (isHosted() && "serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => { /* sem service worker o app segue funcionando online */ });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) $("saveIndicator").textContent = "Nova versão do app instalada. Recarregue a página para usá-la."; });
  }
  $("backupExport").addEventListener("click", function () { this.select(); });

  function dlError(e) { say(e && e.code === "declined" ? "Salvamento cancelado." : "Não foi possível salvar o arquivo neste ambiente."); }

  const toastData = (m) => { say(m); $("dataToast").textContent = m; };
  // Um arquivo com todos os clientes; cifrado quando a senha está ligada
  async function exportBackup() {
    if (!downloadsNS) return;
    if (saveTimer) saveNow();
    try {
      const all = book.exportAll(new Date().toISOString()), txt = JSON.stringify(all, null, store.protectedOn() ? 0 : 2);
      const cur = all.clients.find((x) => x.id === clientId); if (!cur) { toastData("O cliente aberto não está salvo neste aparelho: o backup não foi gerado."); return; }
      await downloadsNS.save({ filename: "asset-planning-backup.json", data: store.protectedOn() ? await store.sealFile(txt) : txt });
      markBackup(); toastData("Backup salvo com " + all.clients.length + (all.clients.length === 1 ? " cliente" : " clientes") + (store.protectedOn() ? ", protegido pela sua senha." : ", sem senha: guarde em local seguro."));
    } catch (e) { dlError(e); }
  }

  /* ---------- clientes ---------- */
  function openState(s, id) { clientId = id; resumeTab = null; Object.keys(stageLast).forEach((k) => delete stageLast[k]); try { localStorage.removeItem(TABKEY); } catch (e) { /* ignore */ } state = s; }
  function redrawAll(tab) {
    recomputeRowSeq(); verSel = { a: null, b: "cur" }; trade.goalId = null; trade.monthly = null; trade.sig = ""; trade.formSig = ""; goalDel.goalId = null; settledMsg = "";
    fillAll(); Object.keys(ROW_UI).forEach(renderRows); Object.keys(CARD_UI).forEach(renderCards); setTab(tab); saveNow();
  }
  const cToast = (m) => { $("clientToast").textContent = m; };
  const clientLabel = (n) => n || "Cliente sem nome";
  function switchClient(id, tab) {
    if (id === clientId) { setTab(tab || "open"); return; }
    if (!saveNow()) { cToast("Troca cancelada: o cliente aberto não pôde ser salvo."); return; }
    let s = null; try { s = book.open(id); } catch (e) { saveFailed(e); return; }
    if (!s) { cToast("Não foi possível ler os dados deste cliente. Nada foi alterado."); return; }
    openState(Engine.normalizeState(s), id); redrawAll(tab || "home"); cToast("Cliente aberto: " + clientLabel(state.client.name) + ".");
  }
  function addClient(s) {
    if (!saveNow()) return null;
    const id = Clients.newId(); try { book.add(id, s, infoOf(s)); } catch (e) { try { book.drop(id); } catch (x) { /* ignore */ } saveFailed(e); return null; }
    return id;
  }
  function renderClients() {
    if (saveTimer) saveNow();   // a lista mostra o nome e os valores já gravados
    const q = $("clientSearch").value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), norm = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const all = book.reg().list, list = all.filter((x) => !q || norm(x.name).includes(q)).sort((x, y) => (y.id === clientId) - (x.id === clientId) || (y.at || "").localeCompare(x.at || ""));
    $("clientSearch").style.display = all.length > 5 || q ? "" : "none";
    $("clientList").innerHTML = list.map((x) => {
      const cur = x.id === clientId, d = x.at ? new Date(x.at) : null;
      return '<div class="cl-row' + (cur ? " on" : "") + '" data-id="' + x.id + '"><div class="cl-n"><b>' + esc(clientLabel(x.name)) + "</b>" + (cur ? ' <span class="badge good">aberto</span>' : "") + "<small>" + money(x.net) + " de patrimônio líquido · " + x.done + " de " + STAGES.length + " etapas" + (d && !isNaN(d) ? " · alterado em " + d.toLocaleDateString("pt-BR") : "") + '</small></div><div class="cl-a no-pdf">' + (cur ? "" : '<button class="btn-small primary" type="button" data-cl="open">Abrir</button>') + (all.length > 1 ? '<button class="btn-danger" type="button" data-cl="del">Excluir</button>' : "") + "</div></div>";
    }).join("") || '<div class="erow-empty">Nenhum cliente encontrado.</div>';
    $("clientList").querySelectorAll('[data-cl="open"]').forEach((b) => b.addEventListener("click", () => switchClient(b.closest(".cl-row").dataset.id)));
    $("clientList").querySelectorAll('[data-cl="del"]').forEach((b) => armed(b, "Clique de novo: excluir de vez", () => {
      const id = b.closest(".cl-row").dataset.id, rest = book.reg().list.filter((x) => x.id !== id), nm = clientLabel((book.reg().list.find((x) => x.id === id) || {}).name);
      if (!rest.length) return;
      if (id === clientId) { let nx = null; for (const x of rest) { nx = null; try { nx = book.open(x.id); } catch (e) { saveFailed(e); return; } if (nx) { openState(Engine.normalizeState(nx), x.id); break; } } if (!nx) { cToast("Nenhum outro cliente pôde ser aberto; nada foi excluído."); return; } book.drop(id); redrawAll("home"); }
      else { book.drop(id); renderClients(); }
      cToast(nm + " excluído deste aparelho. Backups antigos ainda podem conter os dados.");
    }));
  }
  $("clientSearch").addEventListener("input", renderClients);
  $("btnNewClient").addEventListener("click", () => { $("newClientForm").hidden = false; $("newClientName").focus(); });
  $("newClientCancel").addEventListener("click", () => { $("newClientForm").hidden = true; });
  $("newClientForm").addEventListener("submit", (e) => {
    e.preventDefault(); const nm = $("newClientName").value.trim(); if (!nm) { cToast("Escreva um nome ou identificador."); return; }
    const s = Engine.blankState(); s.client.name = nm; Object.assign(s.pro, state.pro);
    const id = addClient(s); if (!id) return; $("newClientName").value = ""; $("newClientForm").hidden = true; switchClient(id, "open");
  });
  $("btnDupClient").addEventListener("click", () => {
    const s = Engine.normalizeState(JSON.parse(JSON.stringify(state))); s.client.name = (clientLabel(state.client.name) + " (cópia)").slice(0, 80);
    if (addClient(s)) { renderClients(); cToast("Cópia criada. O cliente original continua aberto."); }
  });
  $("whoLine").addEventListener("click", () => { setTab("home"); $("clientsBlock").scrollIntoView({ block: "start" }); });

  /* ---------- abrir arquivo de backup: entra como cliente a mais, nunca por cima de quem já está aqui ---------- */
  let pendingFile = null;
  function importClients(o) {
    const list = Clients.parseBackup(o); if (!list || !list.length) { toastData("Este arquivo não é um backup desta ferramenta. Nada foi alterado."); return; }
    if (!saveNow()) return;
    let added = 0, same = 0, copies = 0, failed = 0;
    for (const x of list) {
      try {
        const s = Engine.normalizeState(x.state), here = x.id ? book.read(x.id) : null, txt = JSON.stringify(s);
        if (book.reg().list.some((y) => JSON.stringify(Engine.normalizeState(book.read(y.id))) === txt)) { same++; continue; }
        if (here) { s.client.name = (clientLabel(s.client.name) + " (do backup)").slice(0, 80); copies++; } else added++;
        const id = x.id && !here && !book.reg().list.some((y) => y.id === x.id) ? x.id : Clients.newId();
        try { book.add(id, s, infoOf(s)); } catch (e) { try { book.drop(id); } catch (z) { /* ignore */ } throw e; }
      } catch (e) { failed++; saveFailed(e); break; }
    }
    renderClients();
    toastData((failed ? "Importação interrompida por falta de espaço. " : "") + [added ? added + (added === 1 ? " cliente adicionado" : " clientes adicionados") : "", copies ? copies + (copies === 1 ? " com versão diferente da daqui, trazido" : " com versões diferentes das daqui, trazidos") + " como cópia “(do backup)”" : "", same ? same + (same === 1 ? " já estava igual" : " já estavam iguais") : ""].filter(Boolean).join("; ") + ". O cliente aberto não mudou.");
  }
  $("btnRestoreFile").addEventListener("click", () => $("restoreFile").click());
  $("restoreFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    pendingFile = null; $("filePassForm").hidden = true;
    let o = null; try { o = JSON.parse(await f.text()); } catch (x) { toastData("Não foi possível ler o arquivo: ele está incompleto ou não é um backup desta ferramenta."); return; }
    if (Clients.isEncrypted(o)) { pendingFile = o; $("filePassForm").hidden = false; $("filePass").focus(); toastData("Este backup está protegido. Digite a senha usada quando ele foi salvo."); return; }
    importClients(o);
  });
  $("filePassForm").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!pendingFile) return; toastData("Abrindo…");
    let o = null; try { o = await Clients.openFile(window.crypto, pendingFile, $("filePass").value); } catch (x) { toastData("Senha incorreta ou arquivo danificado. Nada foi alterado."); return; }
    pendingFile = null; $("filePass").value = ""; $("filePassForm").hidden = true; importClients(o);
  });

  /* ---------- senha ---------- */
  function renderVault() {
    const on = store.protectedOn(), box = $("vaultBox");
    if (!store.cryptoOk) { box.innerHTML = '<div class="safety-note">A senha não está disponível nesta forma de abrir o app. Use o endereço com https.</div>'; return; }
    box.innerHTML = "<h4>Senha " + (on ? '<span class="badge good">ligada</span>' : '<span class="badge neutral">desligada</span>') + "</h4><p>" + (on ? "Os dados deste aparelho e os backups novos estão cifrados. O app pede a senha ao abrir." : "Com senha, os dados deste aparelho e os backups ficam cifrados. <b>Se você esquecer a senha, ninguém consegue recuperar os dados.</b>") + "</p>" +
      '<form id="vaultForm" class="cl-new">' + (on ? '<input type="password" id="vaultOld" autocomplete="current-password" placeholder="Senha atual" aria-label="Senha atual">' : "") +
      '<input type="password" id="vaultA" autocomplete="new-password" placeholder="' + (on ? "Nova senha" : "Senha (mínimo " + Clients.MIN_PASS + " caracteres)") + '" aria-label="Nova senha"><input type="password" id="vaultB" autocomplete="new-password" placeholder="Repita a senha" aria-label="Repita a senha">' +
      '<button class="btn-small primary" type="submit">' + (on ? "Trocar a senha" : "Ligar a senha") + "</button>" + (on ? '<button class="btn-small" type="button" id="vaultLock">Bloquear agora</button><button class="btn-danger" type="button" id="vaultOff">Desligar a senha</button>' : "") + "</form>";
    let busy = false;
    const run = async (f) => { if (busy) return; busy = true; box.querySelectorAll("button").forEach((b) => { b.disabled = true; }); try { await f(); } catch (e) { toastData(e && /quota/i.test(e.name + e.message) ? "Sem espaço para cifrar os dados. Nada foi alterado." : "Não foi possível concluir. Os dados continuam como estavam."); } busy = false; box.querySelectorAll("button").forEach((b) => { b.disabled = false; }); };
    $("vaultForm").addEventListener("submit", (e) => { e.preventDefault(); run(async () => {
      const p = $("vaultA").value; if (p.length < Clients.MIN_PASS) { toastData("Use pelo menos " + Clients.MIN_PASS + " caracteres."); return; }
      if (p !== $("vaultB").value) { toastData("As duas senhas não são iguais."); return; }
      if (on && !(await store.verify($("vaultOld").value))) { toastData("A senha atual não confere."); return; }
      if (!saveNow()) return; toastData("Cifrando…"); await store.enable(p); renderVault(); toastData(on ? "Senha trocada. Backups antigos continuam com a senha antiga." : "Senha ligada. Salve um backup novo: os antigos continuam sem senha.");
    }); });
    if (on) {
      $("vaultLock").addEventListener("click", () => run(async () => { if (!saveNow()) return; await store.flush(); location.reload(); }));
      $("vaultOff").addEventListener("click", () => run(async () => { if (!$("vaultOld").value) { toastData("Digite a senha atual para desligar."); return; } if (!saveNow()) return; if (!(await store.disable($("vaultOld").value))) { toastData("A senha atual não confere."); return; } renderVault(); toastData("Senha desligada: os dados deste aparelho voltaram a ficar sem cifra."); }));
    }
  }
  // outra aba do mesmo navegador
  window.addEventListener("storage", async (e) => {
    if (e.storageArea !== localStorage) return;
    if (e.key === null || e.key === Clients.VAULT) { clearTimeout(saveTimer); location.reload(); return; }
    await store.external(e.key); if (active === "home" && !store.locked()) renderClients();
  });
  window.addEventListener("pagehide", () => { if (saveTimer) saveNow(); });

  $("btnExportFile").addEventListener("click", exportBackup);
  $("btnBackupOpen").addEventListener("click", exportBackup);
  $("btnBackupHome").addEventListener("click", exportBackup);

  // PDF: campos de formulário viram texto que quebra linha (input/textarea cortam texto longo); "Como ler" aberto
  function flattenForPdf(root) {
    root.querySelectorAll("details.ts-memory").forEach((d) => { d.open = true; });
    root.querySelectorAll(".ind-card details").forEach((d) => {
      const w = document.createElement("div"); w.className = "how";
      w.innerHTML = "<b class=\"how-t\">Como ler</b>" + d.querySelector("div").innerHTML;
      d.replaceWith(w);
    });
    root.querySelectorAll(".erow input, .erow select, .erow textarea, table.etable input, table.etable select").forEach((f) => {
      let v = "";
      if (f.tagName === "SELECT") v = f.selectedIndex >= 0 ? f.options[f.selectedIndex].text : "";
      else if (f.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(f.value)) v = f.value.split("-").reverse().join("/");
      else v = f.value || "";
      const d = document.createElement("div");
      d.className = "flat" + (f.tagName === "TEXTAREA" ? " flat-block" : "");
      d.textContent = v;
      f.replaceWith(d);
    });
  }

  Object.keys(PDF_SHEETS).forEach((id) => {
    $(id).addEventListener("click", async () => {
      if (!downloadsNS || typeof window.html2pdf !== "function") return;
      const btn = $(id), el = $(PDF_SHEETS[id][0]), root = document.documentElement, prev = root.getAttribute("data-theme");
      const prevStyle = el.getAttribute("style"), idleTxt = btn.textContent;
      btn.disabled = true; btn.textContent = "Gerando PDF…";
      root.setAttribute("data-theme", "light"); document.body.classList.add("pdf-mode");
      el.style.width = "732px"; el.style.maxWidth = "732px";  // margens laterais de 8,05 mm = 732,9 px: largura do canvas = 733 = clientWidth, sem deriva nas quebras de página
      el.style.margin = "0"; el.style.padding = "0 0 10px";
      try {
        renderAll();
        await new Promise((r) => setTimeout(r, 650));
        flattenForPdf(el);  // depois da espera: a troca de tema re-renderiza os resultados e desfaria a conversão
        const blob = await window.html2pdf().set({ margin: [10, 8.05, 10, 8.05], image: { type: "jpeg", quality: 0.95 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }, pagebreak: { mode: ["css", "legacy"], avoid: ["tr, .keep, .kpi-row, .split-row, .card-pair, .two-col, .ind-grid, .top3, .erow, .sug, .mini-bar-section, .sens-wrap, .form-card, .result-card, .chart-box, .chart-panel, .banner"] } }).from(el).outputPdf("blob");
        await downloadsNS.save({ filename: PDF_SHEETS[id][1], data: blob });
      } catch (e) { console.error("[asset-planning] falha ao gerar PDF:", e && (e.stack || e.message || e)); if (e && e.code) dlError(e); else say("Não foi possível gerar o PDF neste ambiente."); }
      finally {
        if (prev === null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", prev);
        document.body.classList.remove("pdf-mode");
        if (prevStyle === null) el.removeAttribute("style"); else el.setAttribute("style", prevStyle);
        document.querySelectorAll(".html2pdf__overlay").forEach((n) => n.remove());
        btn.disabled = false; btn.textContent = idleTxt;
        renderAll();
      }
    });
  });

  function armed(btn, armedLabel, action) {
    const idle = btn.textContent; let timer = null;
    btn.addEventListener("click", () => {
      if (!timer) { btn.textContent = armedLabel; timer = setTimeout(() => { btn.textContent = idle; timer = null; }, 4000); return; }
      clearTimeout(timer); timer = null; btn.textContent = idle; action();
    });
  }
  function applyState(s, toOpen) {
    settledMsg = "";
    state = s; recomputeRowSeq(); verSel = { a: null, b: "cur" }; trade.goalId = null; trade.monthly = null; trade.sig = ""; trade.formSig = ""; goalDel.goalId = null;
    fillAll(); Object.keys(ROW_UI).forEach(renderRows); Object.keys(CARD_UI).forEach(renderCards);
    if (toOpen) setTab("open"); else { markSeen(active); renderAll(); }
    saveNow();
  }
  $("btnImport").addEventListener("click", () => {
    const txt = $("backupImport").value.trim(); if (!txt) return;
    try { const parsed = JSON.parse(txt); if (!parsed || typeof parsed !== "object") throw new Error("formato"); if (Clients.isEncrypted(parsed) || parsed.kind) { if (parsed.kind === "asset-planning-clients") { $("backupImport").value = ""; importClients(parsed); } else say("Backup com senha: use “Abrir arquivo de backup” no Início."); return; } applyState(Engine.normalizeState(parsed), true); $("backupImport").value = ""; say("Backup restaurado e validado."); }
    catch (e) { say("Não foi possível ler este backup: o texto está incompleto ou não é um JSON válido."); }
  });
  armed($("btnReset"), "Clique de novo: substituir pelo exemplo", () => applyState(Engine.normalizeState(null), true));
  armed($("btnWipe"), "Clique de novo: apagar todos os clientes", () => {
    clearTimeout(saveTimer); saveTimer = null; store.wipe(); clientId = Clients.newId(); try { localStorage.removeItem(TABKEY); localStorage.removeItem(LASTBK); } catch (e) { /* ignore */ }
    applyState(Engine.normalizeState(null), true); clearTimeout(saveTimer); saveTimer = null; store.wipe(); try { localStorage.removeItem(TABKEY); } catch (e) { /* ignore */ } renderVault();
    say("Dados apagados deste navegador. O exemplo padrão está carregado na tela (não salvo).");
  });

  /* ================= inicialização ================= */
  document.querySelectorAll(".sel-vig").forEach((s) => { s.innerHTML = Object.keys(Irpf.TAX).sort().reverse().map((k) => '<option value="' + k + '">' + esc(Irpf.TAX[k].short) + "</option>").join(""); });
  const STRESS_FIELDS = [["dRet", "Δ retorno real (p.p.)", "pct"], ["dAporte", "Δ aporte mensal (%)", "pct"], ["dGasto", "Δ gasto desejado (%)", "pct"], ["shock", "Queda do patrimônio ao aposentar (%)", "pct"], ["custo", "Custo extraordinário (R$)", "money"], ["custoIdade", "…aos (idade)", "int"], ["dHor", "Δ horizonte (anos)", "int"]];
  $("stressForm").innerHTML = [["cons", "Conservador"], ["crise", "Crise inicial"], ["long", "Longevidade"], ["flex", "Flexível"]].map(([k, name]) => '<div class="stress-card"><div class="stress-title">' + name + '</div><div class="field-row">' + STRESS_FIELDS.map(([f, l, t]) => '<div class="field"><label>' + l + "</label><input " + (t === "int" ? 'type="number"' : 'type="text" inputmode="decimal" ' + (t === "pct" ? 'data-pct="1"' : 'data-money="1"')) + ' data-path="stress.' + k + "." + f + '"></div>').join("") + "</div></div>").join("");
  $("qualGrid").innerHTML = [["liquid", "Recursos financeiros"], ["illiquid", "Patrimônio imobilizado"], ["debts", "Dívidas"], ["income", "Receita mensal"], ["expense", "Despesa mensal"], ["executed", "Aporte realizado"], ["desired", "Padrão de vida desejado"], ["rates", "Retorno e inflação"]].map(([k, l]) => "<div><label>" + l + '</label><select data-path="quality.' + k + '">' + L_QUALITY.map((o) => '<option value="' + o[0] + '">' + o[1] + "</option>").join("") + "</select></div>").join("");
  Engine.setTaxProvider((m) => Irpf.withdrawalTax(m.taxRows, m.irpf.vig, m.retTax.manual).tau);
  $("goDiag").addEventListener("click", () => setTab("diag"));
  $("succPresetExtra").addEventListener("click", succPreset("extrajudicial"));
  $("succPresetJud").addEventListener("click", succPreset("judicial"));
  $("mcReseed").addEventListener("click", () => { state.mc.seed = 1 + Math.floor(Math.random() * 999999); fillAll(); renderAll(); scheduleSave(); });
  $("aoiPick").addEventListener("change", () => { state.debtPlan.pickId = Number($("aoiPick").value) || 0; renderAll(); scheduleSave(); });
  armed($("addPhaseEx"), "Clique de novo: substituir as fases", () => {
    const D = state.cashflow.desiredWithdrawal, r = state.profile.retireAge;
    state.phases.on = true;
    state.phaseRows = [{ id: rowSeq++, ageFrom: Math.min(r + 10, state.profile.horizonAge - 1), pct: 85, health: 0, label: "Fase mais lenta" }, { id: rowSeq++, ageFrom: Math.min(r + 20, state.profile.horizonAge - 1), pct: 75, health: Math.round(D * 0.08 / 100) * 100, label: "Fase tardia: menos consumo, mais saúde" }];
    fillAll(); renderCards("phaseRows"); renderAll(); scheduleSave();
  });
  armed($("fillTax"), "Clique de novo: substituir as linhas", () => {
    const kindOf = (l) => (/pgbl/i.test(l) ? "pgbl" : /vgbl|previd/i.test(l) ? "vgbl" : /\b(lci|lca|cri|cra)\b|poupan|isent/i.test(l) ? "isento" : "tributavel");
    state.taxRows = state.diag.bsAssets.filter((x) => x.purpose === "aposentadoria" && x.liq !== "iliquida" && x.value > 0).map((x) => { const k = kindOf(x.label); return { id: rowSeq++, label: x.label, kind: k, value: x.value, gainPct: k === "pgbl" || k === "isento" ? 100 : 50, regime: "regressivo", years: k === "tributavel" ? 5 : 10, monthly: 0 }; });
    renderCards("taxRows"); renderAll(); scheduleSave(); say(state.taxRows.length ? "Linhas criadas por palavras-chave do nome: revise tipo, % de ganho e anos." : "Nenhum ativo de aposentadoria no Diagnóstico.");
  });
  { const bk = $("backupExport").closest("details"); if (bk) bk.addEventListener("toggle", () => { if (bk.open) $("backupExport").value = JSON.stringify(state, null, 2); }); }
  $("suggestCommit").addEventListener("click", () => suggestCommitments(false));
  armed($("refreshCommit"), "Clique de novo: atualizar valores", () => suggestCommitments(true));
  FLOW.forEach((t) => { const sh = document.querySelector("#pane-" + t + " .sheet"); if (sh) { const nav = document.createElement("div"); nav.className = "stepnav no-pdf"; sh.appendChild(nav); } });
  fillAll(); wireFields(); Object.keys(ROW_UI).forEach(renderRows); Object.keys(CARD_UI).forEach(renderCards);
  if (!store.locked()) saveNow();
  setTab(active); renderVault();
  if (!store.locked()) saveNow();
  else {
    const lk = $("lockScreen"); lk.hidden = false; document.body.classList.add("locked"); $("lockPass").focus();
    $("lockForm").addEventListener("submit", async (e) => {
      e.preventDefault(); $("lockGo").disabled = true; $("lockMsg").textContent = "Abrindo…";
      let u = { ok: false }; try { u = await store.unlock($("lockPass").value); } catch (x) { /* senha não confere */ }
      $("lockGo").disabled = false; $("lockPass").value = "";
      if (!u.ok) { $("lockMsg").textContent = "Senha incorreta."; $("lockPass").focus(); return; }
      if (u.bad.includes(KEY) || u.bad.includes(Clients.REG)) { store.relock(); $("lockMsg").textContent = "Os dados deste aparelho estão danificados e não puderam ser abertos. Nada foi alterado; restaure um backup."; return; }
      $("lockMsg").textContent = ""; lk.hidden = true; document.body.classList.remove("locked");
      state = loadState(); redrawAll("home"); renderVault(); if (u.bad.length) cToast(u.bad.length + " cliente(s) não puderam ser lidos.");
    });
    armed($("lockWipe"), "Clique de novo: apagar tudo", () => { store.wipe(); try { localStorage.removeItem(TABKEY); localStorage.removeItem(LASTBK); } catch (e) { /* ignore */ } location.reload(); });
  }
})();
/* APP:END */
