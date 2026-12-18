// Drive the standalone build using only its buttons, while advancing the
// animation clock in 60 ms increments. No direct access to simulation state.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {LEVEL_COUNT,createGame,createDailyGame} from './engine.js';
import {today} from './progress.js';
// Infer a safe order from the initial geometry only. Each peel removes all
// cells with an empty face, revealing the next set of candidate colors.
function colorOrder({blocks}){
  const order=new Set();
  const key=({x,y,z})=>x+64*y+4096*z;
  while(blocks.length){
    const grid=new Set(blocks.map(key));
    blocks=blocks.filter(b=>{
      if([1,-1,64,-64,4096,-4096].every(d=>grid.has(key(b)+d)))return true;
      order.add(b.color);return false;
    });
  }
  return Array.from(order,i=>['Pembe','Sarı','Turkuaz','Mor','Yeşil'][i]);
}
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:520,height:920}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let frame,now=0;
    window.requestAnimationFrame=f=>{frame=f;return 1};
    Object.defineProperty(performance,'now',{value:()=>now});
    window.tick=(frames)=>{
      now=Math.max(now,performance.now());
      for(let i=0;i<frames;i++)frame(now+=60);
    };
  });
  await page.goto(pathToFileURL('index.html').href);
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
  await page.evaluate(()=>document.querySelector('#speed').click());
  for(let level=1;level<=LEVEL_COUNT+1;level++){
    const daily=level>LEVEL_COUNT;
    if(daily){
      await page.evaluate(()=>{document.querySelector('#extras button:last-child').click();document.querySelector('#go').click()});
    }
    await page.evaluate(()=>window.tick(3));
    if(!daily)assert.equal(await page.locator('#level b').textContent(),String(level));
    const result=await page.evaluate((priority)=>{
      const all=Array.from(document.querySelectorAll('.hit'));
      function order(btn){return priority.indexOf(btn.getAttribute('aria-label').split(' ')[0])}
      all.sort((a,b)=>order(a)-order(b));
      for(let i=0;i<240&&document.querySelector('#overlay').hidden;i++){
        for(const b of all)if(!b.disabled){
          b.click();if(!b.disabled)break;
        }
        window.tick(10);
      }
      return [document.querySelector('#track span').textContent,document.querySelector('#title').textContent,all.filter(b=>!b.disabled).length];
    },colorOrder(daily?createDailyGame(today()):createGame(level-1)));
    console.log(level,...result);
    const [n,total]=result[0].split(' / ');
    assert.equal(n,total);assert.equal(result[2],0);
    assert.equal(result[1],daily?'Günlük Tamamlandı!':level===LEVEL_COUNT?'Tebrikler!':'Bölüm Tamamlandı!');
    await page.evaluate(()=>document.querySelector('#go').click());
    if(level===1){await page.reload();await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()})}
  }
  assert.equal(await page.locator('.levelBtn:enabled').count(),6);
  assert.equal(await page.locator('#pager span').textContent(),'25 – 30');
  assert.equal(await page.locator('#daily small').textContent(),'Tamamlandı');
  assert.equal(await page.locator('.theme').nth(3).isEnabled(),true);
  await page.evaluate(()=>document.querySelectorAll('.theme')[3].click());
  await page.reload();
  assert.equal(await page.locator('#game').getAttribute('data-sky'),'3');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}

