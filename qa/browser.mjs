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
    if(!offline){
      await page.evaluate(()=>document.activeElement.blur());
      await page.waitForTimeout(2050);
      const box=await tile('impurity').boundingBox();
      const view=await page.locator('#grid').boundingBox();
      await page.evaluate(()=>document.querySelector('#grid').scrollIntoView({block:'start'}));
      await page.waitForTimeout(300);
      const top=await page.locator('#grid').boundingBox();
      const shot=await page.screenshot({clip:{x:top.x,y:Math.max(top.y,0),width:Math.min(view.width,955),height:box.height},type:'png'});
      console.log('TILES='+shot.toString('base64'));
    }
    await page.fill('#pattern','si|bel|i|us');
    await check('sibelius','si|bel|i|us');
    await page.fill('#pattern','');
    await page.click('#typeRhythm');
    await page.fill('#beatText','1 1.5 0.5 1');
    await page.locator('#beatsForm button[type=submit]').click();
    await check('sibelius','si|bel|i|us');
    await page.fill('#pattern','ad|vo|ca|cy');
    for(const width of [320,390,768,1360]){
      await page.setViewportSize({width,height:800});
      const issues=await page.evaluate(()=>{
        let bad=[];
        if(document.documentElement.scrollWidth>innerWidth+1)bad.push('page overflow');
        for(const e of document.querySelectorAll('#grid .word')){
          const {left,right,bottom}=e.getBoundingClientRect();
          const edge=e.querySelector('.split-count, .icon-only').getBoundingClientRect().left;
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
