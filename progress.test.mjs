import test from 'node:test';
import assert from 'node:assert/strict';
import {today,profile,newRun} from './progress.js';

function mock(){
  const data=new Map();
  return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
}
test('late campaign rewards require 45 stars and all 30 completions respectively',()=>{
  const store=mock(),p=profile(30,store);
  for(let i=0;i<14;i++)p.win(i,0,3);
  assert.deepEqual(p.win(14,0,3),['Okyanus']);
  for(let i=15;i<29;i++)p.win(i,0,1);
  assert.deepEqual(p.win(29,0,1),['Güneş']);
  const restored=profile(30,store);
  assert.equal(restored.unlocked()[5],true);
  assert.equal(restored.total(),60);
});
test('local calendar day and repeatable daily reward',()=>{
  assert.equal(today(new Date(2026,1,9,23,59)),20260209);
  const store=mock(),p=profile(9,store);
  assert.deepEqual(p.win(8,20260101,2),['Şafak']);
  assert.deepEqual(p.win(8,20260101,1),[]);
  assert.equal(p.daily[20260101],2);
  assert.equal(p.total(),0);
  assert.equal(p.next(),0);
  assert.equal(profile(9,store).unlocked()[3],true);
});
test('campaign wins persist without duplicate stars and unlock skies only once',()=>{
  const store=mock(),p=profile(9,store);
  p.win(0,0,3);p.win(0,0,1);
  assert.equal(p.total(),3);
  assert.deepEqual(p.win(1,0,2),['Kutup']);
  p.prefs.sky=1;p.prefs.fast=true;p.save();
  const q=profile(9,store);
  assert.equal(q.prefs.sky,1);
  assert.equal(q.prefs.fast,true);
  assert.equal(q.next(),2);
  assert.deepEqual(q.win(1,0,3),[]);
  q.win(2,0,3);q.win(3,0,3);
  assert.deepEqual(q.win(4,0,3),['Nebula']);
});
test('storage restrictions never block play',()=>{
  const fail=()=>{throw Error('storage disabled')};
  const p=profile(9,{getItem:fail,setItem:fail});
  p.win(0,0,2);
  assert.equal(p.next(),1);
  assert.equal(p.saved,false);
});
test('only alternating exposed colors build the chain and milestones persist',()=>{
  const run=newRun();
  assert.equal(run.add(0,true),false);run.add(0,true);
  assert.equal(run.chain,1);run.add(3,false);assert.equal(run.chain,0);
  for(let i=1;i<=12;i++){
    assert.equal(run.add(i%2,true),i%3===0);
    assert.equal(run.rating,1+Math.floor(i/6));
  }
  run.add(3,false);assert.equal(run.record,12);assert.equal(run.rating,3);
});
test('a single active color continues the chain but locked selections never earn a bonus',()=>{
  for(let c=0;c<5;c++){
    const r=newRun();
    r.add(c,true,1);
    r.add(c,true,1);
    assert.equal(r.add((c+1)%5,false,1),false);
    assert.equal(r.chain,0);
    assert.equal(r.record,2);
    assert.equal(r.rating,1);
    for(let i=1;i<=6;i++)assert.equal(r.add(c,true,1),i%3===0);
    assert.equal(r.rating,2);
  }
});
