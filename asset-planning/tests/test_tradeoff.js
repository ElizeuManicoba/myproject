// Meta com o aporte: conferência dos três cenários por cálculo independente (séries geométricas fechadas, sem laço e sem o motor),
// integração com metas, normalização, síntese e versões.
const E = require("../src/engine.js"), G = require("../src/goals.js"), T = require("../src/tradeoff.js"), Y = require("../src/synthesis.js"), V = require("../src/versions.js"), P = require("../src/planning.js");
let fails = 0;
const ok = (n, c, x) => { if (!c) { fails++; console.log("FAIL", n, x === undefined ? "" : x); } else console.log("ok  ", n, x === undefined ? "" : x); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const clone = (o) => JSON.parse(JSON.stringify(o));
const NOW = new Date(2026, 11, 11, 10);       // 11/12/2026 → faculdade em 1º/jan/2032 = 61 meses

// ---------- o caso de validação, por fórmula fechada ----------
// 45 → 65 → 100 anos; R$ 1 milhão; R$ 7.000 no fim de cada mês, constantes em poder de compra; renda desejada R$ 30.000;
// 11% nominal e 5,5% de inflação; Consumir a Reserva com legado zero; meta de R$ 120.000 em 61 meses a 3% real, saldo zero.
const r = Math.pow(1.11 / 1.055, 1 / 12) - 1, n1 = 240, nR = 420, i = Math.pow(1.03, 1 / 12) - 1, n = 61;
const fv = (k) => (Math.pow(1 + r, k) - 1) / r;                        // valor futuro de R$ 1/mês por k meses
const AF = (Math.pow(1 + i, n) - 1) / i, M = 120000 / AF;              // aporte que fecha a meta
const pay = r / (1 - Math.pow(1 + r, -nR));                            // renda por R$ 1 de reserva aos 65
const RA = 1e6 * Math.pow(1 + r, n1) + 7000 * fv(n1);
const RB = RA - M * fv(n) * Math.pow(1 + r, n1 - n);                  // tira M nos 61 primeiros meses e devolve depois
const RC = RA - M * fv(n1);                                            // tira M pelos 240 meses
const inc = { A: RA * pay, B: RB * pay, C: RC * pay };
ok("meta: fator 65,7402 e aporte de R$ 1.825,37 juntam R$ 120.000 em 61 meses", near(AF, 65.740236, 1e-6) && near(M, 1825.366127, 1e-6), M.toFixed(4));
ok("fórmula fechada: R$ 28.959,15 · R$ 27.577,58 · R$ 25.086,80 (Decimal de 50 dígitos, conferido à parte)", near(inc.A, 28959.15, 0.005) && near(inc.B, 27577.58, 0.005) && near(inc.C, 25086.80, 0.005), [inc.A, inc.B, inc.C].map((x) => x.toFixed(4)).join(" · "));

const s = E.defaultState();
const goals = T.eligible(s, NOW), fac = goals.find((g) => g.label === "Faculdade dos filhos");
ok("o exemplo é o caso de validação (idades, patrimônio, aporte, renda, taxas, legado, sem renda extra)", s.profile.currentAge === 45 && s.profile.retireAge === 65 && s.profile.horizonAge === 100 && s.assets.liquid === 1e6 && s.cashflow.executed === 7000 && s.cashflow.desiredWithdrawal === 30000 && s.rates.nominal === 11 && s.rates.inflation === 5.5 && s.cashflow.minLegacy === 0 && !s.retIncome.length && s.cashflow.escalate);
ok("faculdade: 61 meses, saldo zero, 3% real, valor que fecha = M", fac && fac.months === 61 && fac.saved === 0 && fac.rate === 3 && near(fac.pmt, M, 1e-6) && fac.endLabel === "jan/2032");
const ev = T.evaluate(s, { goalId: fac.id, monthly: fac.pmt, after: "aposentadoria" }, NOW), S = ev.scenarios;
ok("motor = fórmula independente, ao centavo: plano atual", near(S.none.income, inc.A, 0.005), S.none.income.toFixed(4));
ok("motor = fórmula independente, ao centavo: redireciona 61 meses e devolve", near(S.during.income, inc.B, 0.005), S.during.income.toFixed(4));
ok("motor = fórmula independente, ao centavo: redireciona pelos 20 anos", near(S.keep.income, inc.C, 0.005), S.keep.income.toFixed(4));
ok("reservas aos 65 batem: 5.671.423,77 · 5.400.852,73 · 4.913.052,96", near(S.none.reserve, RA, 0.01) && near(S.during.reserve, RB, 0.01) && near(S.keep.reserve, RC, 0.01) && near(RA, 5671423.77, 0.01) && near(RB, 5400852.73, 0.01) && near(RC, 4913052.96, 0.01));
ok("cobertura: 96,5% · 91,9% · 83,6% da renda desejada", near(S.none.coverage, 0.965305, 1e-5) && near(S.during.coverage, 0.919253, 1e-5) && near(S.keep.coverage, 0.836227, 1e-5));
ok("a família junta R$ 120.000 e a aposentadoria segue com R$ 5.175 e depois R$ 7.000", near(ev.funded, 120000, 1e-6) && near(ev.retirement.during, 7000 - M, 1e-9) && ev.retirement.after === 7000 && ev.monthsAfter === 179);
ok("diferença na renda: −R$ 1.381,57 (só durante) e −R$ 3.872,35 (pelos 20 anos)", near(S.during.income - S.none.income, -1381.57, 0.01) && near(S.keep.income - S.none.income, -3872.35, 0.01));
ok("compensar o caminho B pede R$ 651,25/mês até os 65", near(ev.compensate, (RA - RB) / fv(n1), 1e-6) && near(ev.compensate, 651.25, 0.01), ev.compensate.toFixed(4));
ok("memória de cálculo do app (soma explícita) também bate e marca o plano como simples", ev.memory.simple && near(ev.memory.none.income, inc.A, 0.005) && near(ev.memory.during.income, inc.B, 0.005) && near(ev.memory.keep.income, inc.C, 0.005) && near(ev.memory.annuity, 1 / pay, 1e-6));
ok("frase: valor, prazo, data, destino e renda", (() => { const t = T.sentence(ev).replace(/ /g, " "); return t.includes("R$ 1.825 por mês") && t.includes("61 meses") && t.includes("jan/2032") && t.includes("volta inteiro") && t.includes("R$ 28.959 para R$ 27.578") && t.includes("R$ 1.382 a menos"); })());

// ---------- comportamento ----------
ok("explorar não muda o estado", s.redirects.length === 0 && s.cashflow.executed === 7000);
ok("valor acima do aporte é limitado ao aporte", T.evaluate(s, { goalId: fac.id, monthly: 99999, after: "aposentadoria" }, NOW).monthly === 7000);
ok("valor abaixo: mostra quanto falta para a meta", (() => { const e = T.evaluate(s, { goalId: fac.id, monthly: 1000, after: "aposentadoria" }, NOW); return near(e.funded, 1000 * AF, 1e-6) && near(e.shortfall, 120000 - 1000 * AF, 1e-6); })());
ok("meta que vence depois da aposentadoria: o desvio vai só até os 65 e o dinheiro rende até a data", (() => { const q = clone(s); q.goals[0].year = 2048; const g = T.eligible(q, NOW).find((x) => x.id === 1); const e = T.evaluate(q, { goalId: 1, monthly: 500, after: "aposentadoria" }, NOW); return g.afterRetire && g.redirectMonths === 240 && e.monthsAfter === 0 && near(e.funded, 500 * G.annuityFV(240, i) * Math.pow(1 + i, g.months - 240), 1e-6); })());
ok("meta vencida ou sem ano não entra; sem aporte não há o que redirecionar", (() => { const q = clone(s); q.goals[2].year = 2020; q.goals[1].year = 0; const ids = T.eligible(q, NOW).map((x) => x.id); const z = clone(s); z.cashflow.executed = 0; return ids.join() === "1" && T.evaluate(z, { goalId: 1, monthly: 100 }, NOW).reason === "sem_aporte"; })());

// ---------- decisão gravada: motor, metas, síntese, versões, normalização ----------
const d = clone(s); d.redirects.push({ id: 50, goalId: 1, goalLabel: "Faculdade dos filhos", monthly: M, months: 61, after: "aposentadoria", owner: "cliente", review: "2027-06-30", decidedOn: "2026-12-11", words: "x" });
ok("com a decisão gravada, o plano vigente é o caminho B", near(E.analyze(d, 0).consume.maxSpend, inc.B, 0.005));
const dk = clone(d); dk.redirects[0].after = "fora";
ok("com destino “fora”, o plano vigente é o caminho C", near(E.analyze(dk, 0).consume.maxSpend, inc.C, 0.005));
const ev2 = T.evaluate(d, { goalId: 1, monthly: M, after: "aposentadoria" }, NOW);
ok("explorar a mesma meta com decisão: compara com o plano sem ela e reconhece a decisão vigente", near(ev2.scenarios.none.income, inc.A, 0.005) && near(ev2.vigente.income, inc.B, 0.005) && Math.abs(ev2.delta) < 0.005 && ev2.adopted && ev2.adopted.id === 50);
ok("outra meta só pode usar o que sobra do aporte", T.evaluate(d, { goalId: 2, monthly: 99999 }, NOW).maxMonthly === 7000 - M);
const bs = P.balanco(d), fl = P.fluxo(d, bs), ga = G.analyze(d, fl, bs, NOW, null), g1 = ga.rows.find((x) => x.id === 1);
ok("Objetivos: a faculdade fica financiada pelo aporte redirecionado", near(g1.viaRedirect, M, 1e-6) && g1.status === "no_caminho" && near(ga.totals.redirected, M, 1e-9) && near(ga.totals.retirement, 7000 - M, 1e-9));
ok("Objetivos: sem decisão, a distribuição é a mesma de antes (nada redirecionado)", (() => { const b2 = P.balanco(s), f2 = P.fluxo(s, b2), a2 = G.analyze(s, f2, b2, NOW, null); return a2.totals.redirected === 0 && a2.rows.every((x) => x.viaRedirect === 0) && a2.totals.available === Math.max(0, f2.surplus - 7000); })());
const cm = Y.commitments(Y.context(d, NOW), {}), rc = cm.find((x) => x.source === "redirect:1");
ok("IPS: compromisso sugerido com valor, prazo da meta, revisão e destino; sem duplicar a meta", rc && near(rc.value, M, 0.01) && rc.due === "2032-01-01" && rc.review === "2027-06-30" && rc.text.includes("volta para a aposentadoria") && !cm.some((x) => x.source === "meta:1") && cm.find((x) => x.source === "aporte_apos").text.includes("redirecionados"));
ok("Versões: a decisão aparece entre as mudanças", V.changes(s, d).some((c) => c.label === "Redirecionamento para meta adicionado(a): Faculdade dos filhos") && V.changes(d, dk).some((c) => c.label.includes("destino ao fim da meta")));
ok("validação avisa quando o redirecionado supera o aporte", (() => { const q = clone(d); q.redirects[0].monthly = 9000; return E.validate(q).warnings.some((w) => w.includes("supera o aporte mensal")); })());
ok("normalização: datas, destino, responsável e valores inválidos são saneados; versão 7", (() => { const q = E.normalizeState({ redirects: [{ goalId: "1", monthly: -5, months: 99999, after: "x", owner: "y", review: "amanhã", decidedOn: "2026-13-45x", words: "w".repeat(3000) }], commitments: [{ text: "a", review: "ontem" }] }); const x = q.redirects[0]; return q.meta.version === 7 && x.goalId === 1 && x.monthly === 0 && x.months === 1200 && x.after === "aposentadoria" && x.owner === "cliente" && x.review === "" && x.decidedOn === "" && x.words.length === 1000 && q.commitments[0].review === ""; })());
ok("estado antigo (v6) migra sem decisões", (() => { const q = E.normalizeState({ meta: { version: 6 }, cashflow: { executed: 5000 } }); return q.redirects.length === 0 && q.meta.version === 7; })());

// ======================= regressões da revisão do PR #3 =======================
E.setClock(() => NOW);
const NOMINAL_M = (t) => Math.pow(1 + 0.055, -(t + 1) / 12);   // R$ 1 nominal no fim do mês t+1, em R$ de hoje (inflação de 5,5% a.a.)

// ---- caso 1: meta que vence depois da aposentadoria usa o mesmo número de aportes no simulador e em Objetivos
const c1 = E.defaultState(); c1.profile.currentAge = 64; c1.profile.retireAge = 65;
c1.goals = [{ id: 1, label: "Reforma", kind: "outro", amount: 25000, year: 2029, priority: "essencial", saved: 0, rate: 0 }];
const e1 = T.evaluate(c1, { goalId: 1, monthly: 1000, after: "aposentadoria" }, NOW);
ok("caso 1 · simulador: 12 aportes de R$ 1.000 a retorno zero juntam R$ 12.000 = 48% da meta de R$ 25.000", e1.months === 12 && e1.goal.months === 25 && near(e1.funded, 12000, 1e-9) && near(e1.fundedPct, 0.48, 1e-12));
const a1 = E.normalizeState(Object.assign(clone(c1), { redirects: [{ id: 7, goalId: 1, goalLabel: "Reforma", monthly: 1000, months: e1.months, after: "aposentadoria", decidedOn: "2026-12-11" }] }));
const b1 = P.balanco(a1), f1 = P.fluxo(a1, b1), r1 = G.analyze(a1, f1, b1, NOW, null).rows[0], e1b = T.evaluate(a1, { goalId: 1, monthly: 1000, after: "aposentadoria" }, NOW);
ok("caso 1 · Objetivos depois de adotar: também 12 aportes, R$ 12.000 e 48% (antes contava 25 aportes e 100%)", r1.redirectMonths === 12 && near(r1.redirectFV, 12000, 1e-9) && near(r1.reachPct, 0.48, 1e-12) && r1.status === "parcial", r1.reachPct);
ok("caso 1 · simulador depois de adotar: decisão com 12 aportes restantes e os mesmos 48%", e1b.adopted && e1b.adoptedLeft === 12 && near(e1b.fundedPct, r1.reachPct, 1e-12) && a1.redirects[0].endsOn === "2027-12-01");
ok("caso 1 · com retorno da meta, o dinheiro rende até a data da meta nas duas telas", (() => { const q = clone(a1); q.goals[0].rate = 3; const e = T.evaluate(q, { goalId: 1, monthly: 1000 }, NOW), r = G.analyze(q, f1, b1, NOW, null).rows[0]; let exp = 0; for (let t = 0; t < 12; t++) exp += 1000 * Math.pow(1.03, (25 - t - 1) / 12); return near(e.funded, exp, 1e-6) && near(r.redirectFV, exp, 1e-6) && near(e.fundedPct, r.reachPct, 1e-12); })());

// ---- caso 2: revisão anual calcula o prazo restante até o vencimento acordado
const LATER = new Date(2027, 11, 11, 10);
const d2 = E.normalizeState(Object.assign(E.defaultState(), { redirects: [{ goalId: 1, goalLabel: "Faculdade dos filhos", monthly: M, months: 61, after: "aposentadoria", decidedOn: "2026-12-11", owner: "cliente", review: "2027-12-11" }] }));
ok("caso 2 · vencimento acordado gravado: 61 meses a partir de dez/2026 vencem em jan/2032", d2.redirects[0].endsOn === "2032-01-01");
ok("caso 2 · prazo restante: 61 meses na decisão, 49 um ano depois", E.monthsLeft(d2.redirects[0], NOW) === 61 && E.monthsLeft(d2.redirects[0], LATER) === 49 && E.monthsLeft(d2.redirects[0], new Date(2032, 0, 15)) === 0);
const cnt = (st, now) => { const a = E.analyze(E.defaultState(), 0, { now: now }).P.base, b = E.analyze(st, 0, { now: now }).P.base; let k = 0; for (let t = 0; t < a.length; t++) if (Math.abs(a[t] - b[t]) > 1e-9) k++; return k; };
ok("caso 2 · o motor desvia 61 aportes na decisão e 49 na revisão um ano depois", cnt(d2, NOW) === 61 && cnt(d2, LATER) === 49);
const ev2b = T.evaluate(d2, { goalId: 1, monthly: M, after: "aposentadoria" }, LATER), g2b = G.analyze(d2, P.fluxo(d2, P.balanco(d2)), P.balanco(d2), LATER, null).rows[0];
ok("caso 2 · simulador e Objetivos na revisão: 49 aportes restantes, mesma data de vencimento", ev2b.adoptedLeft === 49 && ev2b.months === 49 && g2b.months === 49 && g2b.redirectMonths === 49);
ok("caso 2 · compromisso do IPS vence na data acordada e cita o vencimento", (() => { const c = Y.commitments(Y.context(d2, LATER), {}).find((x) => x.source === "redirect:1"); return c && c.due === "2032-01-01" && c.text.includes("até jan/2032") && c.review === "2027-12-11"; })());
ok("caso 2 · Versões mostram a mudança de vencimento e de responsável", (() => { const q = clone(d2); q.redirects[0].endsOn = "2032-07-01"; q.redirects[0].owner = "planejador"; const ch = V.changes(d2, q).map((c) => c.label).join("|"); return ch.includes("vencimento") && ch.includes("responsável"); })());

// ---- caso 3: o que sai da aposentadoria é, mês a mês e em R$ de hoje, o que entra na meta
[true, false].forEach(function (esc) {
  const s3 = E.defaultState(); s3.cashflow.escalate = esc;
  const ev3 = T.evaluate(s3, { goalId: 1, monthly: M, after: "aposentadoria" }, NOW);
  const w3 = clone(s3); w3.redirects = [{ id: 5, goalId: 1, goalLabel: "Faculdade dos filhos", monthly: M, months: ev3.months, after: "aposentadoria" }];
  const pa = E.analyze(s3, 0, { now: NOW }).P.base, pb = E.analyze(w3, 0, { now: NOW }).P.base;
  const out = []; for (let t = 0; t < 240; t++) out.push(pa[t] - pb[t]);
  const nome = esc ? "aporte reajustado" : "aporte fixo em R$ nominais";
  ok("caso 3 · " + nome + ": saída da aposentadoria = entrada na meta nos 240 meses (diferença < R$ 0,000000001)", out.every((x, t) => Math.abs(x - ev3.flows.goal[t]) < 1e-9) && out.slice(61).every((x) => Math.abs(x) < 1e-9));
  ok("caso 3 · " + nome + ": valor do mês em R$ de hoje confere com a inflação de 5,5% a.a.", near(out[0], M * (esc ? 1 : NOMINAL_M(0)), 1e-9) && near(out[60], M * (esc ? 1 : NOMINAL_M(60)), 1e-9), out[0].toFixed(4) + " … " + out[60].toFixed(4));
  let fv = 0; for (let t = 0; t < 61; t++) fv += out[t] * Math.pow(1.03, (61 - t - 1) / 12);
  const g3 = G.analyze(w3, P.fluxo(w3, P.balanco(w3)), P.balanco(w3), NOW, null).rows[0];
  ok("caso 3 · " + nome + ": a meta junta exatamente a soma do que saiu (simulador e Objetivos)", near(ev3.funded, fv, 1e-6) && near(g3.redirectFV, fv, 1e-6), fv.toFixed(2));
  ok("caso 3 · " + nome + ": o valor que fecha a meta usa os mesmos fluxos", (() => { const e = T.evaluate(s3, { goalId: 1, monthly: ev3.goal.pmt }, NOW); return near(e.funded, 120000, 1e-6) && (esc ? near(ev3.goal.pmt, M, 1e-6) : ev3.goal.pmt > M); })(), ev3.goal.pmt.toFixed(2));
  const evk = T.evaluate(s3, { goalId: 1, monthly: M, after: "fora" }, NOW);
  ok("caso 3 · " + nome + ": no destino “fora”, a aposentadoria segue perdendo o valor até os 65 e a meta para de receber no vencimento", evk.flows.out.slice(61).every((x) => x > 0) && evk.flows.goal.slice(61).every((x) => x === 0) && evk.flows.out.slice(0, 61).every((x, t) => Math.abs(x - evk.flows.goal[t]) < 1e-12));
});

// ---- caso 4: meta excluída com decisão vigente
const d4 = E.normalizeState(Object.assign(E.defaultState(), { redirects: [{ goalId: 1, goalLabel: "Faculdade dos filhos", monthly: M, months: 61, after: "aposentadoria", decidedOn: "2026-12-11" }] }));
const o4 = clone(d4); o4.goals = o4.goals.filter((g) => g.id !== 1);
ok("caso 4 · decisão sem meta é apontada na validação", E.validate(o4).warnings.some((w) => w.includes("meta que não existe mais")) && !E.validate(d4).warnings.some((w) => w.includes("meta que não existe mais")));
const v4 = clone(o4); v4.redirects = [];
ok("caso 4 · destino “volta para a aposentadoria”: renda igual ao plano sem decisão (R$ 28.959,15)", near(E.analyze(v4, 0).consume.maxSpend, inc.A, 0.005));
const f4 = clone(o4); f4.redirects = [{ id: 30, goalId: 0, goalLabel: "Orçamento da família", monthly: M, months: 0, after: "fora", owner: "cliente", review: "", decidedOn: "2026-12-11", endsOn: "", reviewedOn: "", words: "" }];
ok("caso 4 · destino “orçamento da família”: sai da aposentadoria até os 65 (renda do caminho C, R$ 25.086,80)", near(E.analyze(f4, 0).consume.maxSpend, inc.C, 0.005));
ok("caso 4 · orçamento: Objetivos conta como redirecionado, sem financiar meta nenhuma", (() => { const a = G.analyze(f4, P.fluxo(f4, P.balanco(f4)), P.balanco(f4), NOW, null); return near(a.totals.redirected, M, 1e-9) && a.rows.every((r) => r.redirect === 0); })());
ok("caso 4 · orçamento: compromisso próprio no IPS, sem prazo de meta", (() => { const c = Y.commitments(Y.context(f4, NOW), {}).find((x) => x.source === "redirect-budget:30"); return c && c.text.includes("orçamento da família") && c.due === "" && c.kind === "aporte"; })());
const m4 = clone(o4); m4.redirects = [{ id: 31, goalId: 2, goalLabel: "Troca de carro", monthly: M, months: T.eligible(o4, NOW).find((g) => g.id === 2).redirectMonths, after: "aposentadoria", decidedOn: "2026-12-11" }];
ok("caso 4 · destino “outra meta”: a nova meta recebe o valor nos meses dela", (() => { const r = G.analyze(m4, P.fluxo(m4, P.balanco(m4)), P.balanco(m4), NOW, null).rows.find((x) => x.id === 2); return r.redirectMonths === 25 && r.redirect === M; })());
ok("caso 4 · ação encerrada aceita o status “cancelada” na normalização", E.normalizeState({ actions: [{ title: "x", status: "cancelada" }] }).actions[0].status === "cancelada");

// ======================= segunda revisão do PR #3 =======================
const iG = Math.pow(1.03, 1 / 12) - 1, afG = (k) => (Math.pow(1 + iG, k) - 1) / iG;
const REFORMA = { id: 9, label: "Reforma", kind: "imovel", amount: 100000, year: 2035, priority: "importante", saved: 0, rate: null };
const fl0 = (st) => P.fluxo(st, P.balanco(st)), bs0 = (st) => P.balanco(st);
const ipsAt = (st, now) => Y.ipsModel(Y.context(st, now), {}).commitments.map((x) => x.source);
const incOf = (k) => (RA - 1825.37 * fv(k) * Math.pow(1 + r, n1 - k)) * pay;   // renda tirando k aportes de R$ 1.825,37 a partir de hoje (fórmula fechada)

// ---- revisão salva (49 → 24 aportes restantes): o cenário vigente usa o prazo salvo; R$ 22.204,02 já reservados, data da meta mantida
const rv = E.normalizeState(Object.assign(E.defaultState(), { redirects: [{ id: 40, goalId: 1, goalLabel: "Faculdade dos filhos", monthly: 1825.37, months: 36, after: "aposentadoria", owner: "planejador", review: "2028-12-11", decidedOn: "2026-12-11", endsOn: "2029-12-01", reviewedOn: "2027-12-11" }] }));
rv.goals.find((g) => g.id === 1).saved = 22204.02;
E.setClock(() => LATER);
const expRv = 22204.02 * Math.pow(1 + iG, 49) + 1825.37 * afG(24) * Math.pow(1 + iG, 25);   // saldo + 24 aportes, rendendo até jan/2032
ok("revisão · conta independente: R$ 72.989,56 = 60,82% da meta", near(expRv, 72989.56, 0.005) && Math.round(expRv / 120000 * 10000) / 100 === 60.82, expRv.toFixed(4));
const rvG = G.analyze(rv, fl0(rv), bs0(rv), LATER, null).rows.find((x) => x.id === 1), rvE = T.evaluate(rv, { goalId: 1, monthly: 1825.37, after: "aposentadoria" }, LATER);
ok("revisão · Objetivos: 24 aportes, R$ 72.989,56 (60,82%)", rvG.redirectMonths === 24 && near(rvG.reachPct * 120000, expRv, 1e-6), (rvG.reachPct * 100).toFixed(4));
ok("revisão · simulador: o plano vigente usa os 24 aportes salvos e chega ao mesmo valor", rvE.adopted && rvE.adoptedLeft === 24 && rvE.months === 24 && near(rvE.funded, expRv, 1e-6) && near(rvE.fundedPct, rvG.reachPct, 1e-12) && rvE.endLabel === "dez/2029");
const aposRv = E.analyze(rv, 0).consume.maxSpend;
ok("revisão · renda marcada como vigente = renda da tela Aposentadoria (e da fórmula fechada com 24 aportes)", near(rvE.scenarios.during.income, aposRv, 1e-6) && near(rvE.vigente.income, aposRv, 1e-6) && Math.abs(rvE.delta) < 1e-6 && near(aposRv, incOf(24), 0.005), aposRv.toFixed(2));
ok("revisão · a simulação até a data da meta vem à parte, como alternativa (49 aportes, R$ 120.000, renda menor)", rvE.alt && rvE.alt.months === 49 && rvE.alt.endLabel === "jan/2032" && near(rvE.alt.funded, 22204.02 * Math.pow(1 + iG, 49) + 1825.37 * afG(49), 1e-6) && near(rvE.alt.scenario.income, incOf(49), 0.005) && rvE.alt.scenario.income < aposRv - 1, rvE.alt && rvE.alt.scenario.income.toFixed(2));
ok("revisão · memória de cálculo usa os mesmos 24 aportes e confere com o motor", rvE.memory.k === 24 && near(rvE.memory.during.income, rvE.scenarios.during.income, 0.005) && near(rvE.memory.fvf, afG(24) * Math.pow(1 + iG, 25), 1e-9));
ok("revisão · prazo salvo além da data da meta: a meta conta só os aportes até a data, igual em Objetivos", (() => { const q = clone(rv); q.redirects[0].endsOn = "2032-07-01"; q.redirects[0].months = 67; const e = T.evaluate(q, { goalId: 1, monthly: 1825.37 }, LATER), g = G.analyze(q, fl0(q), bs0(q), LATER, null).rows.find((x) => x.id === 1); const exp = 22204.02 * Math.pow(1 + iG, 49) + 1825.37 * afG(49); return e.months === 55 && near(e.funded, exp, 1e-6) && near(g.reachPct * 120000, Math.min(120000, exp), 1e-6) && near(e.scenarios.during.income, E.analyze(q, 0).consume.maxSpend, 1e-6); })());
ok("revisão · sem decisão, a simulação vai até a data da meta e não há alternativa", (() => { const q = clone(rv); q.redirects = []; const e = T.evaluate(q, { goalId: 1, monthly: 1825.37 }, LATER); return e.months === 49 && !e.alt && !e.adopted; })());

// ---- vencimento com retorno à aposentadoria (os 24 aportes terminam em nov/2029; vencimento em 1º/dez/2029)
const AFTER = new Date(2030, 0, 11, 10);
rv.commitments = [{ id: 90, text: "Destinar …", kind: "meta", value: 1825.37, freq: "mensal", due: "2029-12-01", owner: "planejador", include: true, source: "redirect:1", review: "2028-12-11" }];
const rvx = clone(rv); rvx.goals.push(clone(REFORMA));
E.setClock(() => AFTER);
ok("vencimento · com retorno: a decisão fica encerrada e não tira mais nada da aposentadoria", (() => { const a = E.redirectNow(rv, rv.redirects[0], AFTER), b = E.redirectNow(rv, rv.redirects[0], LATER); return a.status === "encerrada" && a.out === 0 && !a.toGoal && b.status === "ativa" && b.out === 1825.37; })());
ok("vencimento · com retorno: o motor volta ao aporte inteiro (renda igual ao plano sem a decisão)", (() => { const q = clone(rv); q.redirects = []; return near(E.analyze(rv, 0).consume.maxSpend, E.analyze(q, 0).consume.maxSpend, 1e-9); })());
const gA = G.analyze(rv, fl0(rv), bs0(rv), AFTER, null), gL = G.analyze(rv, fl0(rv), bs0(rv), LATER, null);
ok("vencimento · com retorno: Objetivos libera o valor (R$ 7.000 para a aposentadoria; antes, R$ 5.174,63)", gA.totals.redirected === 0 && gA.totals.retirement === 7000 && gA.rows.find((x) => x.id === 1).redirect === 0 && near(gL.totals.retirement, 7000 - 1825.37, 1e-9));
ok("vencimento · com retorno: o limite do simulador para outra meta volta ao aporte inteiro", near(T.evaluate(rvx, { goalId: 9, monthly: 99999 }, LATER).maxMonthly, 7000 - 1825.37, 1e-9) && T.evaluate(rvx, { goalId: 9, monthly: 99999 }, AFTER).maxMonthly === 7000);
ok("vencimento · com retorno: a própria meta aceita nova decisão (a vencida não é mais vigente)", (() => { const e = T.evaluate(rvx, { goalId: 1, monthly: 1000 }, AFTER); return e.ok && !e.adopted && e.maxMonthly === 7000 && e.months === 24 && !e.alt; })());
ok("vencimento · com retorno: o compromisso sai dos vigentes do IPS; o registro continua na lista", ipsAt(rv, LATER).includes("redirect:1") && !ipsAt(rv, AFTER).includes("redirect:1") && rv.commitments.some((x) => x.source === "redirect:1"));
ok("vencimento · com retorno: as sugestões do IPS não falam mais em valor redirecionado", (() => { const l = Y.commitments(Y.context(rv, AFTER), {}); return !l.some((x) => x.source === "redirect:1") && l.find((x) => x.source === "aporte_apos").text.replace(/\u00a0/g, " ") === "Manter o aporte mensal de R$ 7.000 para a aposentadoria"; })());
ok("vencimento · com retorno: excluir a meta depois do vencimento não pede destino (nenhum aviso de decisão órfã)", (() => { const q = clone(rv); q.goals = q.goals.filter((g) => g.id !== 1); return !E.validate(q).warnings.some((w) => w.includes("não existe mais")); })());

// ---- vencimento quando a decisão consumia 100% do aporte
const JAN32 = new Date(2032, 0, 11, 10);
const full = E.normalizeState(Object.assign(E.defaultState(), { redirects: [{ id: 41, goalId: 1, goalLabel: "Faculdade dos filhos", monthly: 7000, months: 61, after: "aposentadoria", decidedOn: "2026-12-11" }] }));
full.goals.push(clone(REFORMA));
E.setClock(() => NOW);
ok("100% · antes de vencer: nada sobra para outra meta e a aposentadoria recebe R$ 0", T.evaluate(full, { goalId: 9, monthly: 1000 }, NOW).reason === "sem_aporte" && G.analyze(full, fl0(full), bs0(full), NOW, null).totals.retirement === 0 && !E.validate(full).warnings.some((w) => w.includes("supera o aporte")));
E.setClock(() => JAN32);
ok("100% · depois de vencer: o aporte inteiro volta (limite do simulador e Objetivos com R$ 7.000)", E.redirectNow(full, full.redirects[0], JAN32).status === "encerrada" && T.evaluate(full, { goalId: 9, monthly: 99999 }, JAN32).maxMonthly === 7000 && G.analyze(full, fl0(full), bs0(full), JAN32, null).totals.retirement === 7000);
ok("100% · depois de vencer: o motor volta ao aporte inteiro", (() => { const q = clone(full); q.redirects = []; return near(E.analyze(full, 0).consume.maxSpend, E.analyze(q, 0).consume.maxSpend, 1e-9); })());

// ---- vencimento quando a decisão prevê manter o valor fora da aposentadoria
const fo = E.normalizeState(Object.assign(E.defaultState(), { redirects: [{ id: 42, goalId: 1, goalLabel: "Faculdade dos filhos", monthly: M, months: 61, after: "fora", decidedOn: "2026-12-11" }] }));
fo.goals.push(clone(REFORMA));
fo.commitments = [{ id: 91, text: "Destinar …", kind: "meta", value: M, freq: "mensal", due: "2032-01-01", owner: "cliente", include: true, source: "redirect:1", review: "" }];
ok("fora · ao vencer, a meta para de receber e o valor segue fora da aposentadoria", (() => { const a = E.redirectNow(fo, fo.redirects[0], JAN32); return a.status === "fora" && near(a.out, M, 1e-9) && !a.toGoal; })());
ok("fora · o motor trata como valor mantido no orçamento da família (mesma renda)", (() => { const q = clone(fo); q.redirects = [{ id: 43, goalId: 0, goalLabel: "Orçamento da família", monthly: M, months: 0, after: "fora", decidedOn: "2032-01-01", endsOn: "" }]; return near(E.analyze(fo, 0).consume.maxSpend, E.analyze(q, 0).consume.maxSpend, 1e-9); })());
ok("fora · Objetivos: R$ 1.825,37 seguem fora (orçamento), a aposentadoria fica com R$ 5.174,63 e a meta sem aporte", (() => { const a = G.analyze(fo, fl0(fo), bs0(fo), JAN32, null); return near(a.totals.redirected, M, 1e-9) && near(a.totals.budget, M, 1e-9) && near(a.totals.retirement, 7000 - M, 1e-9) && a.rows.find((x) => x.id === 1).redirect === 0; })());
ok("fora · o limite do simulador para outra meta continua sem esse valor", near(T.evaluate(fo, { goalId: 9, monthly: 99999 }, JAN32).maxMonthly, 7000 - M, 1e-9));
ok("fora · o compromisso segue vigente no IPS e passa a falar em orçamento da família", ipsAt(fo, JAN32).includes("redirect:1") && (() => { const c = Y.commitments(Y.context(fo, JAN32), {}).find((x) => x.source === "redirect:1"); return c && c.text.includes("fora da aposentadoria, no orçamento da família") && c.text.includes("recebeu os aportes até jan/2032") && c.due === "" && c.kind === "aporte"; })());
E.setClock(null);

console.log(fails === 0 ? "\nTODOS OS TESTES PASSARAM" : "\n" + fails + " FALHA(S)");
process.exit(fails ? 1 : 0);
