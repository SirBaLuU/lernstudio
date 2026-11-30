const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const errs = [];
 for (const vp of [{width:390,height:844},{width:1280,height:850}]) {
  const ctx = await b.newContext({ viewport: vp, serviceWorkers:'block', hasTouch: vp.width<500 }); const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(vp.width+' '+e.message)); p.on('console', m => { if (m.type()==='error') errs.push(vp.width+' c '+m.text()); });
  p.on('requestfailed', q => errs.push('fail '+q.url()));
  await p.goto('http://localhost:8000/#home'); await p.waitForTimeout(1200);
  console.log(vp.width,'links', await p.$$eval('.ls-lgrid a', a=>a.length), 'sw', await p.evaluate(()=>document.documentElement.scrollWidth));
  await p.screenshot({path:`${__dirname}/shots/home_${vp.width}.png`, fullPage:true});
  for (const slug of ['strahlentherapie','deutsch-textsorten','wahrscheinlichkeit','chromatographie','elektrotechnik']) {
   await p.goto(`http://localhost:8000/#${slug}/spiele`); await p.waitForTimeout(900);
   const cards = await p.$$eval('.sp-card', cs => cs.map(c => c.querySelector('h2').textContent + (c.disabled?'(x)':'')));
   console.log(vp.width, slug, cards.join(', '), 'navSW', await p.evaluate(()=>document.documentElement.scrollWidth));
   if (slug !== 'strahlentherapie') continue;
   await p.screenshot({path:`${__dirname}/shots/menu_${vp.width}.png`});
   // Blitz: 5 Antworten
   await p.click('[data-g=blitz]'); for (let i=0;i<5;i++){ const opt = await p.$('.sp-opt:not(:disabled)'); if(!opt) break; await opt.click(); await p.waitForTimeout(550); const go = await p.$('#spGo'); if (go) await go.click(); await p.waitForTimeout(200);} 
   console.log(vp.width,'blitz stat', await p.textContent('#spStat')); await p.screenshot({path:`${__dirname}/shots/blitz_${vp.width}.png`});
   await p.click('[data-x]'); await p.waitForTimeout(300);
   // Paare: richtig lösen über Daten
   await p.click('[data-g=paare]'); await p.waitForTimeout(300);
   const n = await p.$$eval('[data-l]', x=>x.length);
   for (let i=0;i<n;i++){ await p.click(`[data-l="${i}"]`); await p.click(`[data-r="${i}"]`); await p.waitForTimeout(80);} await p.waitForTimeout(800);
   console.log(vp.width,'paare end', await p.$eval('.sp-score', e=>e.textContent).catch(()=>'none'));
   await p.click('[data-menu]'); await p.waitForTimeout(300);
   // Detektiv
   await p.click('[data-g=detektiv]'); await p.waitForTimeout(1500); await p.screenshot({path:`${__dirname}/shots/det_${vp.width}.png`});
   for (let r=0;r<5;r++){ await p.click('.sp-opt'); await p.waitForTimeout(200); await p.click('#spGo'); await p.waitForTimeout(300);} 
   console.log(vp.width,'det end', await p.$eval('.sp-score', e=>e.textContent).catch(()=>'none'));
   await p.click('[data-menu]');
   // Kette
   await p.click('[data-g=kette]'); await p.waitForTimeout(300);
   for (let r=0;r<3;r++){ const items = await p.$$eval('[data-i]', x=>x.length); for(let i=0;i<items;i++){ await p.click(`[data-i="${i}"]`); await p.waitForTimeout(60);} await p.screenshot({path:`${__dirname}/shots/kette_${vp.width}.png`}); await p.click('#spGo'); await p.waitForTimeout(300);} 
   console.log(vp.width,'kette end', await p.$eval('.sp-score', e=>e.textContent).catch(()=>'none'));
   // Lernstand gespeichert?
   console.log(vp.width,'recorded', await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('lernstudio:t:strahlentherapie')).q).length));
  }
  await ctx.close(); }
 errs.splice(0,errs.length,...errs.filter(e=>!/Transition was skipped/.test(e))); console.log(errs.length?'FEHLER':'OK', errs); process.exitCode=errs.length?1:0; await b.close(); })();
