/* CREDIT:BEGIN — comprar um bem à vista, financiado (Price ou SAC) ou por consórcio. Valores nominais, mês a mês. Puro, sem DOM.
   Comparação: valor presente, à taxa do dinheiro investido, de tudo o que sai do bolso até o fim de cada contrato. */
const Credit = (function () {
  "use strict";
  const pos = (x) => (isFinite(x) ? Math.max(0, x) : 0);
  const monthly = (pct) => Math.pow(1 + pct / 100, 1 / 12) - 1;

  function price(P, i, n) { const pmt = i === 0 ? P / n : P * i / (1 - Math.pow(1 + i, -n)); return Array.from({ length: n }, () => pmt); }
  function sac(P, i, n) { const a = P / n, out = []; for (let k = 0; k < n; k++) out.push(a + (P - a * k) * i); return out; }

  /* Consórcio: a dívida é um percentual da carta (100% + administração + fundo de reserva), pago em n cotas iguais desse percentual;
     carta e parcelas sobem juntas a cada 12 meses. O lance é pago na contemplação e abate as últimas parcelas. */
  function consortium(c) {
    const n = Math.max(1, Math.round(c.consMonths)), m = Math.min(n, Math.max(1, Math.round(c.contemp))), g = c.adj / 100;
    const total = 1 + pos(c.adm) / 100 + pos(c.reserve) / 100, letterAt = (k) => pos(c.value) * Math.pow(1 + g, Math.floor((k - 1) / 12));
    const quota = total / n, flows = [], rents = []; let left = total, bidPaid = 0;
    for (let k = 1; k <= n; k++) {
      const q = Math.min(quota, left); left -= q; let f = q * letterAt(k);
      if (k === m && pos(c.bid) > 0) { bidPaid = Math.min(pos(c.bid), left * letterAt(k)); left -= bidPaid / letterAt(k); f += bidPaid; }
      flows.push(f); rents.push(k <= m ? pos(c.rent) * Math.pow(1 + g, Math.floor((k - 1) / 12)) : 0);
    }
    while (flows.length && flows[flows.length - 1] < 1e-9) { flows.pop(); }
    return { flows: flows, rents: rents.slice(0, m), letter: letterAt(m), month: m, bidPaid: bidPaid, first: quota * letterAt(1), last: flows.length };
  }

  const pv = (flows, j) => flows.reduce((t, f, k) => t + f / Math.pow(1 + j, k + 1), 0);
  const sum = (a) => a.reduce((t, x) => t + x, 0);

  function analyze(c, oppPct) {
    const value = pos(c.value), down = Math.min(value, pos(c.down)), P = value - down, n = Math.max(1, Math.round(c.months)), i = monthly(pos(c.cet)), j = monthly(pos(oppPct));
    const fin = (key, label, flows) => ({ key: key, label: label, upfront: down, first: flows[0], last: flows[flows.length - 1], max: Math.max.apply(null, flows), months: flows.length, total: down + sum(flows), pv: down + pv(flows, j), flows: flows, interest: sum(flows) - P, ready: 0 });
    const cs = consortium(c), rent = sum(cs.rents), regular = cs.flows.map((f, k) => (k + 1 === cs.month ? f - cs.bidPaid : f));
    const list = [
      { key: "vista", label: "À vista", upfront: value, first: 0, last: 0, max: 0, months: 0, total: value, pv: value, flows: [], interest: 0, ready: 0 },
      fin("price", "Financiamento Price", price(P, i, n)), fin("sac", "Financiamento SAC", sac(P, i, n)),
      { key: "cons", label: "Consórcio", upfront: 0, first: cs.first, last: regular[regular.length - 1], max: Math.max.apply(null, regular), months: cs.last, total: sum(cs.flows) + rent, pv: pv(cs.flows, j) + pv(cs.rents, j), flows: regular, interest: null, ready: cs.month, bidPaid: cs.bidPaid, rent: rent, letter: cs.letter }
    ];
    return { list: list, P: P, i: i, j: j, best: value > 0 ? list.reduce((a, b) => (b.pv < a.pv - 0.005 ? b : a)).key : null };
  }
  // A contemplação é por sorteio ou lance: o mesmo consórcio em meses diferentes
  function contemplation(c, oppPct) {
    const n = Math.max(1, Math.round(c.consMonths));
    return [1, Math.round(n * 0.25), Math.round(n * 0.5), Math.round(n * 0.75), n].filter((m, k, a) => m >= 1 && a.indexOf(m) === k).map((m) => { const x = analyze(Object.assign({}, c, { contemp: m }), oppPct).list[3]; return { month: m, pv: x.pv, total: x.total, rent: x.rent }; });
  }
  return { analyze, contemplation, consortium, price, sac, monthly };
})();
if (typeof module !== "undefined") module.exports = Credit;
/* CREDIT:END */
