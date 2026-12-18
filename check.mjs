import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { createGame } from './engine.js';
const browser=await chromium.launch({args:['--allow-file-access-from-files']});
try{
  const g=createGame(0);
  for (const [width,height] of [[1366,880],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<500});
    const errors=[];
    page.on('pageerror',err=>errors.push(err));
    await page.goto(pathToFileURL('index.html').href);
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
    await page.waitForTimeout(230);
    await page.screenshot({path:'check-'+width+'.png'});
    assert.deepEqual(errors,[]);
    const control=page.locator('.hit');
    assert.equal(await control.count(),18);
    const i=g.reserve.findIndex(t=>t.color===1);
    await control.nth(i).click();
    await page.waitForTimeout(1000);
    await page.screenshot({path:'firing-'+width+'.png'});
    assert.deepEqual(errors,[]);
    const num=()=>page.locator('#track span').textContent();
    const progress=await num();
    console.log(width,progress);
    assert(parseInt(progress)>0);
    await page.locator('#pause').click();
    const paused=await num();
    await page.waitForTimeout(400);
    assert.equal(paused,await num());
    await page.locator('#again').click();
    assert.equal(parseInt(await num()),0);
    for(let i of g.reserve.flatMap((t,i)=>t.color>=3?[i]:[]).slice(0,5)){
      if(width<500)await control.nth(i).tap();else await control.nth(i).click();
    }
    await page.locator('#overlay').waitFor({state:'visible',timeout:3000});
    assert.equal(await page.locator('#title').textContent(),'Bant Kilitlendi!');
    await page.locator('#go').click();
    assert.equal(await page.locator('.hit:enabled').count(),14);
    const returned=g.reserve.flatMap((t,i)=>t.color>=3?[i]:[])[4];
    await control.nth(returned).click();
    await page.locator('#overlay').waitFor({state:'visible',timeout:3000});
    assert.equal(await page.locator('#go').textContent(),'Tekrar Dene');
    await page.locator('#go').click();
    assert.equal(await page.locator('.hit:enabled').count(),18);
    await page.locator('#map').click();
    assert.equal(await page.locator('.levelBtn:enabled').count(),1);
    await page.screenshot({path:'map-'+width+'.png'});
    await page.locator('#go').click();
    await page.locator('#daily').click();
    await page.locator('#go').click();
    assert.equal(await page.locator('#level span').textContent(),'GÜNLÜK');
    await page.locator('#speed').click();
    await page.reload();
    await page.evaluate(()=>{document.querySelector('#splash')?.click();document.querySelector('#playBtn')?.click()});
    assert.equal(await page.locator('#speed').textContent(),'2×');
    for(const color of [0,1,2])await control.nth(g.reserve.findIndex(t=>t.color===color)).click();
    assert(await page.locator('#game.turbo').count());
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close()}

