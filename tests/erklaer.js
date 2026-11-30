const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];
for (const vp of [{width:390,height:844},{width:1280,height:850}]){const p=await (await b.newContext({viewport:vp,serviceWorkers:'block'})).newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
for (const slug of ['strahlentherapie','deutsch-textsorten','elektrotechnik']){
await p.goto(`http://localhost:8000/#${slug}/spiele`);await p.waitForTimeout(900);
await p.click('[data-g=erklaer]');await p.waitForTimeout(300);
const title=await p.textContent('.sp-q p'); await p.fill('#spSay','Hier erkläre ich '+title+' mit Strahlung Dosis Spannung Schutzleiter Kommentar Meinung Argumente Einleitung Hauptteil Schluss.');
await p.click('#spCheck');await p.waitForTimeout(300); const n=await p.$$eval('[data-p]',x=>x.length), c=await p.$$eval('[data-p]:checked',x=>x.length);
if(vp.width===390&&slug==='elektrotechnik') await p.screenshot({path:__dirname+'/shots/erk.png',fullPage:true});
await p.click('#spDone');await p.waitForTimeout(500); console.log(vp.width,slug,'pts',n,'auto',c,'score',await p.textContent('.sp-score'),'sw',await p.evaluate(()=>document.documentElement.scrollWidth));}}
errs.splice(0,errs.length,...errs.filter(e=>!/Transition was skipped/.test(e))); console.log(errs.length?'FEHLER':'OK', errs); process.exitCode=errs.length?1:0; await b.close();})();
