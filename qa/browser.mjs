// Measure real UI updates including layout in fresh Chrome contexts.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.txt':'text/plain','.woff':'font/woff'};
const cache=new Map();
const server=createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(!/^\/(old|new)\/(index\.html|CREDITS\.txt|(?:data|fonts|css|js)\/[\w.-]+)$/.test(p))return res.writeHead(404).end();
  try{
    const file=(p.startsWith('/old/')?'baseline/':'')+p.slice(5);
    if(!cache.has(file)) cache.set(file,gzipSync(readFileSync(file)));
    const body=cache.get(file);
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Encoding':'gzip','Content-Length':body.length,'Cache-Control':'public, max-age=600'}).end(body);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
console.log('Chrome',browser.version());
const errors=[];
const all={};
async function measure(name,run) {
  const ctx=await browser.newContext({viewport:{width:1360,height:950}});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
  const cdp=await ctx.newCDPSession(page);
  await page.addInitScript(()=>{
    const watch=new MutationObserver(()=>{
      if(document.getElementById('startup')?.hidden && !document.getElementById('finder').inert){
        watch.disconnect();
        requestAnimationFrame(()=>{
          window.measured={count:document.getElementById('count').textContent,grid:document.getElementById('grid').offsetHeight,ready:performance.now()};
        });
      }
    });
    watch.observe(document,{attributes:true,subtree:true,attributeFilter:['hidden','inert']});
  });
  await page.goto(base+'/'+name+'/index.html');
  await page.waitForFunction(()=>window.measured);
  const stats=await page.evaluate(()=>window.measured);
  assert.equal(stats.count,'89,740');
  if(name==='new'){
    assert.equal(await page.getAttribute('#syllablesMode','aria-pressed'),'true');
    assert.equal(await page.inputValue('#pattern'),'');
    assert.ok(await page.locator('#rhythm').isVisible());
  }
  await cdp.send('HeapProfiler.collectGarbage');
  stats.MB=+( (await cdp.send('Runtime.getHeapUsage')).usedSize/1e6 ).toFixed(2);
  stats.data=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.includes('/data/')).reduce((t,e)=>t+e.encodedBodySize,0));
  Object.assign(stats,await page.evaluate(async ()=>{
    const el=id=>document.getElementById(id);
    const click=id=>el(id).click();
    const input=(id,x)=>{const node=el(id);node.value=x;node.dispatchEvent(new Event('input',{bubbles:true}));};
    const frame=()=>new Promise(r=>requestAnimationFrame(r));
    const measure=async(fn,n=11)=>{
      const times=[];
      for(let i=0;i<n+2;i++){
        await frame();
        const start=performance.now();
        fn(i);
        void el('grid').offsetHeight;
        if(i>=2)times.push(performance.now()-start);
      }
      return +times.sort((a,b)=>a-b)[n>>1].toFixed(2);
    };
    const out={};
    out.difficulty=await measure(i=>input('easy',i*3));
    click('clearFilters');
    out.fit=await measure(i=>input('minFit',i*5));
    click('clearFilters');
    out.rhythm=await measure(i=>{
      click('typeRhythm');
      el('beatText').value='1 1 1 '+(i%8+1)/4;
      el('beatsForm').requestSubmit();
    });
    out.pattern=await measure(i=>input('pattern',['f|j|f','j|f|j','f|f|j','f|j|j'][i%4]));
    click('lettersMode');
    out.letters=await measure(i=>input('pattern',['fireshow','djfkslff','asdfjklm','fjfjfjfj'][i%4]));
    click('syllablesMode');
    input('pattern','f|j|f|j');
    out.star=await measure(()=>document.querySelector('#grid .icon-only').click(),5);
    click('openDict');
    out.custom=await measure(i=>{el('newWords').value=i%2?'exam|ple':'ex|am|ple';click('add');},5);
    return out;
  }));
  await page.reload();
  await page.waitForFunction(()=>window.measured);
  stats.reload=await page.evaluate(()=>window.measured.ready);
  if(name==='new'){
    stats.commonness=await page.evaluate(async()=>{
      const times=[];
      for(let i=0;i<13;i++){
        await new Promise(r=>requestAnimationFrame(r));
        const start=performance.now();
        const target=document.getElementById('rare');
        target.value=i*3;target.dispatchEvent(new Event('input',{bubbles:true}));
        void document.getElementById('grid').offsetHeight;
        if(i>=2)times.push(performance.now()-start);
      }
      return +times.sort((a,b)=>a-b)[5].toFixed(2);
    });
  }
  console.log('TIMES',name,run,JSON.stringify(stats));
  (all[name]??=[]).push(stats);
  await ctx.close();
}
try {
  const compare=existsSync('baseline/index.html');
  for(let i=0;i<(compare?5:3);i++){
    for(const name of (compare?(i%2?['new','old']:['old','new']):['new']))await measure(name,i);
  }
  for(const [name,runs] of Object.entries(all)){
    const medians={};
    for(const k of Object.keys(runs[0]))medians[k]=runs.map(x=>x[k]).sort((a,b)=>a-b)[runs.length>>1];
    console.log('MEDIAN',name,JSON.stringify(medians));
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();server.close()}
