import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff':'font/woff', '.txt':'text/plain' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/typebeat-word-finder\//, '') || 'index.html';
  if (!/^(index\.html|CREDITS\.txt|(?:data|fonts|css|js)\/[\w.-]+)$/.test(path)) return res.writeHead(404).end();
  try { const bytes=readFileSync(path); res.writeHead(200,{'Content-Type':types[extname(path)]}).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const root = 'http://127.0.0.1:' + server.address().port + '/typebeat-word-finder/';
const browser = await chromium.launch({channel:'chrome',headless:true});
const errors=[];
try {
  for (const offline of [false, true]) {
    const ctx=await browser.newContext({viewport:{width:1360,height:850}});
    await ctx.grantPermissions(['clipboard-read','clipboard-write']);
    const page=await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error=>errors.push(error.message.slice(0,180)));
    await page.addInitScript(()=>{
      localStorage.setItem('typebeat.word-lists.v2',JSON.stringify({
        favorites:['advocacy','napoleon','impurity','rutabaga','sibelius','risk','academic','apples','asap','extraordinarilylongexample'],
        custom:['ex|tra|ordinarilylong|example']
      }));
    });
    await page.goto(offline?pathToFileURL(resolve('build/word-finder.html')).href:root);
    await page.locator('#startup').waitFor({state:'hidden'});
    await page.evaluate(()=>document.fonts.ready);
    const tile=w=>page.locator('#grid [data-word="'+w+'"]');
    const check=async (w,expected)=>{
      const item=tile(w).locator('.letters');
      const parts=await item.locator('.syllable').allTextContents();
      assert.equal(parts.join('|'),expected.split('|').filter(Boolean).join('|'));
      assert.equal(await item.locator('.spelling').textContent(),w);
      const shapes=await item.locator('.syllable').evaluateAll(nodes=>nodes.map(node=>{
        const css=getComputedStyle(node,'::before');
        return [css.content,css.clipPath,parseFloat(css.width),parseFloat(css.height)];
      }));
      assert.equal(shapes[0][0],'none');
      for(const [content,shape,width,height] of shapes.slice(1)){
        assert.equal(content,'""');
        assert.ok(shape.startsWith('polygon(') && width>2 && height>width);
      }
      await item.click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
    };
    const checkStart=async()=>{
      assert.deepEqual(await page.locator('[aria-label="Match by"] button').allTextContents(),['Syllables','Letters']);
      assert.equal(await page.getAttribute('#syllablesMode','aria-pressed'),'true');
      assert.equal(await page.getAttribute('#lettersMode','aria-pressed'),'false');
      assert.equal(await page.inputValue('#pattern'),'');
      assert.ok(await page.locator('#rhythm').isVisible());
    };
    await checkStart();
    await page.click('#lettersMode');
    assert.equal(await page.inputValue('#pattern'),'fjfj');
    await page.reload();
    await page.locator('#startup').waitFor({state:'hidden'});
    await checkStart();

    const count=async()=>Number((await page.textContent('#count')).replaceAll(',',''));
    const full=await count();
    assert.ok(full>80000);
    assert.equal(await page.locator('#lengthFilter,#minLength,#maxLength').count(),0);
    assert.ok(await page.isVisible('#wpmFilter'));
    const wpmTrack=page.locator('#wpmTrack');
    assert.equal(await wpmTrack.locator('input[type=range]').count(),2);
    const input=async id=>Number(await page.inputValue('#'+id));
    const slide=async(from,to)=>{
      await wpmTrack.scrollIntoViewIfNeeded();
      const box=await wpmTrack.boundingBox();
      const x=p=>box.x+10+(box.width-20)*p;
      const y=box.y+box.height/2;
      await page.mouse.move(x(from),y);
      await page.mouse.down();
      await page.mouse.move(x(to),y,{steps:5});
      await page.mouse.up();
    };
    const readBoth=async()=>{
      const min=await input('lowWpm'),max=await input('highWpm');
      assert.equal(await input('minWpm'),min);
      assert.equal(await input('maxWpm'),max);
      return [min,max];
    };
    await slide(0,.10);
    await slide(1,.18);
    const [min,max]=await readBoth();
    assert.ok(Math.abs(min-40)<3&&Math.abs(max-72)<3,JSON.stringify([min,max]));
    const dragCount=await count();
    assert.ok(dragCount>0&&dragCount<full);
    if(!offline){
      console.log('BAR='+(await page.locator('.filters').screenshot({type:'png'})).toString('base64'));
    }
    await page.click('#clearFilters');
    await page.fill('#minWpm',String(min));
    await page.fill('#maxWpm',String(max));
    assert.equal(await count(),dragCount);
    await page.focus('#lowWpm');
    await page.keyboard.press('ArrowRight');
    await page.focus('#highWpm');
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual(await readBoth(),[min+1,max-1]);
    await page.fill('#maxWpm','918');
    await page.press('#maxWpm','Enter');
    assert.equal(await input('highWpm'),918);
    const highBox=await page.locator('#highWpm').boundingBox();
    const rail=await wpmTrack.boundingBox();
    assert.ok(Math.abs(highBox.x-rail.x-(rail.width-20)*.875)<1);
    await page.fill('#minWpm','48');
    await page.fill('#maxWpm','48');
    await slide(.125,.06);
    assert.ok(await input('minWpm')<48);
    assert.equal(await input('maxWpm'),48);
    await page.fill('#minWpm','48');
    await slide(.115,.26);
    assert.equal(await input('minWpm'),48);
    assert.ok(await input('maxWpm')>48);
    await page.fill('#maxWpm','');
    assert.equal(await input('highWpm'),1536);
    await page.fill('#minWpm','');
    assert.equal(await count(),full);
    console.log('WPM slider checks passed for two-way editing, keyboard steps, open ends, coincident thumbs and equal result counts');
    const setRhythm=async text=>{
      await page.click('#typeRhythm');
      await page.fill('#beatText',text);
      await page.locator('#beatsForm button[type=submit]').click();
    };
    const rate=async(word,value)=>{
      const card=tile(word);
      assert.equal(await card.locator('.word-pace').textContent(),value+' WPM');
      assert.ok((await card.locator('.letters').getAttribute('aria-label')).includes(value+' WPM'));
    };
    await rate('rutabaga',48);
    await tile('rutabaga').locator('.letters').focus();
    assert.ok(await tile('rutabaga').locator('.word-pace').isVisible());
    await page.fill('#maxWpm','47');
    assert.equal(await tile('rutabaga').count(),0);
    await page.fill('#maxWpm','48');
    await page.fill('#minWpm','48');
    const exact=await count();
    assert.ok(exact>0&&exact<full);
    await rate('rutabaga',48);
    await check('rutabaga','ru|ta|ba|ga');
    const visible=await page.locator('#grid .word-pace').allTextContents();
    assert.ok(visible.length>5&&visible.every(t=>t==='48 WPM'));
    await page.click('#copyAll');
    const words=await page.evaluate(()=>navigator.clipboard.readText());
    assert.ok(words.split('\n').every(text=>text.replaceAll('|','').length===8));
    await page.fill('#bpm','180');
    assert.equal(await tile('rutabaga').count(),0);
    await page.fill('#maxWpm','72');
    await rate('rutabaga',72);
    await page.fill('#minWpm','73');
    await page.press('#minWpm','Enter');
    assert.deepEqual(await readBoth(),[72,72]);
    await page.click('#clearFilters');
    for(const field of ['#minWpm','#maxWpm'])assert.equal(await page.inputValue(field),'');
    await page.fill('#bpm','120');
    await setRhythm('0.5 0.5 0.5 0.5');
    await rate('rutabaga',96);
    await page.click('#undo');
    await rate('rutabaga',48);
    await page.click('#redo');
    await rate('rutabaga',96);
    await setRhythm('1 r8 1 1 1 r8');
    await rate('rutabaga',32);
    assert.equal(await tile('rutabaga').locator('.rhythm-fit').textContent(),'100% fit');
    await page.click('#sheetMusic');
    await rate('rutabaga',32);
    await page.click('#nativeMode');
    await setRhythm('1 1 1 1');
    await page.fill('#maxWpm','0');
    assert.equal(await count(),0);
    await page.click('#lettersMode');
    assert.ok(!await page.isVisible('#wpmFilter'));
    await check('risk','risk');
    assert.equal(await page.locator('#grid .word-pace').count(),0);
    await page.click('#syllablesMode');
    assert.equal(await count(),0);
    await page.click('#clearFilters');
    assert.equal(await count(),full);
    await rate('rutabaga',48);
    console.log('WPM checks passed for '+(offline?'offline HTML':'project path')+' including BPM input, bounds, pauses, tooltips, copy all, mode switches, history and resets');
    await page.fill('#maxCommonness','0');
    assert.equal(await page.inputValue('#common'),'0');
    assert.ok(await count()>0 && await count()<full);
    const unknown=tile('extraordinarilylongexample');
    assert.equal(await unknown.locator('.frequency').textContent(),'Commonness 0% (unlisted)');
    await unknown.locator('.letters').focus();
    assert.ok(await unknown.locator('.frequency').isVisible());
    await page.click('#clearFilters');
    assert.equal(await count(),full);
    const track=page.locator('#commonnessTrack');
    await track.scrollIntoViewIfNeeded();
    const sweep=async(from,to)=>{
      const box=await track.boundingBox();
      const x=p=>box.x+10+(box.width-20)*p;
      await page.mouse.move(x(from),box.y+box.height/2);
      await page.mouse.down();
      await page.mouse.move(x(to),box.y+box.height/2,{steps:4});
      await page.mouse.up();
    };
    await sweep(0,.3);
    await sweep(1,.7);
    assert.equal(await page.inputValue('#minCommonness'),'30');
    assert.equal(await page.inputValue('#maxCommonness'),'70');
    const limited=await count();
    assert.ok(limited<full && limited>0);
    assert.equal(await unknown.count(),0);
    await page.click('#shuffle');
    for(const label of await page.locator('#grid .frequency').allTextContents()){
      const pct=parseInt(label.split(' ')[1]);
      assert.ok(pct>=30&&pct<=70,label);
    }
    await page.fill('#maxDifficulty','0');
    assert.equal(await count(),0);
    await page.click('#anyDifficulty');
    assert.equal(await count(),limited);
    await page.focus('#rare');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.inputValue('#minCommonness'),'31');
    await page.click('#reset');
    assert.equal(await count(),full);
    await page.click('#lettersMode');
    await page.fill('#pattern','the');
    await page.fill('#minCommonness','100');
    assert.equal(await tile('the').locator('.frequency').textContent(),'Commonness 100%');
    await page.click('#copyAll');
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'the');
    await page.click('#anyCommonness');
    assert.equal(await page.inputValue('#minCommonness'),'0');
    await page.fill('#pattern','fjfj');
    console.log('Chrome default mode, reload, score, bounds, drag, keyboard, shuffle, reset and copy checks passed');
    await check('risk','risk');
    await page.fill('#pattern','|ri||sk|');
    await check('risk','|ri||sk|');
    await page.click('#syllablesMode');
    await page.fill('#pattern','advocacy');
    if(await page.isChecked('#hands'))await page.locator('label:has(#hands)').click();
    for (const marked of ['ad|vo|ca|cy','na|po|le|on','im|pur|i|ty','ru|ta|ba|ga','si|be|li|us','ex|tra|ordinarilylong|example']) {
      await check(marked.replaceAll('|',''),marked);
    }
    console.log('Chrome copy and triangle checks passed for all examples in '+(offline?'offline':'Pages')+' build');
    await page.mouse.move(0,0);
    await page.fill('#pattern','si|bel|i|us');
    await check('sibelius','si|bel|i|us');
    await page.fill('#pattern','');
    await page.click('#typeRhythm');
    await page.fill('#beatText','1 1.5 0.5 1');
    await page.locator('#beatsForm button[type=submit]').click();
    await check('sibelius','si|bel|i|us');
    await page.click('#copyAll');
    const copied=await page.evaluate(()=>navigator.clipboard.readText());
    assert.ok(copied.includes('si|bel|i|us')&&copied.includes('si|be|li|us')&&copied.includes('ex|tra|ordinarilylong|example'));
    await page.click('#sheetMusic');
    assert.equal(await page.getAttribute('#sheetMusic','aria-pressed'),'true');
    await page.click('#nativeMode');
    await page.locator('label:has(#metronome)').click();
    await page.click('#playRhythm');
    await page.waitForFunction(()=>document.querySelector('#playRhythm span').textContent==='Stop');
    await page.click('#playRhythm');
    assert.equal(await page.textContent('#playRhythm span'),'Play loop');
    await check('sibelius','si|bel|i|us');
    await page.fill('#pattern','ad|vo|ca|cy');
    for(const width of [320,390,768,1360]){
      await page.setViewportSize({width,height:800});
      await page.mouse.move(0,0);
      await page.evaluate(()=>document.activeElement.blur());
      if(width===320&&!offline)console.log('NARROW='+(await page.locator('.filters').screenshot({type:'png'})).toString('base64'));
      const issues=await page.evaluate(()=>{
        let bad=[];
        const labels=Array.from(document.querySelectorAll('.wpm-scale span'),s=>{
          const r=document.createRange();r.selectNodeContents(s);return r.getBoundingClientRect();
        });
        if(labels.some((box,i)=>i>0 && labels[i-1].right>box.left))bad.push('speed labels overlap');
        const min=document.getElementById('minWpm').getBoundingClientRect();
        const max=document.getElementById('maxWpm').getBoundingClientRect();
        const rail=document.getElementById('wpmTrack').getBoundingClientRect();
        if(min.right>rail.left||max.left<rail.right)bad.push('speed fields overlap track');
        if(document.documentElement.scrollWidth>innerWidth+1)bad.push('page overflow');
        for(const e of document.querySelectorAll('#grid .word')){
          const {left,right,bottom}=e.getBoundingClientRect();
          const label=e.querySelector('.scores');
          label.style.display='block';
          const tipBox=label.getBoundingClientRect();
          if(tipBox.right>innerWidth+1 || tipBox.left<0) bad.push(e.dataset.word+' scores clipped');
          label.style.display='';
          const group=e.querySelectorAll('.syllable');
          for(const [idx,g] of Array.from(group).entries()){
            const r=g.getBoundingClientRect();
            if(r.left<left || r.right>right || r.bottom>bottom)bad.push(e.dataset.word+' out of card');
            if(idx){
              const css=getComputedStyle(g,'::before');
              const tip=r.top+parseFloat(css.top);
              if(tip+parseFloat(css.height)>=bottom || r.left-parseFloat(css.width)/2<=left)bad.push(e.dataset.word+' marker clipped');
            }
          }
        }
        return bad;
      });
      assert.deepEqual(issues,[],JSON.stringify({width,issues}));
    }
    console.log('Explicit and rhythm-selected splits, narrow screens and wrapping passed');
    assert.deepEqual(errors,[]);
    await ctx.close();
  }
} finally {
  if(errors.length) console.log('Page errors',errors);
  await browser.close();
  server.close();
}
