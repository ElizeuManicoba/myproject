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
ok("IPS: compromisso sugerido com valor, prazo da meta, revisão e destino; sem duplicar a meta", rc && near(rc.value, M, 0.01) && rc.due === "2032-01-01" && rc.review === "2027-06-30" && rc.text.includes("volta para a aposentadoria") && !cm.some((x) => x.source === "meta:1") && cm.find((x) => x.source === "aporte_apos").text.includes("para metas"));
ok("Versões: a decisão aparece entre as mudanças", V.changes(s, d).some((c) => c.label === "Redirecionamento para meta adicionado(a): Faculdade dos filhos") && V.changes(d, dk).some((c) => c.label.includes("destino ao fim da meta")));
ok("validação avisa quando o redirecionado supera o aporte", (() => { const q = clone(d); q.redirects[0].monthly = 9000; return E.validate(q).warnings.some((w) => w.includes("supera o aporte mensal")); })());
ok("normalização: datas, destino, responsável e valores inválidos são saneados; versão 7", (() => { const q = E.normalizeState({ redirects: [{ goalId: "1", monthly: -5, months: 99999, after: "x", owner: "y", review: "amanhã", decidedOn: "2026-13-45x", words: "w".repeat(3000) }], commitments: [{ text: "a", review: "ontem" }] }); const x = q.redirects[0]; return q.meta.version === 7 && x.goalId === 1 && x.monthly === 0 && x.months === 1200 && x.after === "aposentadoria" && x.owner === "cliente" && x.review === "" && x.decidedOn === "" && x.words.length === 1000 && q.commitments[0].review === ""; })());
ok("estado antigo (v6) migra sem decisões", (() => { const q = E.normalizeState({ meta: { version: 6 }, cashflow: { executed: 5000 } }); return q.redirects.length === 0 && q.meta.version === 7; })());

console.log(fails === 0 ? "\nTODOS OS TESTES PASSARAM" : "\n" + fails + " FALHA(S)");
process.exit(fails ? 1 : 0);
