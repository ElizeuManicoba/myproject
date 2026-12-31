// Vários clientes, backup em arquivo, senha, ITCMD por faixas, crédito, doença grave, imposto mínimo.
const { go } = require('./nav.js');
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
let fails = 0; const ok = (n, c, x) => { if (!c) { fails++; console.log('FAIL', n, x === undefined ? '' : x); } else console.log('ok  ', n); };
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const URL0 = 'file://' + path.join(__dirname, '..', '..', 'dist', 'asset-planning.local.html'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-'));
  const errs = []; const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); };
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true }); const page = await ctx.newPage(); watch(page);
  const text = (s) => page.innerText(s), home = async () => { await page.click('#brandHome'); await page.waitForTimeout(200); };
  const rows = () => page.$$eval('.cl-row .cl-n b', (e) => e.map((x) => x.textContent));
  const waitText = (s, t) => page.waitForFunction(([a, b]) => document.querySelector(a).textContent.includes(b), [s, t], { timeout: 20000 });
  const openC = async (n) => { await page.locator('.cl-row', { hasText: n }).locator('[data-cl="open"]').click(); await page.waitForTimeout(250); };
  // plano salvo por uma versão anterior do app
  await page.goto(URL0); await page.waitForTimeout(500);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); delete s._cid; delete s.credit; delete s.succ.itcmdMode; delete s.succ.brackets; s.client.name = 'Cliente Antigo'; s.cashflow.desiredWithdrawal = 21234; localStorage.clear(); localStorage.setItem('asset-planning-v2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(500);
  ok('plano da versão anterior vira o primeiro cliente, sem perda', (await rows()).join() === 'Cliente Antigo' && await page.evaluate(() => JSON.parse(localStorage.getItem('asset-planning-v2')).cashflow.desiredWithdrawal === 21234));
  ok('com um cliente só não há botão de excluir', await page.locator('[data-cl="del"]').count() === 0);
  // novo cliente
  await page.click('#btnNewClient'); await page.fill('#newClientName', 'Bia <b>x</b>'); await page.click('#newClientForm [type=submit]'); await page.waitForTimeout(300);
  ok('cliente novo abre na Abertura, em branco', await page.isVisible('#pane-open') && await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); return s.client.name.startsWith('Bia') && s.diag.bsAssets.length === 0 && s.goals.length === 0; }));
  for (const t of ['diag', 'obj', 'cx', 'prot', 'apos', 'trade', 'cred', 'succ', 'irm', 'ira', 'pgbl', 'syn', 'plan', 'ips', 'ver']) await go(page, t, 60);
  const bad = await page.evaluate(() => [...document.querySelectorAll('.pane')].filter((p) => /NaN|undefined|Infinity/.test(p.textContent)).map((p) => p.id)); ok('plano em branco percorre todas as telas sem NaN', bad.length === 0, bad.join());
  // edição seguida de troca imediata: nada se perde
  await go(page, 'open', 100); await page.fill('[data-path="client.name"]:visible', 'Beatriz'); await home();
  ok('dois clientes na lista', (await rows()).length === 2 && (await rows())[0] === 'Beatriz');
  await openC('Cliente Antigo');
  ok('troca abre o outro com os dados dele', (await text('#homeKicker')).toLowerCase().includes('cliente antigo') && (await page.innerText('#whoLine')) === 'Cliente Antigo');
  await openC('Beatriz'); ok('a edição feita antes da troca foi preservada', (await text('#homeKicker')).toLowerCase().includes('beatriz'));
  await page.reload(); await page.waitForTimeout(400); ok('recarregar mantém o cliente aberto e a lista', (await rows()).length === 2 && (await text('#whoLine')) === 'Beatriz');
  await page.click('#btnDupClient'); await page.waitForTimeout(200); ok('duplicar cria uma cópia', (await rows()).includes('Beatriz (cópia)') && (await rows()).length === 3);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('asset-planning-v2')); delete s._cid; localStorage.setItem('asset-planning-v2', JSON.stringify(s)); }); await page.reload(); await page.waitForTimeout(400);
  ok('gravação de uma aba com a versão antiga não cria cliente fantasma', (await rows()).length === 3);
  // duas abas
  const p2 = await ctx.newPage(); watch(p2); await p2.goto(URL0); await p2.waitForTimeout(400);
  await openC('Cliente Antigo'); await go(p2, 'open', 100); await p2.fill('[data-path="client.name"]:visible', 'Beatriz 2'); await p2.waitForTimeout(500);
  const names = await page.evaluate(() => [JSON.parse(localStorage.getItem('asset-planning-v2')).client.name, JSON.parse(localStorage.getItem('asset-planning-clients')).list.map((x) => x.name).join()]);
  ok('duas abas com clientes diferentes não se sobrescrevem', names[0] === 'Cliente Antigo' && names[1].includes('Beatriz 2'), names.join(' | ')); await p2.close();
  // excluir
  await home(); const del = page.locator('.cl-row', { hasText: '(cópia)' }).locator('[data-cl="del"]'); await del.click(); ok('excluir pede dois cliques', (await rows()).length === 3); await del.click(); await page.waitForTimeout(200); ok('cliente excluído', (await rows()).length === 2);
  // backup em arquivo
  const save = async (n) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupHome')]); const f = path.join(tmp, n); await d.saveAs(f); return f; };
  const plain = await save('a.json'); ok('backup leva os dois clientes', JSON.parse(fs.readFileSync(plain)).clients.length === 2);
  await page.setInputFiles('#restoreFile', plain); await waitText('#dataToast', 'já estavam iguais'); ok('restaurar o que já existe não duplica', (await rows()).length === 2);
  const fresh = await browser.newContext(); const f = await fresh.newPage(); watch(f); await f.goto(URL0); await f.waitForTimeout(400); await f.setInputFiles('#restoreFile', plain); await f.waitForTimeout(400);
  ok('em outro aparelho os dois clientes entram sem tocar no aberto', (await f.locator('.cl-row').count()) === 3 && (await f.innerText('#dataToast')).includes('2 clientes adicionados')); await fresh.close();
  fs.writeFileSync(path.join(tmp, 'x.json'), '{"a":1}'); await page.setInputFiles('#restoreFile', path.join(tmp, 'x.json')); await waitText('#dataToast', 'não é um backup'); ok('arquivo estranho é recusado', (await rows()).length === 2);
  // senha
  await page.fill('#vaultA', 'senha de teste'); await page.fill('#vaultB', 'diferente....'); await page.click('#vaultForm [type=submit]'); await waitText('#dataToast', 'não são iguais');
  await page.fill('#vaultB', 'senha de teste'); await page.click('#vaultForm [type=submit]'); await waitText('#dataToast', 'Senha ligada');
  ok('com senha, o armazenamento não mostra nomes nem valores', await page.evaluate(() => { let s = ''; for (let i = 0; i < localStorage.length; i++) s += localStorage.getItem(localStorage.key(i)); return !/Beatriz|Antigo|21234/.test(s); }));
  const sealed = await save('b.json'); ok('o backup sai cifrado', !/Beatriz|Antigo/.test(fs.readFileSync(sealed, 'utf8')));
  await go(page, 'open', 100); await page.fill('[data-path="client.name"]:visible', 'Antigo Editado'); await page.waitForTimeout(600);
  await page.reload(); await page.waitForTimeout(500); ok('ao reabrir pede a senha e não mostra dados', await page.isVisible('#lockScreen') && !(await page.isVisible('#pane-home')) && !(await page.evaluate(() => document.body.textContent.includes('Antigo Editado'))));
  await page.fill('#lockPass', 'errada errada'); await page.click('#lockGo'); await waitText('#lockMsg', 'incorreta'); ok('senha errada não abre', await page.isVisible('#lockScreen'));
  await page.fill('#lockPass', 'senha de teste'); await page.click('#lockGo'); await page.waitForSelector('#lockScreen', { state: 'hidden' }); ok('senha certa abre com a última edição', (await rows()).includes('Antigo Editado') && (await rows()).length === 2);
  await openC('Beatriz 2'); await openC('Antigo Editado'); await page.setInputFiles('#restoreFile', sealed); await waitText('#dataToast', 'protegido'); await page.fill('#filePass', 'nao e essa'); await page.click('#filePassForm [type=submit]'); await waitText('#dataToast', 'incorreta');
  await page.fill('#filePass', 'senha de teste'); await page.click('#filePassForm [type=submit]'); await waitText('#dataToast', 'como cópia'); ok('versão diferente do mesmo cliente entra como cópia, sem apagar a atual', (await rows()).some((x) => x.includes('(do backup)')) && (await rows()).includes('Antigo Editado'));
  await page.fill('#vaultOld', 'senha de teste'); await page.click('#vaultOff'); await waitText('#dataToast', 'Senha desligada'); await page.reload(); await page.waitForTimeout(400); ok('desligar a senha devolve a abertura direta', !(await page.isVisible('#lockScreen')) && (await rows()).length === 3);
  // ITCMD por faixas
  await go(page, 'succ', 200); const cost = () => text('#succCosts'); ok('alíquota única: R$ 39.200', (await cost()).includes('39.200'));
  await page.selectOption('[data-path="succ.itcmdMode"]', 'faixas'); await page.click('#succRN'); await page.click('#succRN'); await page.waitForTimeout(200);
  ok('tabela do RN: R$ 29.400 em dois quinhões de R$ 490.000', (await cost()).includes('29.400') && (await cost()).includes('2 quinhões de R$') && (await page.locator('#succBracketRows tbody tr').count()) === 4);
  ok('a tela avisa para confirmar na SEFAZ-RN', (await text('#succToast')).includes('SEFAZ-RN'));
  // crédito
  await go(page, 'cred', 300); ok('crédito mostra quatro caminhos e gráfico', (await page.locator('#credTable thead th').count()) === 5 && await page.isVisible('#chartCred'));
  const before = await text('#credKpis'); await page.fill('[data-path="credit.cet"]', '6'); await page.waitForTimeout(150); ok('mudar o CET recalcula', (await text('#credKpis')) !== before);
  // proteção, patrimônio e cabeçalho
  await go(page, 'prot', 200); ok('proteção inclui doença grave', /doença grave/i.test(await text('#protResult')) && (await page.locator('#protResult .panel').count()) === 3);
  ok('os três cartões mostram os descontos em reais', !/−\s*—/.test(await text('#protResult')) && (await text('#protResult')).split('−R$').length === 7);
  await go(page, 'apos', 400); ok('patrimônio da Aposentadoria explica a diferença para o Diagnóstico', (await text('#kpiTotalLab')) .toLowerCase().includes('neste plano') && (await text('#kpiTotalSub')).includes('2.060.000'));
  const y = await page.$eval('#pane-apos .masthead', (e) => e.getBoundingClientRect().height); ok('cabeçalho de trabalho ocupa menos de 260 px', y < 260, y);
  // imposto mínimo
  await go(page, 'ira', 200); await page.fill('[data-path="irpf.anual.div"]', '900000'); await page.waitForTimeout(150); ok('imposto mínimo aparece com o valor que falta', /IRPFM/.test(await text('#iraBanners')) && /Faltam R\$/.test((await text('#iraBanners')).replace(/\u00a0/g, ' ')));
  ok('sem erros no console', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close(); fs.rmSync(tmp, { recursive: true }); console.log(fails === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' FALHA(S)'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
