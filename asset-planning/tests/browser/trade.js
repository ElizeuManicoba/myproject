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
  await page.addInitScript((t) => { const R = Date; class D extends R { constructor(...a) { if (a.length) super(...a); else super(t); } static now() { return t; } } window.Date = D; }, FIXED);
  await page.goto('file://' + path.join(__dirname, '..', '..', 'dist', 'asset-planning.local.html')); await page.waitForTimeout(900);
  const txt = (sel) => page.$eval(sel, (e) => e.innerText.replace(/\u00a0/g, ' '));
  const st = () => page.evaluate(() => JSON.parse((localStorage.getItem('asset-planning-v2') || 'null').replace(/\u00a0/g, ' ')));
  const num = (s) => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
  const armedClick = async (s) => { await page.click(s); await page.click(s); await page.waitForTimeout(500); };

  await go(page, 'trade', 700);
  ok('a tela fica na etapa Análises, depois da Aposentadoria', await page.evaluate(() => document.querySelector('.pane.active').id === 'pane-trade' && [...document.querySelectorAll('.sub-group.on .tab')].map((x) => x.dataset.tab).join(',') === 'cx,prot,apos,trade,succ'));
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
  ok('premissas a um toque: 11%, 5,5%, real 5,21%, fim do mês, poder de compra, consumir, legado R$ 0, meta a 3%', ['11,00%', '5,50%', '5,21%', 'fim de cada mês', 'constantes em poder de compra', 'Consumir a Reserva', 'R$ 0', '3,00%'].every((k) => mem.includes(k)));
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
  ok('mesma escolha: botão de atualizar desabilitado', await page.$eval('#tradeAdopt', (b) => b.disabled));

  // o plano inteiro passa a considerar a decisão
  await go(page, 'apos', 600);
  ok('Aposentadoria avisa a decisão e já usa a nova renda (R$ 27.578)', (await txt('#validationBanner')).includes('Faculdade dos filhos') && (await txt('#strategyCards')).includes('R$ 27.578/mês'));
  ok('Aposentadoria: manter / aumentar / parar de aportar, sem “sem novos aportes”', (await txt('#aporteChoices')).includes('Manter o aporte atual') && (await txt('#aporteChoices')).includes('Aumentar o aporte') && (await txt('#aporteChoices')).includes('Parar de aportar') && !(await txt('#pane-apos')).includes('sem novos aportes') && !(await txt('#pane-apos')).includes('Sem novos aportes'));
  await go(page, 'obj', 600);
  ok('Objetivos: a faculdade aparece financiada pelo aporte e o aporte que fica na aposentadoria é R$ 5.175', (await txt('#goalResult')).includes('do aporte da aposentadoria: R$ 1.825') && (await txt('#goalFunding')).includes('R$ 5.175') && (await txt('#goalFunding')).includes('Decisões vigentes'));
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

  // atualizar e desfazer
  await go(page, 'trade', 600);
  ok('a meta com decisão leva a marca de decisão vigente', (await txt('#tradeGoals')).includes('decisão vigente'));
  await page.click('input[name="tradeAfter"][value="fora"] + span'); await page.waitForTimeout(500);
  ok('mudar o destino habilita “Atualizar a decisão” e compara com o plano vigente', !(await page.$eval('#tradeAdopt', (b) => b.disabled)) && (await txt('#tcDelta')).includes('R$ 2.491'));
  await armedClick('#tradeAdopt');
  const s2 = await st();
  ok('atualizar substitui a decisão, a ação, o memorando e o compromisso (sem duplicar)', s2.redirects.length === 1 && s2.redirects[0].after === 'fora' && s2.actions.filter((a) => a.source === 'redirect:1').length === 1 && s2.commitments.filter((c) => c.source === 'redirect:1').length === 1 && s2.memos.filter((m) => m.title.includes('Faculdade')).length === 1 && s2.commitments.find((c) => c.source === 'redirect:1').text.includes('fora do plano'));
  await armedClick('#tradeUndo');
  const s3 = await st();
  ok('desfazer remove a decisão e os registros ligados; as versões ficam', s3.redirects.length === 0 && !s3.actions.some((a) => a.source === 'redirect:1') && !s3.commitments.some((c) => c.source === 'redirect:1') && !s3.memos.some((m) => m.title.includes('Faculdade')) && s3.versions.some((v) => v.name === 'Antes da decisão: Faculdade dos filhos'));

  // todo o aporte já destinado a outra meta: a tela explica em vez de quebrar
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects = [{ id: 90, goalId: 2, goalLabel: 'Troca de carro', monthly: 7000, months: 25, after: 'aposentadoria', owner: 'cliente', review: '', decidedOn: '2026-12-11', words: '' }]; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(900); await go(page, 'trade', 600);
  await page.click('#tradeGoals input[value="1"] + span'); await page.waitForTimeout(500);
  ok('sem aporte livre para a meta: aviso claro e nenhum erro', (await txt('#tradeCards')).includes('Todo o aporte já está destinado'));
  await page.click('#tradeGoals input[value="2"] + span'); await page.waitForTimeout(600);
  ok('voltando à meta com a decisão, a tela se recompõe', (await txt('#tcInc')).startsWith('R$'));
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); s.redirects = []; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); }); await page.reload(); await page.waitForTimeout(900);

  // injeção
  await go(page, 'obj', 300); await page.fill('#goalRows tbody tr:first-child [data-field="label"]', '<img src=x onerror="window.__pwn=1">'); await page.waitForTimeout(300);
  await go(page, 'trade', 600);
  ok('nome da meta não executa HTML', await page.evaluate(() => !window.__pwn && !document.querySelector('#tradeStage img')));

  ok('nenhum confirm/alert/prompt', dialogs === 0, dialogs);
  console.log('ERRORS:', errs.length ? errs.join('\n') : 'nenhum');
  console.log(fails === 0 && errs.length === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' FALHA(S)');
  await browser.close();
})();
