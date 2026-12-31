// Carteira de clientes, senha e backup; crédito; ITCMD por faixas; doença grave; imposto mínimo.
const R = "../src/", C = require(R + "clients.js"), E = require(R + "engine.js"), Cr = require(R + "credit.js"), S = require(R + "succession.js"), P = require(R + "planning.js"), Pr = require(R + "protection.js"), I = require(R + "irpf.js"), G = require(R + "goals.js"), Y = require(R + "synthesis.js");
const cr = globalThis.crypto || require("crypto").webcrypto;
let fails = 0; const ok = (n, c, x) => { if (!c) { fails++; console.log("FAIL", n, x === undefined ? "" : x); } else console.log("ok  ", n); };
const near = (a, b, t) => Math.abs(a - b) <= (t || 0.005);
function mkLS(quota) { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { let n = String(v).length; m.forEach((x, y) => { if (y !== k) n += x.length; }); if (quota && n > quota) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; } m.set(k, String(v)); }, removeItem: (k) => m.delete(k), dump: () => [...m.entries()].map((e) => e.join("=")).join("\n") }; }
const info = (n) => ({ name: n, net: 1, done: 2, at: "2026-12-31" }), O = { iterations: 2000 };
(async function () {
  // ---------- carteira ----------
  const ls = mkLS(), st = C.createStore(ls, cr, O), b = C.createBook(st);
  const A = E.normalizeState(null); A.client.name = "Ana"; const B = E.blankState(); B.client.name = "Bruno";
  b.save("aa1", A, info("Ana")); b.add("bb2", B, info("Bruno"));
  ok("dois clientes na lista, Ana aberta", b.reg().list.length === 2 && b.currentId() === "aa1" && b.read("bb2").client.name === "Bruno");
  A.client.name = "Ana Maria"; b.save("aa1", A, info("Ana Maria"));
  const o = b.open("bb2"); ok("abrir Bruno preserva a última versão de Ana", o.client.name === "Bruno" && b.currentId() === "bb2" && b.read("aa1").client.name === "Ana Maria");
  ok("o id interno não entra no plano", !("_cid" in b.read("bb2")));
  A.client.name = "Ana (outra aba)"; b.save("aa1", A, info("Ana (outra aba)"));
  ok("uma aba antiga com Ana aberta não grava por cima de Bruno", b.read("bb2").client.name === "Bruno" && b.read("aa1").client.name === "Ana (outra aba)" && b.currentId() === "bb2");
  ok("abrir cliente inexistente não altera nada", b.open("zz9") === null && b.currentId() === "bb2");
  ok("gravar sem mudança não altera a data", b.save("bb2", B, { name: "Bruno", net: 1, done: 2, at: "2099" }) === "igual" && b.reg().list.find((x) => x.id === "bb2").at === "2026-12-31");
  const all = JSON.parse(JSON.stringify(b.exportAll("agora"))), back = C.parseBackup(all);
  ok("o backup de todos leva os dois clientes completos", back.length === 2 && back.some((x) => x.state.client.name === "Bruno") && back.every((x) => x.state.profile));
  ok("backup antigo de um cliente é reconhecido; outro JSON é recusado", C.parseBackup(A).length === 1 && C.parseBackup({ a: 1 }) === null && C.parseBackup([]) === null && C.parseBackup(null) === null);
  b.drop("aa1"); ok("excluir um cliente não toca no outro", b.reg().list.length === 1 && b.read("aa1") === null && b.read("bb2").client.name === "Bruno");
  ok("aba com cliente excluído não o recria", b.save("aa1", A, info("Ana")) === "excluido" && b.reg().list.length === 1);
  { const l2 = mkLS(), s2 = C.createStore(l2, cr, O), b2 = C.createBook(s2); l2.setItem(C.KEY, JSON.stringify(A)); b2.save("cc3", A, info("Ana")); ok("plano salvo antes desta versão entra na lista sem perda", b2.currentId() === "cc3" && b2.reg().list.length === 1 && b2.read("cc3").client.name === A.client.name); }
  { const size = JSON.stringify(A).length, l3 = mkLS(size * 2.3), b3 = C.createBook(C.createStore(l3, cr, O)); b3.save("aa1", A, info("Ana")); b3.add("bb2", B, info("Bruno")); let threw = false; const big = E.normalizeState(null); try { b3.add("dd4", big, info("D")); b3.add("ee5", big, info("E")); } catch (e) { threw = true; } ok("sem espaço: a gravação falha com erro e os clientes existentes ficam intactos", threw && b3.read("aa1").client.name === A.client.name && b3.read("bb2").client.name === "Bruno"); }

  // ---------- senha ----------
  b.add("ff6", A, info("Fabiana Sigilo")); A.client.name = "Fabiana Sigilo"; b.save("ff6", A, info("Fabiana Sigilo"));
  let short = false; try { await st.enable("curta"); } catch (e) { short = true; } ok("senha curta é recusada", short && !st.protectedOn());
  await st.enable("senha bem longa");
  ok("com senha, nada fica legível no armazenamento", !/Bruno|Fabiana|profile|"client"/.test(ls.dump()) && st.get(C.KEY).includes("Bruno"));
  B.client.name = "Bruno 2"; b.save("bb2", B, info("Bruno 2")); B.client.name = "Bruno 3"; b.save("bb2", B, info("Bruno 3")); await st.flush();
  const st2 = C.createStore(ls, cr, O), b4 = C.createBook(st2);
  ok("ao reabrir, os dados ficam bloqueados", st2.locked() && st2.get(C.KEY) === null);
  let blocked = false; try { st2.set(C.KEY, "x"); } catch (e) { blocked = true; } ok("bloqueado não grava nada", blocked);
  ok("senha errada não abre", (await st2.unlock("senha errada!!")).ok === false && st2.locked());
  const u = await st2.unlock("senha bem longa"); ok("senha certa abre com a última gravação", u.ok && u.bad.length === 0 && b4.read("bb2").client.name === "Bruno 3" && b4.reg().list.length === 2);
  const file = JSON.parse(await st2.sealFile(JSON.stringify(b4.exportAll("x"))));
  ok("backup com senha é cifrado e abre com a senha", C.isEncrypted(file) && !/Bruno/.test(JSON.stringify(file)) && C.parseBackup(await C.openFile(cr, file, "senha bem longa")).length === 2);
  let bad = false; try { await C.openFile(cr, file, "outra senha"); } catch (e) { bad = true; } ok("backup com senha errada é recusado", bad);
  await st2.enable("segunda senha boa"); const st3 = C.createStore(ls, cr, O); ok("trocar a senha invalida a anterior", !(await st3.unlock("senha bem longa")).ok && (await st3.unlock("segunda senha boa")).ok);
  ok("tirar a senha exige a senha", !(await st3.disable("nao sei qual")) && st3.protectedOn() && (await st3.disable("segunda senha boa")) && /Bruno 3/.test(ls.dump()) && !ls.getItem(C.VAULT));
  { const l = mkLS(), s = C.createStore(l, cr, O), k = C.createBook(s); k.save("aa1", A, info("A")); const before = l.dump(); let t = false; const q = mkLS(before.length + 200); before.split("\n").forEach((x) => { const i = x.indexOf("="); q.setItem(x.slice(0, i), x.slice(i + 1)); }); const sq = C.createStore(q, cr, O); try { await sq.enable("senha bem longa"); } catch (e) { t = true; } ok("sem espaço para cifrar: volta exatamente ao que era", t && !sq.protectedOn() && C.createBook(sq).read("aa1").client.name === A.client.name); }

  // ---------- plano em branco ----------
  const bl = E.blankState(), bs = P.balanco(bl), fl = P.fluxo(bl, bs), txt = JSON.stringify(bl);
  ok("cliente novo começa sem números de exemplo", bs.net === 0 && fl.surplus === 0 && bl.goals.length === 0 && !/Banco A|Faculdade|Tesouro/.test(txt) && bl.credit.value === 0);
  ok("plano em branco passa por todos os cálculos", (() => { const c = Y.context(bl); Y.areas(c, {}); Y.commitments(c, {}); Y.ipsModel(c, {}); S.analyze(bl, { bs }); Cr.analyze(bl.credit, 11); return true; })());

  // ---------- ITCMD por faixas ----------
  const rn = S.BRACKET_PRESETS.RN.rows, pg = (v) => S.progressive(v, rn);
  ok("RN: 500 mil → 15.000; 1 milhão → 35.000; 3 milhões → 135.000; 4 milhões → 195.000", near(pg(5e5), 15000) && near(pg(1e6), 35000) && near(pg(3e6), 135000) && near(pg(4e6), 195000));
  const ex = E.normalizeState(null), eb = P.balanco(ex); ex.succ.itcmdMode = "faixas"; ex.succ.brackets = rn.map((r, i) => Object.assign({ id: i + 1 }, r));
  const rs = S.analyze(ex, { bs: eb }); ok("exemplo: dois herdeiros com 490 mil cada pagam 29.400 (3% efetivos)", near(rs.itcmd, 29400) && near(rs.itcmdRate, 3) && rs.shares === 2);
  ex.succ.heirs = 1; ok("um herdeiro só paga mais: 34.200", near(S.analyze(ex, { bs: eb }).itcmd, 34200)); ex.succ.heirs = 0; ok("sem herdeiros informados usa um quinhão", S.analyze(ex, { bs: eb }).shares === 1);
  ok("faixas fora de ordem ou sem limite final são aceitas", near(S.progressive(2e6, [{ upTo: 1e6, rate: 4 }, { upTo: 5e5, rate: 3 }]), 15000 + 1.5e6 * 0.04) && S.progressive(1e6, []) === 0);
  ok("a tabela de alíquotas alternativas não muda com o modo faixas", near(S.sensitivity(ex, { bs: eb })[1].total, 156000));
  const rt = E.normalizeState(JSON.parse(JSON.stringify(ex))); ok("faixas sobrevivem ao salvar e abrir; lixo é saneado", rt.succ.brackets.length === 4 && rt.succ.brackets[3].upTo === 0 && E.normalizeState({ succ: { itcmdMode: "<x>", brackets: [{ upTo: -5, rate: 900 }] } }).succ.brackets[0].rate === 30);
  ok("plano antigo mantém a alíquota única e o mesmo resultado", (() => { const q = E.normalizeState(null); delete q.succ.itcmdMode; delete q.succ.brackets; const n = E.normalizeState(q); return n.succ.itcmdMode === "unica" && near(S.analyze(n, { bs: eb }).total, 156000); })());

  // ---------- doença grave ----------
  const px = E.normalizeState(null), pb = P.balanco(px), pr = Pr.analyze(px, { fl: P.fluxo(px, pb), bs: pb, goals: null }).illness;
  ok("doença grave: 24 × (18.000 − 8.000) = 240.000, menos reserva de 100.000", near(pr.need, 240000) && near(pr.gap, 140000));

  // ---------- crédito (conferido por fórmulas fechadas) ----------
  const c = { value: 500000, down: 100000, cet: 12, months: 360, consMonths: 180, adm: 18, reserve: 2, adj: 0, contemp: 60, bid: 0, rent: 0 }, a = Cr.analyze(c, 12), by = {}; a.list.forEach((x) => { by[x.key] = x; });
  const i = Math.pow(1.12, 1 / 12) - 1;
  ok("Price: parcela pela fórmula da anuidade", near(by.price.first, 400000 * i / (1 - Math.pow(1 + i, -360))) && near(by.price.first, by.price.last));
  ok("SAC: primeira, última e juros totais P·i·(n+1)/2", near(by.sac.first, 400000 / 360 + 400000 * i) && near(by.sac.last, 400000 / 360 * (1 + i)) && near(by.sac.interest, 400000 * i * 361 / 2, 0.01));
  ok("taxa do investimento igual ao CET: financiar e pagar à vista empatam em valor presente", near(by.price.pv, 500000, 0.01) && near(by.sac.pv, 500000, 0.01));
  ok("consórcio sem reajuste: 120% da carta em 180 parcelas", near(by.cons.first, 600000 / 180) && near(by.cons.total, 600000, 0.01) && by.cons.months === 180);
  const l = Cr.consortium(Object.assign({}, c, { bid: 100000 })); ok("lance abate as últimas parcelas e não muda o total", near(l.flows.reduce((x, y) => x + y, 0), 600000, 0.01) && l.last === 150 && near(l.bidPaid, 100000));
  const g5 = Cr.consortium(Object.assign({}, c, { adj: 5 })); ok("reajuste anual: carta e parcela sobem juntas a cada 12 meses", near(g5.flows[12] / g5.flows[11], 1.05, 1e-9) && near(g5.letter, 500000 * Math.pow(1.05, 4)));
  ok("lance maior que a dívida é limitado", (() => { const z = Cr.consortium(Object.assign({}, c, { bid: 9e9 })); return z.last === 60 && near(z.flows.reduce((x, y) => x + y, 0), 600000, 0.01); })());
  const q0 = Cr.contemplation(Object.assign({}, c, { rent: 2000 }), 12); ok("quanto mais tarde a contemplação, mais aluguel", q0.every((x, k) => k === 0 || x.rent > q0[k - 1].rent));
  ok("CET zero e valores zerados não quebram", isFinite(Cr.analyze(Object.assign({}, c, { cet: 0 }), 0).list[1].first) && Cr.analyze(Object.assign({}, c, { value: 0, down: 0 }), 10).best === null);

  // ---------- imposto mínimo ----------
  ok("IRPFM: até 600 mil não há; 900 mil → 5%; a partir de 1,2 milhão → 10%", !I.minimum(600000, 0, "2026").applies && near(I.minimum(900000, 0, "2026").due, 45000) && near(I.minimum(1200000, 0, "2026").due, 120000) && near(I.minimum(3e6, 0, "2026").rate, 0.1));
  ok("IRPFM: só cobra o que excede o IR já devido; não existe em 2025", near(I.minimum(1200000, 50000, "2026").extra, 70000) && I.minimum(1200000, 900000, "2026").extra === 0 && !I.minimum(5e6, 0, "2025").applies);
  console.log(fails === 0 ? "\nTODOS OS TESTES PASSARAM" : "\n" + fails + " FALHA(S)"); process.exit(fails ? 1 : 0);
})();
