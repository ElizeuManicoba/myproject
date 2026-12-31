// Meta com o aporte: exploração sem mudar o plano, três caminhos, memória de cálculo, adoção (plano de ação, memorando, IPS, versões, backup) e desfazer.
const { go } = require('./nav.js');
const { chromium } = require('playwright');
const path = require('path');
let fails = 0; const ok = (n, c, x) => { if (!c) { fails++; console.log('FAIL', n, x === undefined ? '' : x); } else console.log('ok  ', n, x === undefined ? '' : x); };
const FIXED = new Date(2026, 11, 11, 10, 0, 0).getTime();  // 11/12/2026: a faculdade (jan/2032) está a 61 meses
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let dialogs = 0; page.on('dialog', d => { dialogs++; d.dismiss(); });
  await page.addInitScript((t) => { const m = /[?&]now=(\d+)/.exec(location.search); const v = m ? Number(m[1]) : t; const R = Date; class D extends R { constructor(...a) { if (a.length) super(...a); else super(v); } static now() { return v; } } window.Date = D; }, FIXED);
  // A data simulada vem da URL (?now=…), não do localStorage: ler o localStorage dentro de um init script faz o Chromium,
  // em parte das execuções, abrir a página recarregada com o armazenamento de file:// vazio (reproduzido numa página em branco).
  const URL0 = 'file://' + path.join(__dirname, '..', '..', 'dist', 'asset-planning.local.html');
  await page.goto(URL0); await page.waitForTimeout(900);
  const txt = (sel) => page.$eval(sel, (e) => e.innerText.replace(/\u00a0/g, ' '));
  const st = () => page.evaluate(() => JSON.parse((localStorage.getItem('asset-planning-v2') || 'null').replace(/\u00a0/g, ' ')));
  const num = (s) => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
  const armedClick = async (s) => { await page.click(s); await page.click(s); await page.waitForTimeout(500); };

  await go(page, 'trade', 700);
  ok('a tela fica na etapa Análises, depois da Aposentadoria', await page.evaluate(() => document.querySelector('.pane.active').id === 'pane-trade' && [...document.querySelectorAll('.sub-group.on .tab')].map((x) => x.dataset.tab).join(',') === 'cx,prot,apos,trade,cred,succ'));
  ok('o palco é escuro e dourado também no tema claro do sistema', await page.evaluate(() => getComputedStyle(document.getElementById('tradeStage')).getPropertyValue('--brand').trim() === '#d3a44c'));
  ok('três metas elegíveis; a faculdade vem marcada, com 61 meses', (await page.$$eval('#tradeGoals input', (e) => e.length)) === 3 && await page.$eval('#tradeGoals input:checked', (e) => e.value === '1') && (await txt('#tradeGoals')).includes('61 meses'));
  ok('o valor inicial é o que fecha a meta: R$ 1.825,37', (await page.inputValue('#tradeAmount')) === '1.825,37' && (await txt('#tradeAmountOut')) === 'R$ 1.825');
  ok('a família conquista R$ 120.000 (100% da meta)', (await txt('#tcGoal')) === 'R$ 120.000' && (await txt('#tcGoalSub')).includes('100%'));
  ok('continua investindo R$ 5.175/mês e depois R$ 7.000', (await txt('#tcRet')) === 'R$ 5.175' && (await txt('#tcRetSub')).includes('R$ 7.000'));
  ok('renda projetada em destaque: R$ 27.578/mês, −R$ 1.382 em relação ao plano vigente (R$ 28.959)', (await txt('#tcInc')) === 'R$ 27.578' && (await txt('#tcDelta')).includes('R$ 1.382') && (await txt('#tcDelta')).includes('R$ 28.959'));
  ok('a cobertura vem com o significado: 92% e quanto falta por mês', /92% da renda desejada/.test(await txt('#tcCovP')) && (await txt('#tcCovP')).includes('Faltariam R$ 2.422 por mês'));
  const cmp = await page.$$eval('#tradeCompare .ts-sc .inc', (e) => e.map((x) => x.innerText.replace(/\u00a0/g, ' ').replace('/mês', '')));
  ok('três caminhos: R$ 28.959 / R$ 27.578 / R$ 25.087', cmp.join('|') === 'R$ 28.959|R$ 27.578|R$ 25.087', cmp.join('|'));
  ok('o plano vigente é marcado (sem redirecionar)', (await page.$$eval('#tradeCompare .tag', (e) => e.map((x) => x.closest('.ts-sc').querySelector('h4').innerText).join())) === 'Sem redirecionar');
  ok('frase pronta descreve valor, prazo, destino e renda', (await txt('#tradeWords')).includes('R$ 1.825 por mês') && (await txt('#tradeWords')).includes('61 meses') && (await txt('#tradeWords')).includes('volta inteiro') && (await txt('#tradeWords')).includes('R$ 27.578'));
  ok('fluxo do dinheiro: 5.175 + 1.825 até jan/2032; depois 7.000', (await txt('#fsR1')) === 'R$ 5.175' && (await txt('#fsG1')) === 'R$ 1.825' && (await txt('#fsR2')) === 'R$ 7.000' && await page.$eval('#fsO2', (e) => e.classList.contains('zero')) && (await txt('#flowNote')).includes('voltam para a aposentadoria'));

  // memória de cálculo
  await page.click('#tradeMemoryBox summary'); await page.waitForTimeout(200);
  const mem = await txt('#tradeMemory');
  ok('premissas a um toque: 11%, 5,5%, real 5,21%, fim do mês, poder de compra, consumir, legado R$ 0, meta a 3%', ['11,00%', '5,50%', '5,21%', 'fim de cada mês', 'constantes em poder de compra', 'Consumir a reserva', 'R$ 0', '3,00%'].every((k) => mem.includes(k)));
  ok('memória: meta = 1.825,37 × 65,7402 = 120.000,00; fator de renda 195,8422', mem.includes('65,7402') && mem.includes('R$ 120.000,00') && mem.includes('195,8422'));
  ok('memória: fórmula e motor iguais ao centavo nos três caminhos', mem.includes('R$ 28.959,15') && mem.includes('R$ 27.577,58') && mem.includes('R$ 25.086,80') && mem.includes('Conferido'));

  // explorar não muda o plano
  await page.click('input[name="tradeAfter"][value="fora"] + span'); await page.waitForTimeout(800);
  ok('continuar fora: renda R$ 25.087 (−R$ 3.872) e o valor aparece fora do plano no fluxo', (await txt('#tcInc')) === 'R$ 25.087' && (await txt('#tcDelta')).includes('R$ 3.872') && !(await page.$eval('#fsO2', (e) => e.classList.contains('zero'))) && (await txt('#flowNote')).includes('continuam fora'));
  await page.fill('#tradeAmount', '3.000,00'); await page.waitForTimeout(800);
  ok('valor acima do necessário: a meta passa do alvo e a renda cai mais', num(await txt('#tcGoal')) > 120000 && (await txt('#tcGoalSub')).includes('acima da meta') && num(await txt('#tcInc')) < 25087);
  await page.$eval('#tradeRange', (e) => { e.value = '500'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(800);
  ok('valor abaixo: mostra quanto falta para a meta', (await txt('#tcGoalSub')).includes('faltariam') && (await page.inputValue('#tradeAmount')) === '500,00');
  const s0 = await st();
  ok('explorar não muda o plano salvo (sem decisão, aporte intacto)', (!s0 || !s0.redirects || s0.redirects.length === 0) && (!s0 || s0.cashflow.executed === 7000));
  await page.click('#tradeExact'); await page.click('input[name="tradeAfter"][value="aposentadoria"] + span'); await page.waitForTimeout(800);
  ok('botão “fecha a meta” volta ao valor exato', (await page.inputValue('#tradeAmount')) === '1.825,37' && (await txt('#tcInc')) === 'R$ 27.578');
  await page.click('#tradeCompare button[data-after="fora"]'); await page.waitForTimeout(500);
  ok('tocar no caminho “até a aposentadoria” escolhe esse destino', await page.$eval('input[name="tradeAfter"][value="fora"]', (e) => e.checked));
  await page.click('#tradeCompare button[data-after="aposentadoria"]'); await page.waitForTimeout(500);

  // adotar
  await page.selectOption('#tradeOwner', 'cliente'); await page.fill('#tradeReview', '2027-06-30');
  await page.fill('#tradeClientWords', 'Vamos pagar a faculdade com parte do que guardamos para a aposentadoria e depois voltar a guardar tudo.');
  await page.click('#tradeAdopt'); await page.waitForTimeout(300);
  ok('adotar pede segundo clique (sem confirm do navegador)', (await st() || { redirects: [] }).redirects.length === 0 && (await txt('#tradeAdopt')).includes('Clique de novo'));
  await page.click('#tradeAdopt'); await page.waitForTimeout(800);
  const s1 = await st(), r1 = s1.redirects[0];
  ok('decisão gravada: valor, prazo, destino, responsável, revisão, data e palavras do cliente', s1.redirects.length === 1 && Math.abs(r1.monthly - 1825.37) < 0.01 && r1.months === 61 && r1.after === 'aposentadoria' && r1.owner === 'cliente' && r1.review === '2027-06-30' && r1.decidedOn === '2026-12-11' && r1.words.startsWith('Vamos pagar'), JSON.stringify(r1));
  const v1 = s1.versions.find((v) => v.name === 'Antes da decisão: Faculdade dos filhos');
  ok('versão do plano vigente guardada antes da decisão (sem redirecionamento)', !!v1 && v1.state.redirects.length === 0);
  const a1 = s1.actions.find((a) => a.source === 'redirect:1');
  ok('ação no Plano de ação com valor, prazo (jan/2032), responsável e destino ao fim', !!a1 && a1.title.includes('R$ 1.825') && a1.due === '2032-01-01' && a1.owner === 'cliente' && a1.priority === 'alta' && a1.next.includes('devolver o valor ao aporte da aposentadoria') && a1.next.includes('30/06/2027'));
  const m1 = s1.memos.find((m) => m.actionId === a1.id);
  ok('memorando com as três alternativas, escolha nas palavras do cliente e revisão', !!m1 && m1.alternatives.split('\n').length === 3 && m1.alternatives.includes('R$ 25.087') && m1.chosen.startsWith('B.') && m1.chosen.includes('Nas palavras do cliente') && m1.review === '30/06/2027');
  const c1 = s1.commitments.find((c) => c.source === 'redirect:1');
  ok('compromisso do IPS: valor mensal, prazo, responsável, destino e data de revisão', !!c1 && c1.include && Math.abs(c1.value - 1825.37) < 0.01 && c1.due === '2032-01-01' && c1.review === '2027-06-30' && c1.text.includes('volta para a aposentadoria'));
  ok('a tela mostra a decisão vigente e marca o caminho escolhido', (await txt('#tradeDecision')).includes('Decisão vigente desde 11/12/2026') && (await page.$$eval('#tradeCompare .tag', (e) => e.map((x) => x.closest('.ts-sc').querySelector('h4').innerText).join())) === 'Só durante a meta' && (await txt('#tcDelta')).includes('Igual ao plano vigente'));
  ok('com decisão vigente não há “adotar”: só revisão (prazo, responsável, revisão) e desfazer', !(await page.$('#tradeAdopt')) && !!(await page.$('#tradeSaveReview')) && await page.isVisible('#tradeLeftRow') && !(await page.isVisible('#tradeWordsRow')));

  // o plano inteiro passa a considerar a decisão
  await go(page, 'apos', 600);
  ok('Aposentadoria avisa a decisão e já usa a nova renda (R$ 27.578)', (await txt('#validationBanner')).includes('Faculdade dos filhos') && (await txt('#strategyCards')).includes('R$ 27.578/mês'));
  ok('Aposentadoria: manter / aumentar / parar de aportar, sem “sem novos aportes”', (await txt('#aporteChoices')).includes('Manter o aporte atual') && (await txt('#aporteChoices')).includes('Aumentar o aporte') && (await txt('#aporteChoices')).includes('Parar de aportar') && !(await txt('#pane-apos')).includes('sem novos aportes') && !(await txt('#pane-apos')).includes('Sem novos aportes'));
  await go(page, 'obj', 600);
  ok('Objetivos: a faculdade aparece financiada pelo aporte e o aporte que fica na aposentadoria é R$ 5.175', (await txt('#goalResult')).includes('do aporte da aposentadoria:\nR$ 1.825/mês × 61 aportes') && (await txt('#goalFunding')).includes('R$ 5.175') && (await txt('#goalFunding')).includes('Decisões vigentes'));
  ok('Objetivos com decisão: a tabela cabe no notebook (sem rolagem lateral; a coluna “Alcança” fica à vista)', await page.$eval('#goalResult .table-scroll', (e) => e.scrollWidth <= e.clientWidth + 1), await page.$eval('#goalResult .table-scroll', (e) => e.scrollWidth + ' > ' + e.clientWidth));
  ok('Objetivos com decisão: o card “Livre” mostra a conta que fecha (superávit − aporte que fica na aposentadoria)', (await txt('#objKpis')).includes('superávit R$ 7.000 − aporte que fica na aposentadoria R$ 5.175'), await txt('#objKpis'));
  ok('Objetivos com decisão: a sugestão de usar o aporte não volta a propor a meta que já tem decisão', !/Destinar R\$ [\d.]+\/mês a “Faculdade dos filhos”/.test(await txt('#goalFunding')));
  await go(page, 'plan', 600);
  ok('Plano de ação mostra a ação e o memorando', (await page.$$eval('#actionRows [data-field="title"]', (e) => e.map((x) => x.value).join('|'))).includes('Faculdade dos filhos') && (await page.$$eval('#memoRows [data-field="title"]', (e) => e.map((x) => x.value).join('|'))).includes('Financiar “Faculdade dos filhos”'));
  await go(page, 'ips', 600);
  const doc = await txt('#ipsDoc');
  ok('IPS: compromisso com valor, prazo, coluna de revisão e as palavras do cliente', doc.includes('Faculdade dos filhos') && doc.includes('R$ 1.825 por mês') && doc.includes('01/01/2032') && doc.includes('REVISÃO') && doc.includes('30/06/2027') && doc.includes('Nas palavras do cliente') && doc.includes('voltar a guardar tudo'));
  await go(page, 'ver', 600);
  await page.selectOption('#verPickA', String(v1.id)); await page.waitForTimeout(400);
  ok('Versões: a comparação com o plano anterior mostra o redirecionamento e a renda menor', (await txt('#verCompare')).includes('Redirecionamento para meta adicionado(a): Faculdade dos filhos') && (await txt('#verCompare')).includes('pior'));

  // backup e restauração
  await go(page, 'apos', 300); await page.evaluate(() => { document.getElementById('btnExportFile').closest('details').open = true; }); await page.waitForTimeout(300);
  const bj = JSON.parse(await page.inputValue('#backupExport'));
  ok('o backup leva a decisão (estado v7)', bj.meta.version === 7 && bj.redirects.length === 1 && bj.redirects[0].goalLabel === 'Faculdade dos filhos');
  await armedClick('#btnReset'); await page.waitForTimeout(400);
  ok('usar o exemplo limpa a decisão', (await st()).redirects.length === 0);
  await go(page, 'apos', 300); await page.evaluate(() => { document.getElementById('backupImport').closest('details').open = true; });
  await page.fill('#backupImport', JSON.stringify(bj)); await page.click('#btnImport'); await page.waitForTimeout(600);
  ok('restaurar o backup traz a decisão de volta', (await st()).redirects.length === 1 && (await st()).commitments.some((c) => c.source === 'redirect:1'));

  // ---------- caso 2: revisão anual (prazo restante até o vencimento acordado) ----------
  await go(page, 'trade', 600);
  ok('a meta com decisão leva a marca de decisão vigente', (await txt('#tradeGoals')).includes('decisão vigente'));
  ok('caso 2 · no dia da decisão: 61 de 61 aportes restantes, vencimento jan/2032', (await txt('#tradeDecision')).includes('Prazo restante: 61 de 61 aportes') && (await txt('#tradeDecision')).includes('até jan/2032') && (await page.inputValue('#tradeLeft')) === '61');
  await page.goto(URL0 + '?now=' + new Date(2027, 11, 11, 10).getTime()); await page.waitForTimeout(900); await go(page, 'trade', 700);
  ok('caso 2 · um ano depois (11/12/2027): 49 de 61 aportes restantes, mesmo vencimento', (await txt('#tradeDecision')).includes('Prazo restante: 49 de 61 aportes') && (await txt('#tradeDecision')).includes('até jan/2032') && (await page.inputValue('#tradeLeft')) === '49', (await txt('#tradeDecision')).slice(0, 160) + ' / ' + (await page.inputValue('#tradeLeft')));
  // conferido à parte: 1.825,37 × ((1,03^(1/12))^12 − 1) / (1,03^(1/12) − 1) = 1.825,37 × 12,164119 = R$ 22.204,02
  ok('caso 2 · a revisão lembra o que já deveria estar reservado (12 aportes ≈ R$ 22.204)', (await txt('#tradeDecision')).includes('12 aportes já deveriam ter ido para a meta: cerca de R$ 22.204'), (await txt('#tradeDecision')).slice(0, 400));
  ok('caso 2 · o simulador mostra os mesmos 49 meses', (await txt('#tradeGoals')).includes('49 meses') && (await txt('#flowDur1')) === '49 meses');
  await go(page, 'obj', 500);
  ok('caso 2 · Objetivos mostra 49 de 61 aportes restantes', (await txt('#goalFunding')).includes('49 de 61 aportes restantes') && (await txt('#goalResult')).includes('R$ 1.825/mês × 49 aportes'));
  await go(page, 'trade', 600);
  await page.selectOption('#tradeOwner', 'planejador'); await page.fill('#tradeReview', '2028-12-11'); await page.click('#tradeSaveReview'); await page.waitForTimeout(700);
  let s2 = await st(), r2 = s2.redirects[0];
  ok('caso 2 · revisão grava só responsável e data; valor, destino, total e vencimento ficam', r2.owner === 'planejador' && r2.review === '2028-12-11' && r2.reviewedOn === '2027-12-11' && r2.endsOn === '2032-01-01' && r2.months === 61 && Math.abs(r2.monthly - 1825.37) < 0.01 && r2.after === 'aposentadoria', JSON.stringify(r2));
  const vrev = s2.versions.find((v) => v.name === 'Antes da revisão de 11/12/2027: Faculdade dos filhos');
  ok('caso 2 · o registro original fica em Versões', !!vrev && vrev.state.redirects[0].owner === 'cliente' && vrev.state.redirects[0].review === '2027-06-30');
  const a2 = s2.actions.find((a) => a.source === 'redirect:1'), c2 = s2.commitments.find((c) => c.source === 'redirect:1'), m2 = s2.memos.find((m) => m.actionId === a2.id);
  ok('caso 2 · ação, memorando e compromisso acompanham a revisão', a2.owner === 'planejador' && a2.evidence.includes('Revisão de 11/12/2027') && c2.owner === 'planejador' && c2.review === '2028-12-11' && m2.review === '11/12/2028');
  await page.fill('#tradeLeft', '55'); await page.click('#tradeSaveReview'); await page.waitForTimeout(700);
  s2 = await st(); r2 = s2.redirects[0];
  ok('caso 2 · revisar o prazo: 55 aportes restantes → vencimento jul/2032 e 67 no total', r2.endsOn === '2032-07-01' && r2.months === 67 && s2.commitments.find((c) => c.source === 'redirect:1').due === '2032-07-01' && s2.actions.find((a) => a.source === 'redirect:1').due === '2032-07-01' && (await txt('#tradeDecision')).includes('Prazo restante: 55 de 67 aportes'));
  await page.fill('#tradeLeft', '999'); await page.click('#tradeSaveReview'); await page.waitForTimeout(400);
  ok('caso 2 · prazo além da aposentadoria é recusado', (await txt('#tradeToast')).includes('Informe de 1 a 240') && (await st()).redirects[0].endsOn === '2032-07-01');
  ok('caso 2 · a revisão não mexe no valor nem no destino, mesmo com outros valores explorados', await (async () => { await page.click('input[name="tradeAfter"][value="fora"] + span'); await page.waitForTimeout(400); await page.fill('#tradeLeft', '55'); await page.selectOption('#tradeOwner', 'cliente'); await page.click('#tradeSaveReview'); await page.waitForTimeout(600); const r = (await st()).redirects[0]; return r.after === 'aposentadoria' && Math.abs(r.monthly - 1825.37) < 0.01 && r.owner === 'cliente' && (await txt('#tradeDecision')).includes('desfaça esta decisão'); })());
  await armedClick('#tradeUndo');
  const s3 = await st();
  ok('desfazer remove a decisão e os registros ligados; o plano com a decisão fica em Versões', s3.redirects.length === 0 && !s3.actions.some((a) => a.source === 'redirect:1') && !s3.commitments.some((c) => c.source === 'redirect:1') && !s3.memos.some((m) => m.title.includes('Financiar “Faculdade')) && s3.versions.some((v) => v.name === 'Antes de desfazer: Faculdade dos filhos') && s3.versions.some((v) => v.name === 'Antes da decisão: Faculdade dos filhos'));
  await page.goto(URL0); await page.waitForTimeout(900);

  // ---------- caso 4: excluir meta com decisão vigente ----------
  const adopt = async (goalId) => { await go(page, 'trade', 600); await page.click('#tradeGoals input[value="' + goalId + '"] + span'); await page.waitForTimeout(400); await page.click('#tradeExact'); await page.waitForTimeout(300); await page.click('input[name="tradeAfter"][value="aposentadoria"] + span'); await page.waitForTimeout(300); await armedClick('#tradeAdopt'); };
  await adopt(1);
  await go(page, 'obj', 500);
  await page.click('#goalRows tbody tr:first-child .rm'); await page.waitForTimeout(500);
  ok('caso 4 · excluir a meta com decisão pede o destino antes (a meta ainda não sai)', (await st()).goals.some((g) => g.id === 1) && (await txt('#goalDecisionBox')).includes('Antes de excluir “Faculdade dos filhos”'));
  const box = await txt('#goalDecisionBox');
  ok('caso 4 · três destinos, cada um com a renda projetada', box.includes('Volta para a aposentadoria') && box.includes('R$ 28.959/mês') && box.includes('Passa para outra meta') && box.includes('Fica no orçamento da família') && box.includes('R$ 25.087/mês'));
  await page.click('#goalDestCancel'); await page.waitForTimeout(300);
  ok('caso 4 · cancelar mantém a meta e a decisão', (await st()).goals.some((g) => g.id === 1) && (await st()).redirects.length === 1 && !(await txt('#goalDecisionBox')));
  await page.click('#goalRows tbody tr:first-child .rm'); await page.waitForTimeout(400);
  await page.click('#goalDecisionBox input[value="meta"]'); await page.waitForTimeout(300);
  await page.selectOption('#goalDestTarget', '2'); await page.waitForTimeout(300);
  await armedClick('#goalDestApply');
  let s4 = await st();
  ok('caso 4 · outra meta: a faculdade sai e a troca de carro recebe o mesmo valor, nos meses dela', !s4.goals.some((g) => g.id === 1) && s4.redirects.length === 1 && s4.redirects[0].goalId === 2 && Math.abs(s4.redirects[0].monthly - 1825.37) < 0.01 && s4.redirects[0].months === 25);
  const oldA = s4.actions.find((a) => a.title.includes('Faculdade dos filhos')), oldC = s4.commitments.find((c) => c.text.includes('Faculdade dos filhos'));
  ok('caso 4 · histórico: ação antiga cancelada e compromisso antigo fora do documento, ambos com o motivo', oldA && oldA.status === 'cancelada' && oldA.next.includes('meta “Faculdade dos filhos” excluída') && oldC && !oldC.include && oldC.text.startsWith('Encerrada em 11/12/2026'));
  ok('caso 4 · nova ação, novo compromisso e memorando do destino', s4.actions.some((a) => a.source === 'redirect:2' && a.status === 'nao_iniciada') && s4.commitments.some((c) => c.source === 'redirect:2' && c.include) && s4.memos.some((m) => m.title === 'Destino do aporte após excluir “Faculdade dos filhos”' && m.chosen.startsWith('B.')) && s4.versions.some((v) => v.name === 'Antes de excluir a meta: Faculdade dos filhos'));
  ok('caso 4 · Objetivos mostra a troca de carro financiada pelo aporte', (await txt('#goalResult')).includes('R$ 1.825/mês × 25 aportes') && (await txt('#goalFunding')).includes('“Troca de carro”'));
  await go(page, 'apos', 500);
  ok('caso 4 · Aposentadoria cita o novo destino', (await txt('#validationBanner')).includes('Troca de carro') && !(await txt('#validationBanner')).includes('Faculdade'));
  await go(page, 'plan', 500);
  ok('caso 4 · Plano de ação mostra a ação cancelada e a nova', (await page.$$eval('#actionRows [data-field="status"]', (e) => e.map((x) => x.value).join())).includes('cancelada') && (await page.$$eval('#actionRows [data-field="title"]', (e) => e.map((x) => x.value).join('|'))).includes('Troca de carro'));
  await go(page, 'ips', 500);
  ok('caso 4 · IPS traz só o compromisso vigente (troca de carro)', (await txt('#ipsDoc')).includes('Troca de carro') && !(await txt('#ipsDoc')).includes('“Faculdade dos filhos” por'));
  // agora a troca de carro vai para o orçamento da família
  await go(page, 'obj', 500);
  await page.click('#goalRows tbody tr:first-child .rm'); await page.waitForTimeout(400);
  await page.click('#goalDecisionBox input[value="fora"]'); await page.waitForTimeout(300);
  await armedClick('#goalDestApply');
  s4 = await st();
  ok('caso 4 · orçamento da família: o valor segue fora da aposentadoria até os 65', !s4.goals.some((g) => g.id === 2) && s4.redirects.length === 1 && s4.redirects[0].goalId === 0 && s4.redirects[0].after === 'fora' && s4.commitments.some((c) => /^redirect-budget:/.test(c.source) && c.include && c.text.includes('orçamento da família')));
  await go(page, 'apos', 500);
  ok('caso 4 · Aposentadoria usa a renda do valor fora (R$ 25.087)', (await txt('#validationBanner')).includes('orçamento da família') && (await txt('#strategyCards')).includes('R$ 25.087/mês'));
  // decisão órfã (meta sumiu por outro caminho): Objetivos pede o destino; “volta para a aposentadoria”
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects.push({ id: 77, goalId: 99, goalLabel: 'Meta apagada', monthly: 500, months: 30, after: 'aposentadoria', owner: 'cliente', review: '', decidedOn: '2026-12-11', endsOn: '2029-06-01', reviewedOn: '', words: '' }); localStorage.setItem('asset-planning-v2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(900); await go(page, 'obj', 500);
  ok('caso 4 · decisão sem meta: Objetivos pede o destino', (await txt('#goalDecisionBox')).includes('“Meta apagada” não existe mais'));
  await armedClick('#goalDestApply');
  ok('caso 4 · volta para a aposentadoria: a decisão órfã sai do plano', !(await st()).redirects.some((r) => r.goalId === 99) && !(await txt('#goalDecisionBox')));
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects = []; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); }); await page.reload(); await page.waitForTimeout(900);

  // ---------- caso 1: meta que vence depois da aposentadoria ----------
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.profile.currentAge = 64; s.profile.retireAge = 65; s.redirects = []; s.goals = [{ id: 1, label: 'Reforma', kind: 'outro', amount: 25000, year: 2029, priority: 'essencial', saved: 0, rate: 0 }]; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(900); await go(page, 'trade', 600);
  await page.fill('#tradeAmount', '1.000,00'); await page.waitForTimeout(500);
  ok('caso 1 · simulador: 12 aportes de R$ 1.000 juntam R$ 12.000, 48% da meta', (await txt('#tcGoal')) === 'R$ 12.000' && (await txt('#tcGoalSub')).includes('48%') && (await txt('#flowDur1')) === '12 meses');
  await page.click('#tradeMemoryBox summary'); await page.waitForTimeout(200);
  ok('caso 1 · memória explica: 12 aportes até a aposentadoria, meta em 25 meses', (await txt('#tradeMemory')).includes('k = 12 aportes (até a aposentadoria; a meta vence 13 meses depois') && (await txt('#tradeMemory')).includes('n = 25 meses'));
  await armedClick('#tradeAdopt');
  ok('caso 1 · simulador depois de adotar: 48%', (await txt('#tcGoalSub')).includes('48%') && (await txt('#tradeDecision')).includes('Prazo restante: 12 de 12 aportes'));
  await go(page, 'obj', 500);
  ok('caso 1 · Objetivos depois de adotar: 48% e R$ 1.000/mês × 12 aportes', (await page.$eval('#goalResult tbody tr', (e) => e.innerText)).includes('48%') && (await txt('#goalResult')).includes('R$ 1.000/mês × 12 aportes'));

  // ---------- caso 3: aporte fixo em R$ nominais ----------
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); const d = JSON.parse(JSON.stringify(s)); d.profile.currentAge = 45; d.profile.retireAge = 65; d.cashflow.escalate = false; d.redirects = []; d.goals = [{ id: 1, label: 'Faculdade dos filhos', kind: 'educacao', amount: 120000, year: 2032, priority: 'essencial', saved: 0, rate: null }]; localStorage.setItem('asset-planning-v2', JSON.stringify(d)); });
  await page.reload(); await page.waitForTimeout(900); await go(page, 'trade', 600);
  await page.fill('#tradeAmount', '1.825,37'); await page.waitForTimeout(500);
  ok('caso 3 · com R$ 1.825,37 fixos em R$ nominais a meta junta menos (R$ 105.179, 87,65%) porque cada parcela perde poder de compra', (await txt('#tcGoal')) === 'R$ 105.179' && (await txt('#tcGoalSub')).includes('87,65%'));
  await page.click('#tradeExact'); await page.waitForTimeout(500);
  const ex3 = num(await page.inputValue('#tradeAmount'));
  ok('caso 3 · o valor que fecha a meta sobe para compensar (R$ 2.082,59) e junta R$ 120.000', Math.abs(ex3 - 2082.59) < 0.01 && (await txt('#tcGoal')) === 'R$ 120.000', ex3);
  await page.click('#tradeMemoryBox summary'); await page.waitForTimeout(200);
  ok('caso 3 · a renda é rotulada como fixa em R$ nominais (não R$ de hoje)', (await txt('#tcIncLab')).includes('fixa em R$ nominais'));
  ok('caso 3 · memória: aportes fixos em R$ nominais e a regra de saída = entrada', (await txt('#tradeMemory')).includes('fixos em R$ nominais') && (await txt('#tradeMemory')).includes('mesmo que entra na meta'));
  await armedClick('#tradeAdopt');
  await go(page, 'obj', 500);
  ok('caso 3 · Objetivos depois de adotar: 100%, no caminho, pelo aporte redirecionado', (await page.$eval('#goalResult tbody tr', (e) => e.innerText)).includes('100%') && (await page.$eval('#goalResult tbody tr', (e) => e.innerText)).includes('No caminho'));
  await page.evaluate(() => { localStorage.removeItem('asset-planning-v2'); }); await page.reload(); await page.waitForTimeout(900);

  // todo o aporte já destinado a outra meta: a tela explica em vez de quebrar
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects = [{ id: 90, goalId: 2, goalLabel: 'Troca de carro', monthly: 7000, months: 25, after: 'aposentadoria', owner: 'cliente', review: '', decidedOn: '2026-12-11', words: '' }]; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(900); await go(page, 'trade', 600);
  await page.click('#tradeGoals input[value="1"] + span'); await page.waitForTimeout(500);
  ok('sem aporte livre para a meta: aviso claro e nenhum erro', (await txt('#tradeCards')).includes('Todo o aporte já está destinado'), (await txt('#tradeCards')).slice(0, 120) + ' / ' + (await txt('#tradeBanner')));
  await page.click('#tradeGoals input[value="2"] + span'); await page.waitForTimeout(600);
  ok('voltando à meta com a decisão, a tela se recompõe', (await txt('#tcInc')).startsWith('R$'));
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects = []; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); }); await page.reload(); await page.waitForTimeout(900);

  // injeção
  await go(page, 'obj', 300); await page.fill('#goalRows tbody tr:first-child [data-field="label"]', '<img src=x onerror="window.__pwn=1">'); await page.waitForTimeout(300);
  await go(page, 'trade', 600);
  ok('nome da meta não executa HTML', await page.evaluate(() => !window.__pwn && !document.querySelector('#tradeStage img')));

  // ======================= segunda revisão do PR #3 =======================
  const D_REV = new Date(2027, 11, 11, 10).getTime(), D_VENC = new Date(2030, 0, 11, 10).getTime(), D_JAN32 = new Date(2032, 0, 11, 10).getTime();
  const REFORMA = () => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.goals.push({ id: 9, label: 'Reforma', kind: 'imovel', amount: 100000, year: 2035, priority: 'importante', saved: 0, rate: null }); localStorage.setItem('asset-planning-v2', JSON.stringify(s)); };
  const fresh = async (mut) => { await page.goto(URL0); await page.waitForTimeout(700); await page.evaluate(() => localStorage.removeItem('asset-planning-v2')); await page.reload(); await page.waitForTimeout(800); if (mut) { await page.evaluate(mut); await page.reload(); await page.waitForTimeout(800); } };
  const at = async (ms) => { await page.goto(URL0 + '?now=' + ms); await page.waitForTimeout(900); };
  const cardsOf = () => page.$$eval('#tradeCompare .ts-sc', (els) => els.map((e) => ({ h: e.querySelector('h4').innerText, tag: (e.querySelector('.tag') || { textContent: '' }).textContent, inc: e.querySelector('.inc').innerText.replace(/ /g, ' ').replace('/mês', ''), txt: e.innerText.replace(/ /g, ' ') })));
  const pick = async (id) => { await page.click('#tradeGoals input[value="' + id + '"] + span'); await page.waitForTimeout(500); };

  // ---------- revisão salva vira o plano vigente: 49 → 24 aportes restantes, R$ 22.204,02 reservados, data da meta mantida ----------
  await fresh(null);
  await adopt(1);
  await at(D_REV); await go(page, 'obj', 500);
  { const inp = page.locator('#goalRows tbody tr:first-child [data-field="saved"]'); await inp.fill('22.204,02'); await inp.dispatchEvent('change'); await inp.press('Tab'); await page.waitForTimeout(500); }
  await go(page, 'trade', 700);
  ok('revisão · antes: 49 de 61 aportes restantes', (await txt('#tradeDecision')).includes('Prazo restante: 49 de 61 aportes'));
  await page.fill('#tradeLeft', '24'); await page.click('#tradeSaveReview'); await page.waitForTimeout(700);
  await page.reload(); await page.waitForTimeout(900); await go(page, 'trade', 800);   // recarrega depois de salvar a revisão
  const sRv = await st(), rRv = sRv.redirects[0];
  ok('revisão · gravada e preservada no recarregamento: 24 aportes restantes, vencimento dez/2029, 36 no total', rRv.endsOn === '2029-12-01' && rRv.months === 36 && sRv.goals.find((g) => g.id === 1).saved === 22204.02 && (await txt('#tradeDecision')).includes('Prazo restante: 24 de 36 aportes'), JSON.stringify(rRv));
  ok('revisão · simulador mostra o plano vigente: R$ 72.990 (60,82% da meta)', (await txt('#tcGoal')) === 'R$ 72.990' && (await txt('#tcGoalSub')).includes('60,82%') && (await txt('#tcGoalSub')).includes('jan/2032'), (await txt('#tcGoal')) + ' / ' + (await txt('#tcGoalSub')));
  await page.click('#tradeMemoryBox summary'); await page.waitForTimeout(200);
  ok('revisão · memória de cálculo: R$ 72.989,56 com k = 24 aportes do prazo salvo', (await txt('#tradeMemory')).includes('R$ 72.989,56') && (await txt('#tradeMemory')).includes('k = 24 aportes (prazo salvo na decisão, até dez/2029; a meta vence 25 meses depois'));
  ok('revisão · fluxo do dinheiro com o prazo salvo: hoje até dez/2029, 24 meses', (await txt('#flowWhen1')) === 'Hoje até dez/2029' && (await txt('#flowDur1')) === '24 meses');
  const cRv = await cardsOf(), vig = cRv.find((c) => c.tag === 'plano vigente'), alt = cRv.find((c) => c.tag === 'alternativa');
  ok('revisão · o cartão marcado como plano vigente é o do prazo salvo (24 meses) e é a renda em destaque', !!vig && vig.h === 'Só durante a meta' && vig.txt.includes('por 24 meses, até dez/2029 (prazo salvo)') && (await txt('#tcInc')) === vig.inc && (await txt('#tcDelta')).includes('Igual ao plano vigente'), JSON.stringify(vig));
  ok('revisão · a simulação até a data da meta aparece identificada como alternativa (49 meses, R$ 120.000, outra renda)', !!alt && alt.h === 'Até a data da meta' && alt.txt.includes('por 49 meses, até jan/2032') && alt.txt.includes('revise o prazo para 49 aportes restantes') && alt.txt.includes('R$ 120.000 (100%)') && alt.inc !== vig.inc, JSON.stringify(alt));
  await go(page, 'apos', 600);
  ok('revisão · a renda marcada como vigente bate com a tela Aposentadoria (' + (vig && vig.inc) + ')', !!vig && (await txt('#strategyCards')).includes(vig.inc + '/mês'));
  await go(page, 'obj', 600);
  const rowRv = await page.$eval('#goalResult tbody tr', (e) => e.innerText.replace(/ /g, ' '));
  ok('revisão · Objetivos mostra o mesmo resultado: 60,82% com R$ 1.825/mês × 24 aportes', rowRv.includes('60,82%') && rowRv.includes('R$ 1.825/mês × 24 aportes') && rowRv.includes('Faculdade dos filhos'), rowRv);

  // ---------- vencimento com retorno à aposentadoria: a data avança para jan/2030 ----------
  await at(D_VENC); await go(page, 'obj', 600);
  const sV = await st();
  ok('vencimento · Objetivos avisa a conclusão e libera o valor (aporte atual de R$ 7.000 para a aposentadoria)', (await txt('#settledBannerObj')).includes('“Faculdade dos filhos”: R$ 1.825/mês até dez/2029; o valor voltou para a aposentadoria') && (await txt('#goalFunding')).includes('(−) Aporte atual para a aposentadoria') && (await txt('#goalFunding')).includes('−R$ 7.000') && !(await txt('#goalFunding')).includes('redirecionados') && !(await txt('#goalFunding')).includes('Decisões vigentes') && !(await page.$eval('#goalResult tbody tr', (e) => e.innerText)).includes('do aporte da aposentadoria'));
  const aV = sV.actions.find((a) => /^concluida:redirect:1/.test(a.source)), cV = sV.commitments.find((c) => /^concluida:redirect:1/.test(c.source));
  ok('vencimento · registro preservado: ação concluída, compromisso “Cumprido até dez/2029” fora dos vigentes, versão antes do vencimento', sV.redirects.length === 0 && !!aV && aV.status === 'concluida' && aV.next.startsWith('Concluída em dez/2029') && !!cV && !cV.include && cV.text.startsWith('Cumprido até dez/2029') && sV.versions.filter((v) => v.name === 'Antes do vencimento: Faculdade dos filhos').length === 1 && sV.memos.some((m) => m.title.includes('Financiar “Faculdade dos filhos”')));
  await go(page, 'trade', 600);
  ok('vencimento · simulador: sem “decisão vigente” e limite de volta ao aporte inteiro (R$ 7.000)', !(await txt('#tradeGoals')).includes('decisão vigente') && (await txt('#tradeMax')).startsWith('R$ 7.000 (todo o aporte)') && !!(await page.$('#tradeAdopt')));
  await go(page, 'ips', 500);
  ok('vencimento · IPS: o compromisso com a faculdade sai dos vigentes', !(await txt('#ipsDoc')).includes('“Faculdade dos filhos” por') && !(await txt('#ipsDoc')).includes('Cumprido até'));
  await go(page, 'plan', 500);
  ok('vencimento · Plano de ação mostra a ação concluída', (await page.$$eval('#actionRows [data-field="status"]', (e) => e.map((x) => x.value).join())).includes('concluida'));
  await page.reload(); await page.waitForTimeout(900);
  ok('vencimento · reabrir não repete o processamento (uma versão, nada duplicado)', (await st()).versions.filter((v) => v.name.startsWith('Antes do vencimento')).length === 1 && (await st()).commitments.filter((c) => /^concluida:redirect:1/.test(c.source)).length === 1);

  // ---------- vencimento quando a decisão consumia 100% do aporte ----------
  await fresh(REFORMA);
  await go(page, 'trade', 600); await pick(1);
  await page.fill('#tradeAmount', '7.000,00'); await page.waitForTimeout(400); await page.click('input[name="tradeAfter"][value="aposentadoria"] + span'); await page.waitForTimeout(300);
  await armedClick('#tradeAdopt');
  ok('100% · decisão com todo o aporte (R$ 7.000 por 61 meses)', (await st()).redirects.length === 1 && (await st()).redirects[0].monthly === 7000 && (await st()).redirects[0].endsOn === '2032-01-01');
  await pick(9);
  ok('100% · antes de vencer: nada sobra para outra meta (limite R$ 0)', (await txt('#tradeCards')).includes('Todo o aporte já está destinado') && (await txt('#tradeMax')) === 'R$ 0 (todo o aporte já tem destino)');
  await go(page, 'obj', 500);
  ok('100% · antes de vencer: a aposentadoria recebe R$ 0', (await txt('#goalFunding')).includes('(R$ 7.000 − R$ 7.000 redirecionados)'));
  await at(D_JAN32); await go(page, 'trade', 700); await pick(9);
  ok('100% · depois de vencer: o limite do simulador volta a R$ 7.000', (await txt('#tradeMax')).startsWith('R$ 7.000 (todo o aporte)') && (await txt('#tcRet')).startsWith('R$'));
  await go(page, 'obj', 500);
  ok('100% · depois de vencer: Objetivos com o aporte atual de R$ 7.000 para a aposentadoria', (await txt('#goalFunding')).includes('(−) Aporte atual para a aposentadoria') && (await txt('#goalFunding')).includes('−R$ 7.000') && (await txt('#settledBannerObj')).includes('o valor voltou para a aposentadoria'));
  await go(page, 'ips', 500);
  ok('100% · depois de vencer: IPS sem o compromisso de R$ 7.000 para a faculdade', !(await txt('#ipsDoc')).includes('“Faculdade dos filhos” por') && (await st()).commitments.some((c) => /^concluida:redirect:1/.test(c.source) && !c.include));

  // ---------- vencimento quando a decisão prevê manter o valor fora da aposentadoria ----------
  await fresh(REFORMA);
  await go(page, 'trade', 600); await pick(1);
  await page.click('#tradeExact'); await page.waitForTimeout(300); await page.click('input[name="tradeAfter"][value="fora"] + span'); await page.waitForTimeout(400);
  await armedClick('#tradeAdopt');
  ok('fora · decisão: R$ 1.825,37 até jan/2032 e depois o valor segue fora', (await st()).redirects[0].after === 'fora' && (await st()).redirects[0].endsOn === '2032-01-01');
  await at(D_JAN32); await go(page, 'obj', 600);
  const sF = await st(), nb = sF.redirects[0];
  ok('fora · ao vencer, o valor passa ao orçamento da família até a aposentadoria (mesmo valor, sem meta)', sF.redirects.length === 1 && nb.goalId === 0 && nb.after === 'fora' && Math.abs(nb.monthly - 1825.37) < 0.01 && (await txt('#settledBannerObj')).includes('o valor segue fora da aposentadoria, no orçamento da família'));
  ok('fora · Objetivos: R$ 5.175 para a aposentadoria e R$ 1.825 mantidos no orçamento da família', (await txt('#goalFunding')).includes('(−) Aporte que fica na aposentadoria') && (await txt('#goalFunding')).includes('−R$ 5.175') && (await txt('#goalFunding')).includes('(−) Mantido no orçamento da família') && (await txt('#goalFunding')).includes('−R$ 1.825') && (await txt('#objKpis')).includes('− mantido no orçamento da família R$ 1.825'));
  ok('fora · histórico: compromisso da meta “Cumprido até jan/2032” fora dos vigentes; novo compromisso do orçamento vigente', sF.commitments.some((c) => /^concluida:redirect:1/.test(c.source) && !c.include && c.text.startsWith('Cumprido até jan/2032')) && sF.commitments.some((c) => /^redirect-budget:/.test(c.source) && c.include && c.text.includes('orçamento da família')) && sF.actions.some((a) => /^concluida:redirect:1/.test(a.source) && a.status === 'concluida'));
  await go(page, 'trade', 600); await pick(9);
  ok('fora · o limite do simulador para outra meta continua sem esse valor (R$ 5.175)', (await txt('#tradeMax')).startsWith('R$ 5.175 (o que resta do aporte)'));
  await go(page, 'ips', 500);
  ok('fora · IPS: vale o compromisso do orçamento da família, não o da faculdade', (await txt('#ipsDoc')).includes('no orçamento da família, até a aposentadoria') && !(await txt('#ipsDoc')).includes('“Faculdade dos filhos” por'));
  await go(page, 'apos', 500);
  ok('fora · Aposentadoria cita o valor mantido fora', (await txt('#validationBanner')).includes('orçamento da família'));

  ok('nenhum confirm/alert/prompt', dialogs === 0, dialogs);
  console.log('ERRORS:', errs.length ? errs.join('\n') : 'nenhum');
  console.log(fails === 0 && errs.length === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' FALHA(S)');
  await browser.close();
})();
