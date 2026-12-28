// Temporary, read-only browser checks for the isolated QA branch.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const content = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff':'font/woff', '.txt':'text/plain' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/typebeat-word-finder\//, '') || 'index.html';
  if (!/^(index\.html|CREDITS\.txt|(?:data|fonts|css|js)\/[\w.-]+)$/.test(path)) return res.writeHead(404).end();
  try { const bytes=readFileSync(path); res.writeHead(200,{'Content-Type':content[extname(path)]}).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const root = 'http://127.0.0.1:' + server.address().port + '/typebeat-word-finder/';
const browser = await chromium.launch({channel:'chrome', headless:true});
const errors=[];
try {
  for (const offline of [false, true]) {
    const ctx = await browser.newContext({viewport:{width:1400,height:1200}});
    if (!offline) await ctx.grantPermissions(['clipboard-read','clipboard-write']);
    const page = await ctx.newPage();
    // Simulate incompatible unversioned assets in a mapper's old browser cache.
    if (!offline) await page.route(/\.(js|css)$/, route => route.abort());
    page.setDefaultTimeout(5500);
    page.on('pageerror', e => errors.push(e.message.slice(0,220)));
    page.on('response', r => { if(r.status()>=400 && !r.url().endsWith('favicon.ico')) errors.push(r.url().slice(0,130)); });
    // Observe signal strength from Chrome's own Web Audio graph before it reaches speakers.
    await page.addInitScript(() => {
      window.signal={peak:0,events:[]};
      const Native=window.AudioContext;
      window.AudioContext=class extends Native {
        createGain() {
          const node=super.createGain();
          const connect=node.connect.bind(node);
          node.connect = target => {
            if(target===this.destination){
              const tap=this.createAnalyser();
              tap.fftSize=4096;
              const samples=new Float32Array(tap.fftSize);
              connect(tap);
              const observe=()=>{
                tap.getFloatTimeDomainData(samples);
                for (const v of samples) window.signal.peak=Math.max(window.signal.peak, Math.abs(v));
                if (this.currentTime<6) requestAnimationFrame(observe);
              };
              observe();
            }
            return connect(target);
          };
          return node;
        }
        createOscillator() {
          const osc=super.createOscillator();
          const start=osc.start.bind(osc);
          osc.start=time=>{window.signal.events.push([osc.frequency.value,time]);start(time)};
          return osc;
        }
      };
    });
    const $=selector=>page.locator(selector);
    const click=async selector=>$(selector).click();
    const fill=async (selector,text)=>$(selector).fill(String(text));
    const matches=async()=>Number((await $('#count').textContent()).replaceAll(',',''));
    const read=async()=>{
      await click('#typeRhythm');
      const result=await $('#beatText').inputValue();
      await page.keyboard.press('Escape');
      return result;
    };
    const type=async value=>{
      await click('#typeRhythm');
      await fill('#beatText',value);
      await click('#beatsForm button');
    };
    const drag=async (target,start,end,shift=false)=>{
      const box=await $(target).boundingBox();
      const x=ratio=>box.x+ratio*box.width;
      const y=box.y+box.height/2;
      if(shift) await page.keyboard.down('Shift');
      await page.mouse.move(x(start),y);
      await page.mouse.down();
      await page.mouse.move(x(end),y,{steps:8});
      await page.mouse.up();
      if(shift) await page.keyboard.up('Shift');
    };
    await page.goto(offline?new URL('../build/word-finder.html',import.meta.url).href:root);
    await $('#startup').waitFor({state:'hidden'});
    assert.equal(await matches(),277);
    console.log('Chrome startup OK', offline?'offline':'Pages subdirectory');
    const tile=$('#grid .word').first();
    const scores=tile.locator('.scores');
    assert.ok(!await scores.isVisible());
    await tile.hover();
    assert.ok(await scores.isVisible());
    await page.mouse.move(1,1);
    await tile.locator('.letters').focus();
    assert.ok(await scores.isVisible());
    await click('#syllablesMode');
    await fill('#pattern','easd|asdf');
    await click('#hands');
    assert.equal(await matches(),41756);
    await fill('#minDifficulty','100');
    assert.equal(await matches(),0);
    assert.equal(await $('#easy').inputValue(),'100');
    await click('#anyDifficulty');
    await drag('#difficultyTrack',0.025,0.31);
    await drag('#difficultyTrack',0.975,0.54);
    const low=Number(await $('#minDifficulty').inputValue());
    const high=Number(await $('#maxDifficulty').inputValue());
    assert.ok(low>=27 && low<34 && high>49 && high<=56);
    const count=await matches();
    assert.ok(count>0 && count<41756);
    const visible=await $('#grid .scores').allTextContents();
    assert.ok(visible.every(s=>{const d=Number(s.split('Difficulty ')[1]);return d>=low && d<=high}));
    await click('#reset');
    await click('#clear');
    await type('1 1 1 1');
    assert.equal(await read(),'1 1 1 1');
    console.log('Difficulty range, exact limits, reset, hover/focus and direct entry OK');
    await drag('#notes',0.25,0.375);
    assert.equal(await read(),'1.5 0.5 1 1');
    await click('#undo');
    await click('#redo');
    assert.equal(await read(),'1.5 0.5 1 1');
    await drag('#notes',0.375,0.25,true);
    assert.equal(await read(),'1 r0.5 0.5 1 1');
    await $('#notes .pause').dblclick();
    assert.equal(await read(),'1.5 0.5 1 1');
    await $('#dividers .divider').first().dblclick();
    assert.equal(await read(),'2 1 1');
    await $('#notes .note').first().click();
    assert.equal(await read(),'1 1 1 1');
    const box=await $('#ruler').boundingBox();
    await page.mouse.click(box.x+box.width/8,box.y+8);
    await page.keyboard.press('d');
    assert.equal(await read(),'0.5 0.5 1 1 1');
    console.log('Native editor drag, pause, remove, click split, keyboard, history OK');
    await click('#sheetMusic');
    assert.equal(await $('#notes svg').count(),5);
    await $('#durations button').nth(1).click();
    await click('#writeNext');
    assert.equal(await read(),'0.5 0.5 1 1 1 0.5');
    await $('#durations button').nth(4).click();
    await $('#notes .note').first().click();
    await click('#writeRest');
    await click('#writeNext');
    assert.equal(await read(),'1.5 0.5 1 1 1 0.5 r1.5');
    await click('#nativeMode');
    assert.equal(await read(),'1.5 0.5 1 1 1 0.5 r1.5');
    await type('1 0.5 0.5 2');
    await $('#pattern').pressSequentially('f|j|f|j');
    assert.equal(await read(),'1 0.5 0.5 2');
    await click('#clear');
    await fill('#bpm','150');
    await click('#metronome');
    await click('#playRhythm');
    await page.waitForFunction(()=>window.signal.peak>0.01 && window.signal.events.filter(e=>e[0]===1350).length>=5);
    const {peak,events}=await page.evaluate(()=>window.signal);
    const clicks=events.filter(e=>e[0]===1350).map(e=>e[1]);
    assert.deepEqual(clicks.slice(0,5).map(t=>Math.round((t-clicks[0])*1000)),[0,400,600,800,1600]);
    assert.ok(events.some(e=>e[0]===580));
    await click('#metronome');
    await click('#playRhythm');
    assert.ok(!await $('#playhead').isVisible());
    console.log('Sheet notation, loop timing, metronome and nonzero audio signal OK. Peak',peak);
    await click('#quarters');
    await click('#clearRhythm');
    assert.equal(await read(),'4');
    await click('#undo');
    await $('#snap').selectOption('2');
    await click('#divide');
    assert.equal(await $('#dividers .divider').count(),4);
    await click('#merge');
    assert.equal(await $('#dividers .divider').count(),3);
    await click('#quarters');
    await fill('#pattern','easd|asdf');
    await click('#addNote');
    assert.ok(await $('#timingWarning').isVisible());
    assert.equal(await matches(),0);
    await click('#fitPattern');
    assert.ok(!await $('#timingWarning').isVisible());
    await click('#clear');
    await type('1 1 1 1');
    console.log('Pattern typing, reset, subdivision controls and count conflict recovery OK');
    await fill('#minLength',8);
    await fill('#maxLength',8);
    await fill('#fitValue',100);
    assert.ok(await matches()>0);
    assert.ok((await $('#grid .scores').allTextContents()).every(text=>text.startsWith('100% fit')));
    if(!offline){
      await click('#copyAll');
      const words=await page.evaluate(()=>navigator.clipboard.readText());
      assert.ok(words.split('\n').every(w=>w.split('|').length===4&&w.split('|').every(x=>x.length===2)));
      assert.ok(words.includes('ru|ta|ba|ga'));
    }
    await click('#clearFilters');
    await fill('#pattern','f|j|j');
    await click('#fingers');
    await click('#repeats');
    await click('#reset');
    await click('#grid .word:first-child .icon-only');
    await click('#shuffle');
    assert.ok(await $('#grid .word:first-child.saved').isVisible());
    await click('#more');
    await click('#openDict');
    await fill('#newWords','ru|ta|be|ga');
    await click('#add');
    await click('#collection .dismiss');
    await click('#clear');
    await type('1 1 1 1');
    await click('#prefer');
    assert.equal(await $('#grid .word:first-child').getAttribute('data-word'),'rutabega');
    for(const width of [320,390,768,1024,1360]){
      await page.setViewportSize({width,height:880});
      for(const mode of ['#nativeMode','#sheetMusic']){
        await click(mode);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+width);
      }
    }
    await page.reload();
    await $('#startup').waitFor({state:'hidden'});
    await click('#syllablesMode');
    assert.equal(await $('#sheetMusic').getAttribute('aria-pressed'),'true');
    await click('#lettersMode');
    assert.ok(!await $('#rhythm').isVisible());
    assert.deepEqual(errors,[]);
    console.log('Filters, favorites, custom dictionary, responsive layouts and reload OK');
    await ctx.close();
  }
} finally {
  if(errors.length) console.log('Page errors', errors);
  await browser.close();
  server.close();
}
