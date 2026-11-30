const { chromium } = require('playwright');
const fs=require('fs');
(async()=>{const b=await chromium.launch();const errs=[];
const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.addInitScript(()=>{ window.__mockAI = async (prompt)=>{ await new Promise(r=>setTimeout(r,200)); return '```json\n'+JSON.stringify({title:'Enzyme – Grundlagen',sections:[{title:'Was sind Enzyme?',blocks:[{t:'p',text:'Enzyme sind Biokatalysatoren aus Proteinen.'},{t:'ul',items:['senken die Aktivierungsenergie','werden nicht verbraucht']},{t:'merke',text:'Enzyme beschleunigen Reaktionen, ohne verbraucht zu werden.'}]},{title:'Schlüssel-Schloss-Prinzip',blocks:[{t:'p',text:'Substrat passt in das aktive Zentrum.'},{t:'merke',text:'Jedes Enzym ist substratspezifisch.'}]}],questions:[{type:'mc',sec:1,q:'Was senken Enzyme?',options:['Temperatur','Aktivierungsenergie','pH-Wert','Druck'],answer:1,explain:'Sie senken die Aktivierungsenergie.'},{type:'tf',sec:1,q:'Enzyme werden bei der Reaktion verbraucht.',answer:false,explain:'Nein.'},{type:'cloze',sec:2,q:'Das Substrat bindet im aktiven ___.',answers:['Zentrum'],explain:''},{type:'open',sec:2,q:'Erkläre das Schlüssel-Schloss-Prinzip.',answer:'Substrat passt wie ein Schlüssel ins aktive Zentrum.'},{type:'bogus',q:'x'}]})+'\n```'; }; });
await p.goto('http://localhost:8000/#home');await p.waitForTimeout(800);
await p.click('a.topic.add');await p.waitForTimeout(500); await p.screenshot({path:'${__dirname}/shots/up_form.png',fullPage:true});
await p.fill('#upTitle','Biochemie Enzyme'); await p.fill('#upFach','Biochemie');

await p.setInputFiles('#upFile',require('path').join(__dirname,'fixtures','enz.txt'));
await p.click('#upGo'); await p.waitForURL('**/#eigen-*/start',{timeout:20000}); await p.waitForTimeout(800);
console.log('url',p.url().split('#')[1]); console.log('start ok', (await p.textContent('#v-start')).slice(0,80).replace(/\s+/g,' '));
const slug=p.url().split('#')[1].split('/')[0];
await p.goto(`http://localhost:8000/#${slug}/spiele`);await p.waitForTimeout(800); console.log(await p.$$eval('.sp-card',cs=>cs.map(c=>c.querySelector('h2').textContent+(c.disabled?'(x)':''))));
await p.goto(`http://localhost:8000/#${slug}/quiz`);await p.waitForTimeout(800);
await p.reload(); await p.waitForTimeout(1000); console.log('reload persists', (await p.textContent('#topicPill')).trim());
await p.goto('http://localhost:8000/#home');await p.waitForTimeout(800); console.log('home has custom', (await p.textContent('#v-home')).includes('Biochemie Enzyme'));
// PDF test via generated pdf
await p.goto('http://localhost:8000/#neu');await p.waitForTimeout(500);
await p.fill('#upTitle','PDF Test'); await p.setInputFiles('#upFile', require('path').join(__dirname,'fixtures','enz.pdf')); await p.click('#upGo'); await p.waitForURL('**/#eigen-pdf*/start',{timeout:30000}).catch(e=>console.log('pdf fail', e.message.slice(0,80)));
console.log('pdf url', p.url().split('#')[1]);
await p.goto('http://localhost:8000/#neu');await p.waitForTimeout(500); console.log('mine', await p.$$eval('.up-row b',x=>x.map(e=>e.textContent)));
await p.click('[data-del]'); await p.click('[data-del]'); await p.waitForTimeout(300); console.log('after del', await p.$$eval('.up-row b',x=>x.map(e=>e.textContent)));
errs.splice(0,errs.length,...errs.filter(e=>!/Transition was skipped/.test(e))); console.log(errs.length?'FEHLER':'OK', errs); process.exitCode=errs.length?1:0; await b.close();})();
