/* TRADEOFF:BEGIN — financiar uma meta com parte do aporte da aposentadoria. Puro, sem DOM.
   Pergunta: se parte do aporte mensal da aposentadoria for para uma meta, quanto a família junta, quanto continua indo para a
   aposentadoria e como muda a renda mensal sustentável (estratégia Consumir a Reserva), em R$ de hoje.
   O "plano vigente" é o estado como está; a comparação parte do plano sem redirecionamento para a meta escolhida. */
const Tradeoff = (function (E, G) {
  "use strict";

  const num = (x) => (isFinite(x) ? x : 0);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const brl = (v) => (isFinite(v) ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Math.round(v) + 0) : "—");
  const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const monthYear = (d) => MONTHS[d.getMonth()] + "/" + d.getFullYear();
  const accMonths = (s) => Math.max(0, Math.round((s.profile.retireAge - s.profile.currentAge) * 12));

  // Metas que podem receber parte do aporte: valor e ano preenchidos, ainda no futuro.
  function eligible(s, now) {
    now = now || new Date();
    const n1 = accMonths(s);
    return G.analyze(s, null, null, now, null).rows.filter((r) => r.valid && !r.overdue && r.months > 0).map(function (r) {
      const k = Math.min(r.months, n1);                                         // o aporte só existe até a aposentadoria
      const fvf = G.annuityFV(k, r.i) * Math.pow(1 + r.i, r.months - k);       // R$ 1/mês por k meses, levado até a data da meta
      return {
        id: r.id, label: r.label, kind: r.kind, priority: r.priority, amount: r.amount, year: r.year, months: r.months, redirectMonths: k,
        rate: r.rate, i: r.i, saved: r.saved, fvSaved: r.fvSaved, need: r.need, fvf: fvf, pmt: r.need > 0 && fvf > 0 ? r.need / fvf : 0,
        afterRetire: r.months > n1, endLabel: monthYear(new Date(r.year, 0, 1))
      };
    });
  }

  function scenario(s) {
    const an = E.analyze(s, 0);
    return { reserve: an.reserveNow, income: an.consume.maxSpend, coverage: an.consume.coverage, X: an.consume.X, preserveIncome: an.preserve.maxSpend, desired: an.D };
  }
  const withRedirect = (base, goal, monthly, after) => {
    const s = clone(base);
    if (monthly > 0) s.redirects.push({ id: 0, goalId: goal.id, goalLabel: goal.label, monthly: monthly, months: goal.redirectMonths, after: after, owner: "cliente", review: "", decidedOn: "", words: "" });
    return s;
  };

  /* opts = { goalId, monthly, after: "aposentadoria" | "fora" } */
  function evaluate(s, opts, now) {
    now = now || new Date();
    const v = E.validate(s);
    if (v.errors.length) return { ok: false, reason: v.errors[0] };
    const goals = eligible(s, now), goal = goals.find((g) => g.id === opts.goalId) || goals[0];
    if (!goal) return { ok: false, reason: "sem_meta" };
    const executed = Math.max(0, num(s.cashflow.executed));
    const base = clone(s); base.redirects = (base.redirects || []).filter((r) => r.goalId !== goal.id);
    const other = base.redirects.reduce((t, r) => t + (r.monthly > 0 ? r.monthly : 0), 0);
    const maxMonthly = Math.max(0, executed - other);
    if (maxMonthly <= 0) return { ok: false, reason: "sem_aporte", goal: goal, executed: executed };
    const monthly = Math.min(maxMonthly, Math.max(0, num(opts.monthly)));
    const after = opts.after === "fora" ? "fora" : "aposentadoria";
    const n1 = accMonths(s), k = goal.redirectMonths;

    const none = scenario(base), during = scenario(withRedirect(base, goal, monthly, "aposentadoria")), keep = scenario(withRedirect(base, goal, monthly, "fora"));
    const chosen = after === "fora" ? keep : during, vigente = scenario(s);
    const plusOne = clone(base); plusOne.cashflow.executed += 1;
    const perReal = scenario(plusOne).reserve - none.reserve;                  // reserva aos 65 por R$ 1/mês a mais até a aposentadoria
    const funded = goal.fvSaved + monthly * goal.fvf;
    const adopted = (s.redirects || []).find((r) => r.goalId === goal.id) || null;
    return {
      ok: true, goal: goal, goals: goals, monthly: monthly, maxMonthly: maxMonthly, after: after, executed: executed, otherRedirects: other,
      months: k, monthsAfter: Math.max(0, n1 - k), n1: n1,
      funded: funded, fundedPct: goal.amount > 0 ? funded / goal.amount : 0, shortfall: Math.max(0, goal.amount - funded), excess: Math.max(0, funded - goal.amount),
      retirement: { during: maxMonthly - monthly, after: after === "fora" ? maxMonthly - monthly : maxMonthly },
      scenarios: { none: none, during: during, keep: keep }, chosen: chosen, vigente: vigente,
      delta: chosen.income - vigente.income, deltaFromNone: chosen.income - none.income,
      compensate: perReal > 0 ? Math.max(0, (none.reserve - chosen.reserve) / perReal) : null,
      adopted: adopted, memory: memory(s, base, goal, monthly)
    };
  }

  /* Memória de cálculo independente do motor: soma explícita dos aportes e renda pela fórmula da anuidade.
     Só vale quando o plano é "simples" (sem fases, renda complementar, IR no resgate, fluxos extras e com aporte reajustado). */
  function memory(s, base, goal, monthly) {
    const rt = E.ratesOf(s), p = s.profile;
    const rA = E.annualToMonthly(rt.rrAcc), rP = E.annualToMonthly(rt.rrPost);
    const n1 = accMonths(s), nR = Math.max(0, Math.round((p.horizonAge - p.retireAge) * 12)), L = Math.max(0, num(s.cashflow.minLegacy));
    const reasons = [];
    if (s.phases && s.phases.on) reasons.push("gastos por fase");
    if (s.retIncome.length) reasons.push("renda complementar");
    if (s.retTax && s.retTax.on) reasons.push("IR no resgate");
    if (s.extraMonthly.length || s.extraAnnual.length) reasons.push("aportes, retiradas ou eventos extras");
    if (!s.cashflow.escalate) reasons.push("aportes fixos em R$ nominais");
    const grow = Math.pow(1 + rA, n1);
    const annuity = rP === 0 ? nR : (1 - Math.pow(1 + rP, -nR)) / rP;           // valor presente de R$ 1/mês por nR meses
    const legacyPV = L * Math.pow(1 + rP, -nR);
    const executed = Math.max(0, num(s.cashflow.executed));
    const calc = function (extra) {
      const reds = base.redirects.concat(extra ? [extra] : []);
      let contribFV = 0, first = null;
      for (let t = 0; t < n1; t++) {
        let c = executed;
        reds.forEach((r) => { if (r.monthly > 0 && (r.after === "fora" || t < r.months)) c -= r.monthly; });
        if (first === null) first = c;
        contribFV += c * Math.pow(1 + rA, n1 - t - 1);                          // aporte no fim do mês t+1
      }
      const growth = s.assets.liquid * grow, reserve = growth + contribFV;
      return { growth: growth, contribFV: contribFV, reserve: reserve, income: annuity > 0 ? Math.max(0, (reserve - legacyPV) / annuity) : 0 };
    };
    const mk = (after) => ({ goalId: goal.id, monthly: monthly, months: goal.redirectMonths, after: after });
    return {
      simple: reasons.length === 0, reasons: reasons,
      rrAcc: rt.rrAcc, rrPost: rt.rrPost, rA: rA, rP: rP, n1: n1, nR: nR, grow: grow, annuity: annuity, legacy: L, legacyPV: legacyPV,
      liquid: s.assets.liquid, executed: executed, nominal: s.rates.nominal, inflation: s.rates.inflation, differentiate: s.rates.differentiate,
      goalRate: goal.rate, goalI: goal.i, goalMonths: goal.months, goalAF: G.annuityFV(goal.redirectMonths, goal.i), fvf: goal.fvf, fvSaved: goal.fvSaved, saved: goal.saved,
      none: calc(null), during: calc(mk("aposentadoria")), keep: calc(mk("fora"))
    };
  }

  // Frase que o cliente pode repetir com as próprias palavras.
  function sentence(ev) {
    if (!ev || !ev.ok) return "";
    const g = ev.goal, m = brl(ev.monthly);
    let t = "Vamos destinar " + m + " por mês do aporte da aposentadoria à meta “" + g.label + "” durante " + ev.months + " meses, até " + g.endLabel + ", para juntar " + brl(ev.funded) + " em valores de hoje";
    t += ev.shortfall > 0.5 ? " (faltariam " + brl(ev.shortfall) + " para os " + brl(g.amount) + " da meta)." : ev.excess > 0.5 ? " (" + brl(ev.excess) + " acima da meta)." : ".";
    if (ev.monthsAfter <= 0) t += " A meta vence depois da aposentadoria, então o valor sai do aporte até a aposentadoria.";
    else t += ev.after === "aposentadoria"
      ? " Depois, o aporte volta inteiro para a aposentadoria: " + brl(ev.retirement.after) + " por mês nos " + ev.monthsAfter + " meses seguintes, até a aposentadoria."
      : " Depois, a aposentadoria continua recebendo " + brl(ev.retirement.after) + " por mês e os " + m + " ficam fora do plano de aposentadoria (orçamento da família ou outra meta).";
    t += " A renda mensal projetada na aposentadoria passa de " + brl(ev.vigente.income) + " para " + brl(ev.chosen.income) + " (em valores de hoje)" + (Math.abs(ev.delta) >= 0.5 ? ", " + brl(Math.abs(ev.delta)) + (ev.delta < 0 ? " a menos" : " a mais") + " por mês." : ".");
    return t;
  }

  // Texto do compromisso/ação a partir de uma decisão gravada (s.redirects).
  function commitmentText(r, executed) {
    const rest = brl(Math.max(0, executed - r.monthly));
    return "Destinar " + brl(r.monthly) + "/mês do aporte da aposentadoria à meta “" + (r.goalLabel || "meta") + "” por " + r.months + " meses" +
      (r.after === "fora" ? "; depois, a aposentadoria segue recebendo " + rest + "/mês até a aposentadoria e esse valor fica fora do plano de aposentadoria"
        : "; depois, o valor volta para a aposentadoria (" + brl(executed) + "/mês no total)");
  }

  return { eligible, evaluate, sentence, commitmentText, monthYear, accMonths };
})(
  typeof Engine !== "undefined" ? Engine : require("./engine.js"),
  typeof Goals !== "undefined" ? Goals : require("./goals.js")
);
if (typeof module !== "undefined") module.exports = Tradeoff;
/* TRADEOFF:END */
