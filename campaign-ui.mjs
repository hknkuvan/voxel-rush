import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createGame} from './engine.js';
import {stage,clockText} from './campaign.js';

const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let now=0,frame;
    const epoch=Date.now();
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=f=>{frame=f;return 1};
    Date.now=()=>epoch+now;
    window.advance=(ms)=>frame(now+=ms);
  });
  const tick=ms=>page.evaluate(ms=>window.advance(ms),ms);
  const click=sel=>page.evaluate(s=>document.querySelector(s).click(),sel);
  const read=sel=>page.locator(sel).textContent();
  await page.goto(pathToFileURL('index.html').href);
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
  const first=await read('#timer b');
  assert.equal(first,clockText(stage(createGame()).limit));
  await tick(500000);assert.equal(first,await read('#timer b'));
  for(let i=4;i>=0;i--){
    await click('.hint');
    await tick(2000);
    const left=await read('#timer b');
    assert.notEqual(first,left);
    await click('#pause');await tick(5000);
    assert.equal(left,await read('#timer b'));
    await click('#go');await tick(101000);
    for(let j=0;j<3;j++)await tick(350);
    assert.equal(await read('#title'),'Süre Doldu!');
    assert.equal(await read('#hearts b'),String(i));
    if(i)await click('#go');
  }
  assert.equal(await page.locator('#go').isDisabled(),true);
  await click('#again');
  await click('.hint');await tick(200000);
  assert.equal(await read('#timer b'),'∞');assert.equal(await read('#hearts b'),'0');
  await page.reload();
  await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
  assert.equal(await read('#title'),'Kalplerin Bitti');
  await tick(1300000);await page.evaluate(()=>window.dispatchEvent(new Event('storage')));
  assert.equal(await read('#hearts b'),'1');assert.equal(await page.locator('#go').isEnabled(),true);
  await click('#go');
  for(const n of [11,12,19,20,24,25,30]){
    // Fixture: saved stars from previous levels. The full campaign has a
    // separate end-to-end test that earns those stars via the UI.
    await page.evaluate(n=>{
      localStorage.clear();
      localStorage.setItem('voxel-rush.progress.v1',JSON.stringify({stars:Array(n-1).fill(1)}));
    },n);
    await page.reload();
    await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
    await tick(10);
    assert.equal(await read('#level b'),String(n));
    for(const [id,at] of [['hammer',12],['rocket',20],['clock',25]]){
      assert.equal(await page.locator('#'+id).isEnabled(),n>=at);
      if(at!==n)continue;
      const before=stage(createGame(n-1)).limit;
      await click('#'+id);
      if(id!=='clock'){
        const box=await page.locator('#play').boundingBox();
        for(const dy of [.28,.23,.32,.2,.37]){
          if(await page.locator('#'+id).isDisabled())break;
          await page.touchscreen.tap(box.x+box.width*.5,box.y+box.height*dy);
        }
      }
      await tick(35);
      assert(await page.locator('#'+id).isDisabled(),id+' spent');
      if(id==='clock')assert.equal(await read('#timer b'),clockText(before+15));
      else assert.equal(parseInt(await read('#track span')),id==='hammer'?24:58);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Timer, pause, 5 losses, practice, offline recovery, milestone unlocks and power use passed.');
}finally{await browser.close()}
