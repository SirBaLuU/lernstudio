// Prüft die aus dem Online-Stand übernommenen Teile: FSRS, Schemata, Fotos, Bildfragen, Vergrößern
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const errs = []; const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Transition was skipped/.test(m.text()) && errs.push(m.text()));
  await p.goto('http://localhost:8000/#strahlentherapie/lernen'); await p.waitForTimeout(1500);
  const photos = await p.$$eval('#v-lernen figure.photo', x => x.length);
  await p.evaluate(() => { L.ch = 'k3'; RENDER.lernen(document.querySelector('#v-lernen')); }); await p.waitForTimeout(300);
  const figs = await p.$$eval('#v-lernen figure.figure', x => x.length); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push('Schema macht die Seite zu breit');
  await p.screenshot({ path: __dirname + '/shots/merge_fig_390.png', fullPage: false });
  console.log('Schemata', figs, 'Fotos', photos); if (!figs || !photos) errs.push('Abbildungen fehlen');
  const fq = await p.evaluate(() => Q.filter(q => q.fig).length); console.log('Bildfragen', fq); if (!fq) errs.push('keine Bildfragen');
  await p.evaluate(() => { L.ch = 'k1'; RENDER.lernen(document.querySelector('#v-lernen')); }); await p.click('#v-lernen figure.photo .zoom'); await p.waitForTimeout(300); if (!(await p.$('dialog.zoombox[open]'))) errs.push('Zoom geht nicht'); await p.keyboard.press('Escape');
  await p.evaluate(() => { record(Q[0].id, 1); }); const st = await p.evaluate(() => S.q[Q[0].id]); console.log('FSRS', JSON.stringify(st)); if (!st.s || !st.d || !(st.due > Date.now())) errs.push('FSRS speichert nicht');
  await p.evaluate(() => { record(Q[1].id, 0); }); const st2 = await p.evaluate(() => S.q[Q[1].id]); if (st2.due > Date.now() + 1000) errs.push('falsch sollte sofort fällig sein');
  await p.goto('http://localhost:8000/#optionen'); await p.waitForTimeout(600); await p.click('[data-key="ret"] [data-v="0.95"]'); await p.waitForTimeout(200);
  if ((await p.evaluate(() => G.opt.ret)) !== .95) errs.push('Behaltensrate nicht gespeichert');
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push('seitliches Scrollen');
  console.log(errs.length ? 'FEHLER' : 'OK', errs); process.exitCode = errs.length ? 1 : 0; await b.close(); })();
