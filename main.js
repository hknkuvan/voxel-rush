import {createGame,createDailyGame,deploy,step,hasExposedMatch,exposedColors,rescue,LEVEL_COUNT,LEVEL_NAMES,isActiveBlock} from './engine.js';
import {profile,newRun,today} from './progress.js';
import {menus} from './menus.js';
import {createLives,createTimer} from './lives.js';
import {createAnalytics} from './analytics.js';
import {createMeta} from './meta.js';
import {createTournament,formatRemaining} from './tournament.js';
import {createTutorial} from './tutorial.js';
import {stage,tools,clockText,nearestBlock} from './campaign.js';
import {strike} from './powers.js';
import {camera,colors,drawBlocks} from './voxels.js';
import {drawBelt,onBelt,inTray,tray,tank} from './hardware.js';
import {starfield} from './space.js';

const $=sel=>document.querySelector(sel);
const root=$('#game'),board=$('#board'),play=$('#play'),ctx=play.getContext('2d');
const names=['Pembe','Sarı','Turkuaz','Mor','Yeşil'];
const buttons=[];
const clamp=t=>Math.min(1,Math.max(0,t));
const slotPosition=i=>onBelt(game.phase+i/game.belt.length);
let game,time,unit,centerY,extra=0,hover=-1,started,warning,endTime,lastProgress=-1;
let seed=0,run,rewards,boost=0,drag=null;
let timer,attempt,practice=false,aim='',used=new Set(),impact=null;
let winMeta=null,winLeague=null,lastChest=null,feedbackSent='';
let initialOuter=new Set(),lastChosenColor=-1,exposedMoves=0,dragDistance=0;
let coachFlashUntil=0,coachFlashText='',lastExposedCount=0;
let inHome=true,heroAngle=-.35,heroLevel=-1,heroGame=null,heroScale=12;
const heroCanvas=$('#heroCanvas'),heroCtx=heroCanvas.getContext('2d');
const lives=createLives();
const analytics=createAnalytics();
const meta=createMeta();
const league=createTournament();
const tutorial=createTutorial();
let lifeState=lives.read();
const boardHeight=980;
const player=profile(LEVEL_COUNT);
analytics.track('session_start',{unlockedLevel:player.next(),stars:player.total()});
function openChest(){
  const opened=meta.openChest({unlockedLevel:player.next()+1,livesCount:lifeState.count});
  if(!opened)return null;
  lastChest=opened;
  if(opened.trophies)league.award(opened.trophies);
  if(opened.heartGranted){lives.grant(opened.heartGranted);refreshLives()}
  analytics.track('chest_opened',{kind:opened.kind,cubes:opened.cubes,powerKey:opened.powerKey});
  burst({x:240,y:centerY},1,55,true);
  [523,659,784,1047].forEach((f,i)=>tone(f,f*1.08,.22,.06,i*.07,'triangle'));
  syncTools();menu.sync();
  return opened;
}
function upgradeBase(moduleId){
  const res=meta.upgrade(moduleId);
  if(!res?.ok)return res;
  league.award(res.trophyBonus);
  analytics.track('base_upgraded',{moduleId,tier:res.tier,cost:res.cost});
  [440,554,659].forEach((f,i)=>tone(f,f*1.05,.18,.05,i*.06));
  menu.sync();
  return res;
}
function claimLeague(){
  const reward=league.claimReward();
  if(!reward)return null;
  meta.addCubes(reward.cubes);
  if(reward.chest)meta.grantLeagueChest();
  analytics.track('league_reward_claimed',{rank:reward.rank,cubes:reward.cubes,promoted:reward.promoted});
  [523,659,784,1047].forEach((f,i)=>tone(f,f,.25,.06,i*.07,'triangle'));
  menu.sync();
  return reward;
}
function submitFeedback(rating,tags,label){
  feedbackSent=label||rating;
  analytics.recordFeedback({
    level:game.level,
    daily:Boolean(seed),
    rating,
    tags,
    context:{
      status:game.status,
      leftSec:Math.round(timer.remaining),
      hearts:lifeState.count,
      rescued:run.rescued,
      powersUsed:used.size,
    },
  });
}
const menu=menus(player,{
  reset,recover,toggleSound,openChest,upgradeBase,claimLeague,submitFeedback,home:showHome,
  exportAnalytics:()=>analytics.exportReport({
    unlockedLevel:player.next()+1,
    totalStars:player.total(),
    basePercent:meta.read().basePercent,
    league:league.read().league.name,
  }),
  resume:()=>{last=performance.now();syncHome()},
  state:()=>({
    game,run,seed,started,rewards,practice,lifeState,timer,inHome,
    meta:meta.read(),league:league.read(),analytics:analytics.summary(),
    winMeta,winLeague,lastChest,feedbackSent,
  }),
});
let last=performance.now(),shotList=[],particles=[],animations=new Map();
let audio;
function tone(freq,end,duration,gain=.04,delay=0,type='sine'){
  if(!audio||!player.prefs.sound)return;
  const now=audio.currentTime+delay,o=audio.createOscillator(),v=audio.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(end,now+duration);
  v.gain.setValueAtTime(.0001,now);v.gain.exponentialRampToValueAtTime(gain,now+.006);v.gain.exponentialRampToValueAtTime(.0001,now+duration);
  o.connect(v).connect(audio.destination);o.start(now);o.stop(now+duration);
}
root.addEventListener('pointerdown',()=>{
  if(!window.AudioContext)return;
  audio??=new AudioContext();
  if(audio.state==='suspended')audio.resume().catch(()=>{});
});
function readSafeArea(){
  const p=getComputedStyle($('#safeProbe'));
  const n=window.__SAFE_AREA__||{};
  const top=Math.max(parseFloat(p.paddingTop)||0,Number(n.top)||0);
  const bottom=Math.max(parseFloat(p.paddingBottom)||0,Number(n.bottom)||0);
  const left=Math.max(parseFloat(p.paddingLeft)||0,Number(n.left)||0);
  const right=Math.max(parseFloat(p.paddingRight)||0,Number(n.right)||0);
  root.style.setProperty('--sat',top+'px');
  root.style.setProperty('--sab',bottom+'px');
  root.style.setProperty('--sal',left+'px');
  root.style.setProperty('--sar',right+'px');
  return {top,bottom,left,right};
}
window.__setSafeArea=()=>{fit()};
function fit(){
  const w=root.clientWidth,h=root.clientHeight;
  const safe=readSafeArea();
  const availW=Math.max(240,w-safe.left-safe.right);
  const availH=Math.max(420,h-safe.top-safe.bottom);
  const scale=Math.min(availW/480,availH/boardHeight);
  const density=Math.min(3,Math.max(1,scale*devicePixelRatio*1.25));
  const small=availW<Math.max(760,scale*900);
  root.classList.toggle('small',small);
  extra=Math.max(0,Math.min(130,availH/scale-boardHeight));
  const totalH=boardHeight+extra;
  const scaledW=480*scale,scaledH=totalH*scale;
  const boardTop=safe.top+(availH-scaledH)*.5;
  const boardLeft=safe.left+(availW-scaledW)*.5;
  board.style.height=totalH+'px';
  board.style.top=(boardTop+scaledH*.5)+'px';
  board.style.left=(boardLeft+scaledW*.5)+'px';
  play.style.height=totalH+'px';
  $('#tip').style.top=(597+extra)+'px';
  $('#combo').style.top=(597+extra)+'px';
  $('#coach').style.top=(599+extra)+'px';
  $('#gestureCue').style.top=(398+extra*.9)+'px';
  buttons.forEach((b,i)=>b.style.top=(inTray(i).y-37+extra)+'px');
  $('#header').style.top=boardTop+'px';
  if(small){
    $('#header').style.left=boardLeft+'px';
    $('#header').style.right='auto';
    $('#header').style.width=scaledW+'px';
  }else{
    $('#header').style.left=safe.left+'px';
    $('#header').style.right=safe.right+'px';
    $('#header').style.width='';
  }
  root.style.setProperty('--scale',scale);
  play.width=Math.round(480*density);play.height=Math.round(totalH*density);ctx.setTransform(play.width/480,0,0,play.height/totalH,0,0);
  starfield($('#space'),w,h,Math.min(2,devicePixelRatio));
  if(game){fitStructure();paint()}
}
function syncHome(){
  const nextLv=player.next();
  if(heroLevel!==nextLv){
    heroLevel=nextLv;
    heroGame=createGame(nextLv);
    const radius=b=>Math.hypot(Math.abs(b.x)+.5,Math.abs(b.z)+.5);
    const height=sign=>Math.max(...heroGame.blocks.map(b=>(sign*b.y+.5)*.951+radius(b)*.309));
    heroScale=Math.min(122/Math.max(...heroGame.blocks.map(radius)),176/(height(1)+height(-1)));
  }
  const m=meta.read(),lg=league.read(),cfg=stage(heroGame);
  $('#homeHearts b').textContent=lifeState.count;
  $('#homeHearts small').textContent=lifeState.nextMs?clockText(lifeState.nextMs/1000):'TAM';
  $('#homeCubes b').textContent=m.cubes;
  $('#homeStars b').textContent=player.total()+'/'+3*LEVEL_COUNT;
  $('#homeAudio').textContent=player.prefs.sound?'🔊':'🔇';
  $('#homeAudio').setAttribute('aria-label',player.prefs.sound?'Sesi kapat':'Sesi aç');
  $('#homeChest').classList.toggle('ready',m.pendingCount>0);
  $('#homeChest b').textContent=m.pendingCount?'AÇ!':m.chestProgress+'/'+m.chestStep;
  $('#homeChest .badge').hidden=!m.pendingCount;
  $('#homeChest .badge').textContent=m.pendingCount;
  $('#homeDaily small').textContent=player.daily[today()]?'Tamam ✓':'Yeni';
  $('#homeLeague b').textContent='#'+lg.rank;
  $('#homeLeague small').textContent=formatRemaining(lg.remainingMs);
  $('#homeLeague .badge').hidden=!lg.pendingReward;
  $('#homeLeague .badge').textContent='!';
  $('#navBase .badge').hidden=!m.pendingCount;
  $('#navBase .badge').textContent=m.pendingCount;
  $('#navLeague .badge').hidden=!lg.pendingReward;
  $('#navLeague .badge').textContent='!';
  $('#homeMeta b').textContent='BÖLÜM '+(nextLv+1)+' · '+LEVEL_NAMES[nextLv];
  $('#homeMeta small').textContent=cfg.label+' · '+heroGame.belt.length+' yuva · Üs %'+m.basePercent;
  $('#playBtn span').textContent='BÖLÜM '+(nextLv+1);
}
function paintHero(){
  if(!heroGame)return;
  const c=heroCtx;
  c.clearRect(0,0,heroCanvas.width,heroCanvas.height);
  c.save();
  c.translate(-80,0);
  const view=camera(heroAngle,heroScale,124+Math.sin(heroAngle*2.4)*5);
  drawBlocks(c,heroGame.blocks,heroAngle,heroScale,view);
  c.restore();
}
function showHome(){
  inHome=true;
  root.classList.add('onHome');
  menu.close();
  $('#home').hidden=false;
  $('#home').classList.remove('inGame');
  $('#board').inert=$('#header').inert=true;
  syncHome();paintHero();
}
function enterGame(level=player.next(),day=0,training=false){
  inHome=false;
  root.classList.remove('onHome');
  $('#home').hidden=true;
  $('#home').classList.add('inGame');
  $('#board').inert=$('#header').inert=false;
  reset(level,day,training);
  tone(440,880,.16,.06);
}
let modelBounds;
function fitStructure(){
  const {top,bottom,radius}=modelBounds;
  unit=Math.min(204/radius,(278+extra)/(top+bottom));
  centerY=264-extra*.5+(top-bottom)*unit*.5;
}
function tip(text='',warn=false){
  $('#combo').hidden=true;
  if(warn&&text)$('#coach').hidden=true;
  $('#tip').hidden=!text;$('#tip span').textContent=text;$('#tip').classList.toggle('warn',warn);
  $('#tip svg').style.display=warn?'none':'';
}
function advise(){
  if(game.status!=='playing'||warning)return;
  if(!$('#coach').hidden){$('#tip').hidden=true;$('#combo').hidden=true;return}
  if(aim){tip(tools.find(t=>t.key===aim).hint);return}
  if(!started){
    const newTool=tools.find(t=>t.at===game.level+1);
    if(practice)tip('Antrenman • Süre yok, yıldız kazanılmaz.');
    else if(!lifeState.count)tip('Kalp bekleniyor. Antrenman için dokun.');
    else if(!seed&&newTool)tip(newTool.name+' açıldı! Her turda bir kez kullan.');
    else if(seed||game.level>=3)tip(stage(game,seed).label+' • '+game.belt.length+' yuva. Dış katmandan bir renk seç!');
    else if(!game.level)tip('Bir renk seç. Süre ilk hamlede başlar.');
    else tip('Farklı renkleri art arda seç ve turbo kazan!');
  }else if(!game.reserve.some(Boolean))tip('Son atışlar hızlandı!',true);
  else if(!game.belt.some(Boolean))tip('Devam etmek için bir top seç.');
  else if(!hasExposedMatch(game))tip('Bu renkler henüz kapalı. Dışarıdaki renkleri seç.',true);
  else if(!game.belt.includes(null)&&!boost)tip('Yapıyı sürükleyerek çevirebilirsin.');
  else if(!run.chain)tip('Seri için açık bir renk seç.');
  else {
    $('#tip').hidden=true;
    const combo=$('#combo');
    combo.hidden=false;
    combo.classList.toggle('hot',boost>0);
    const chainText='Seri ×'+run.chain;
    if($('#combo b').textContent!==chainText)$('#combo b').textContent=chainText;
    const hint=boost?'TURBO  ⚡':run.chain===1?'Açık başka bir renk seç':(3-run.chain%3)+' doğru seçimle turbo';
    if($('#combo span').textContent!==hint)$('#combo span').textContent=hint;
  }
}
function finishLesson(id,message){
  if(!tutorial.complete(id))return;
  coachFlashText=message;
  coachFlashUntil=time+2.2;
  tone(587,880,.16,.045);
  syncCoach();
}
function syncCoach(){
  document.querySelectorAll('.coachPulse').forEach(el=>el.classList.remove('coachPulse'));
  const coach=$('#coach'),gesture=$('#gestureCue');
  if(!game||game.status!=='playing'){
    coach.hidden=true;gesture.hidden=true;return;
  }
  const available=exposedColors(game);
  const guide=tutorial.activeGuide({
    level:game.level,
    seed,
    practice,
    status:game.status,
    started,
    aim,
    exposed:available,
    initialOuter,
    lastColor:lastChosenColor,
    reserve:game.reserve,
    usedPowers:used,
    unlockedLevel:player.next()+1,
  });
  const firstFallback=!started&&!seed&&!game.level&&!player.stars[0];
  const fallbackIdx=firstFallback?game.reserve.findIndex(t=>t&&t.color===0):-1;
  const hiIdx=guide&&guide.highlightTurretIndex>=0?guide.highlightTurretIndex:fallbackIdx;
  buttons.forEach((b,i)=>b.classList.toggle('hint',i===hiIdx&&Boolean(game.reserve[i])));
  if(coachFlashUntil>time&&coachFlashText){
    coach.hidden=false;
    coach.classList.add('done');
    coach.querySelector('b').textContent='✓';
    coach.querySelector('span').textContent=coachFlashText;
    $('#tip').hidden=true;$('#combo').hidden=true;
    gesture.hidden=true;
    return;
  }
  coach.classList.remove('done');
  if(!guide||warning){
    coach.hidden=true;gesture.hidden=true;
    if(!warning)advise();
    return;
  }
  coach.hidden=false;
  $('#tip').hidden=true;$('#combo').hidden=true;
  coach.querySelector('b').textContent=guide.badge;
  coach.querySelector('span').textContent=guide.text;
  if(guide.highlightSelector){
    const el=$(guide.highlightSelector);
    if(el&&!el.disabled)el.classList.add('coachPulse');
  }
  if(guide.showDragCue){
    gesture.hidden=false;gesture.className='drag';
    gesture.querySelector('i').textContent='↔';
    gesture.querySelector('span').textContent='Yapıyı sürükle';
  }else if(guide.showTargetCue){
    gesture.hidden=false;gesture.className='target';
    gesture.querySelector('i').textContent='🎯';
    gesture.querySelector('span').textContent='Açık bir bloğa dokun';
  }else gesture.hidden=true;
}
function reset(level,day=0,training=false){
  if(inHome){
    inHome=false;
    root.classList.remove('onHome');
    $('#home').hidden=true;
    $('#home').classList.add('inGame');
    $('#board').inert=$('#header').inert=false;
  }
  if(game&&started&&!practice&&game.status==='playing'){
    analytics.track('level_abandon',{level:game.level,daily:Boolean(seed),leftSec:Math.round(timer.remaining)});
  }
  seed=day;run=newRun();rewards=[];boost=0;drag=null;
  winMeta=null;winLeague=null;feedbackSent='';
  lastChosenColor=-1;exposedMoves=0;dragDistance=0;coachFlashUntil=0;coachFlashText='';
  practice=training;used.clear();aim='';impact=null;
  root.classList.remove('turbo','aim');
  game=seed?createDailyGame(seed):createGame(level);
  initialOuter=exposedColors(game);lastExposedCount=initialOuter.size;
  attempt=Date.now()+'-'+Math.random().toString(36).slice(2);
  timer=createTimer(stage(game,seed).limit);
  const radius=b=>Math.hypot(Math.abs(b.x)+.5,Math.abs(b.z)+.5);
  const height=sign=>Math.max(...game.blocks.map(b=>(sign*b.y+.5)*.951+radius(b)*.309));
  modelBounds={top:height(1),bottom:height(-1),radius:Math.max(...game.blocks.map(radius))};
  fitStructure();
  time=warning=0;endTime=Infinity;started=false;hover=-1;
  lastProgress=-1;shotList=[];particles=[];animations.clear();
  $('#level span').textContent=practice?'ANTRENMAN':seed?'GÜNLÜK':'BÖLÜM';
  $('#level b').textContent=seed||practice?'':level+1;
  game.reserve.forEach((t,i)=>{
    buttons[i].disabled=false;buttons[i].setAttribute('aria-label',names[t.color]+' top, '+t.ammo+' mermi');
  });
  menu.close();menu.sync();refreshLives();syncTools();advise();syncCoach();syncHome();paint();
  if(!inHome&&!lifeState.count&&!practice)menu.show('lives');
}
function choose(i){
  if(menu.active||game.status!=='playing'||!game.reserve[i])return;
  if(aim){setAim('');return}
  if(!canStart())return;
  const color=game.reserve[i].color;
  const available=exposedColors(game);
  const exposed=available.has(color);
  const slot=deploy(game,i);
  if(slot===-1){
    warning=time+1.25;tip('Bant dolu! Yapıyı sürükleyerek çevir.',true);tone(155,85,.19);return;
  }
  animations.set(game.belt[slot].id,{start:time,from:inTray(i),fired:-1,aim:0});
  const prevColor=lastChosenColor;
  begin();
  const hitTurbo=run.add(color,exposed,available.size);
  if(hitTurbo){
    boost=3;root.classList.add('turbo');
    burst({x:240,y:510},color,18);
    [523,660,784].forEach((n,i)=>tone(n,n*1.1,.18,.055,i*.07));
  }
  if(exposed){
    exposedMoves++;
    lastChosenColor=color;
    if(!seed&&!practice){
      if(game.level===0){
        if(!tutorial.isDone('l1_first'))tutorial.complete('l1_first');
        else if(prevColor>=0&&color!==prevColor&&!tutorial.isDone('l1_combo'))finishLesson('l1_combo','Harika! 3 farklı açık renk TURBO açar.');
        if(!initialOuter.has(color)&&!tutorial.isDone('l1_inner'))finishLesson('l1_inner','Süper! Açılan iç renkler artık kırılıyor.');
      }else if(game.level===2&&hitTurbo&&!tutorial.isDone('l3_speed')){
        finishLesson('l3_speed','Süper tempo! 2× hız ve turbo hazır.');
      }else if(game.level===3&&exposedMoves>=2&&!tutorial.isDone('l4_belt4')){
        finishLesson('l4_belt4','Güzel! Bandı açık renklerle rahat tut.');
      }else if(game.level===7&&exposedMoves>=2&&!tutorial.isDone('l8_belt3')){
        finishLesson('l8_belt3','Harika! 3 yuvayı verimli kullanıyorsun.');
      }
    }
  }
  buttons[i].disabled=true;hover=-1;warning=0;advise();syncCoach();
  if(!exposed&&game.status==='playing'){
    warning=time+1.6;tip('Bu renk henüz kapalı. Önce önündeki blokları kır.',true);
  }
  if(run.chain&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    $('#combo b').animate?.([{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:230,easing:'ease-out'});
  }
  tone(275+run.chain*22,730+run.chain*35,.13,.08);
}
for(let i=0;i<18;i++){
  const b=document.createElement('button'),{x,y}=inTray(i);
  b.className='hit';b.style.cssText='left:'+(x-36)+'px;top:'+(y-37)+'px;width:72px;height:74px';
  b.addEventListener('click',()=>choose(i));
  b.onpointerenter=e=>{if(e.pointerType==='mouse')hover=i};
  b.onpointerleave=()=>{if(hover===i)hover=-1};
  buttons.push(b);board.appendChild(b);
}
function refreshLives(){
  lifeState=lives.read();
  $('#hearts b').textContent=lifeState.count;
  $('#hearts').classList.toggle('cooling',!!lifeState.nextMs);
  $('#hearts small').textContent=lifeState.nextMs?clockText(lifeState.nextMs/1000):'TAM';
  $('#hearts').setAttribute('aria-label',lifeState.count+' kalp. Kalp bilgisi');
  menu.refresh();syncHome();
}
function canStart(){
  if(!started&&!practice){
    refreshLives();
    if(!lifeState.count){menu.show('lives');return false}
  }
  return true;
}
function begin(){
  if(started)return;
  started=true;last=performance.now();
  buttons.forEach(b=>b.classList.remove('hint'));
  if(!practice)analytics.track('level_start',{level:game.level,daily:Boolean(seed),belt:game.belt.length,total:game.total});
}
function syncTools(){
  const bonus=meta.read().bonusPowers;
  for(const tool of tools){
    const btn=$('#'+tool.key);
    const locked=player.next()+1<tool.at;
    const spent=used.has(tool.key);
    const stock=bonus[tool.key]||0;
    const freeAvailable=!locked&&!spent;
    const canUse=freeAvailable||stock>0;
    const text=aim===tool.key?'Vazgeç':freeAvailable?(stock?(tool.key==='clock'?'+15 sn +'+stock:'1+'+stock):(tool.key==='clock'?'+15 sn':'1 hak')):stock?'+'+stock+' stok':locked?tool.at+'. bölüm':'Kullanıldı';
    btn.disabled=!canUse||(practice&&tool.key==='clock')||game.status!=='playing';
    btn.querySelector('small').textContent=practice&&canUse&&tool.key==='clock'?'Süresiz':text;
    btn.title=locked&&!stock?tool.at+'. bölümde açılır':tool.hint;
    btn.setAttribute('aria-pressed',aim===tool.key);
  }
}
function consumeTool(key){
  const tool=tools.find(t=>t.key===key);
  const locked=player.next()+1<tool.at;
  if(!locked&&!used.has(key))used.add(key);
  else meta.spendBonusPower(key);
  if(!practice)analytics.track('power_used',{level:game.level,daily:Boolean(seed),key});
  if(!seed&&!practice){
    if(key==='hammer'&&game.level===11)finishLesson('l12_hammer','Çekiç tamam! Her turda 1 hak.');
    if(key==='rocket'&&game.level===19)finishLesson('l20_rocket','Roket tam isabet! Her turda 1 hak.');
    if(key==='clock'&&game.level===24)finishLesson('l25_clock','Süper! +15 saniye eklendi.');
  }
  menu.sync();
}
function setAim(key){
  aim=key;warning=0;drag=null;
  root.classList.toggle('aim',!!aim);syncTools();advise();syncCoach();
}
for(const {key} of tools){
  $('#'+key).onclick=()=>{
    if(menu.active||game.status!=='playing'||!canStart())return;
    if(key==='clock'){
      begin();timer.add(15);consumeTool(key);setAim('');
      warning=time+1.35;tip('Ek Süre: +15 saniye',true);tone(440,960,.32);
    }else setAim(key===aim?'':key);
  };
}
function hitTarget(x,y){
  const view=getView();
  const target=nearestBlock(game.blocks,view,unit,x,y);
  if(!target||!canStart())return;
  if(!isActiveBlock(game,target)){
    warning=time+1.25;tip('Açık bir bloğa dokun.',true);return;
  }
  const hit=strike(game,aim,target);
  if(!hit.length)return;
  begin();consumeTool(aim);
  impact={...view(target),kind:aim,start:time};
  for(const b of hit)burst(view(b),b.color,3);
  tone(aim==='hammer'?225:730,52,.4,.12,0,'triangle');
  game.reserve.forEach((t,i)=>{
    buttons[i].disabled=!t;
    if(t)buttons[i].setAttribute('aria-label',names[t.color]+' top, '+t.ammo+' mermi');
  });
  for(const id of animations.keys())if(!game.belt.some(t=>t?.id===id))animations.delete(id);
  setAim('');
  warning=time+1.1;tip(hit.length+' blok temizlendi!',true);
}
function recover(){
  if(run.rescued)return;
  const i=rescue(game);
  if(i<0)return;
  run.rescued=true;
  if(!practice)analytics.track('rescue_used',{level:game.level,daily:Boolean(seed)});
  const t=game.reserve[i];
  buttons[i].disabled=false;
  buttons[i].setAttribute('aria-label',names[t.color]+' top, '+t.ammo+' mermi');
  animations.delete(t.id);endTime=Infinity;warning=0;boost=0;
  root.classList.remove('turbo');
  burst(inTray(i),t.color,10);menu.close();advise();paint();
}
function preferences(){
  const {sound,fast}=player.prefs;
  $('#audio').setAttribute('aria-label',sound?'Sesi kapat':'Sesi aç');
  $('#waves').setAttribute('d',sound?'M15 8q4 4 0 8m3-11q7 7 0 14':'M16 9l6 6m0-6-6 6');
  $('#speed').textContent=fast?'2×':'1×';$('#speed').classList.toggle('fast',fast);
  $('#speed').setAttribute('aria-pressed',fast);
}
function toggleSound(){
  player.prefs.sound=!player.prefs.sound;player.save();preferences();syncHome();tone(550,760,.12);
}
$('#audio').onclick=toggleSound;
$('#homeAudio').onclick=toggleSound;
$('#playBtn').onclick=()=>enterGame(player.next());
$('#homeHearts').onclick=()=>menu.show('lives');
$('#homeCubes').onclick=()=>menu.show('base');
$('#homeStars').onclick=()=>menu.show('map');
$('#homeChest').onclick=()=>{
  if(meta.read().pendingCount>0){if(openChest())menu.show('chest')}
  else menu.show('base');
};
$('#homeDaily').onclick=()=>menu.show('daily');
$('#homeLeague').onclick=()=>menu.show('league');
$('#navMap').onclick=()=>menu.show('map');
$('#navBase').onclick=()=>menu.show('base');
$('#navLeague').onclick=()=>menu.show('league');
$('#navAnalytics').onclick=()=>menu.show('analytics');
$('#hearts').onclick=()=>{if(game.status==='playing')menu.show('lives')};
$('#speed').onclick=()=>{
  player.prefs.fast=!player.prefs.fast;player.save();preferences();tone(340,660,.12);
  if(!seed&&!practice&&game.level===2)finishLesson('l3_speed','Süper tempo! 2× hız ve turbo hazır.');
  if(!aim&&!practice&&game.status==='playing'){
    warning=time+(player.prefs.fast&&started?4:2);
    tip(player.prefs.fast?'Oyun ve sayaç 2× hızda.':'Oyun ve sayaç normal hızda.',true);
  }
};
play.addEventListener('pointerdown',e=>{
  const box=play.getBoundingClientRect();
  const y=(e.clientY-box.top)*(boardHeight+extra)/box.height;
  if(y<96||y>420+extra||game.status!=='playing'||!e.isPrimary)return;
  if(aim){hitTarget((e.clientX-box.left)*480/box.width,y-extra);return}
  drag={id:e.pointerId,x:e.clientX,width:box.width};play.setPointerCapture(e.pointerId);
});
play.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId||menu.active||game.status!=='playing')return;
  const dx=e.clientX-drag.x;
  game.angle+=dx*Math.PI*1.5/drag.width;
  dragDistance+=Math.abs(dx);
  drag.x=e.clientX;
  if(!seed&&!practice&&game.level===1&&dragDistance>=24&&!tutorial.isDone('l2_rotate')){
    finishLesson('l2_rotate','Süper! Artık her açıyı görebilirsin.');
  }
});
play.addEventListener('lostpointercapture',()=>drag=null);
document.addEventListener('visibilitychange',()=>{
  last=performance.now();
  if(document.hidden&&started&&!menu.active&&game.status==='playing')menu.show('paused');
  if(!document.hidden){refreshLives();menu.sync()}
});
function burst({x,y},color,n,win=false){
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2,v=(win?450:135)*(.35+Math.random());
    particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-70,size:3+Math.random()*6,
      birth:time,life:(win?1.2:.32)+Math.random()*.18,ink:win?colors[i%5]:i%4?colors[color]:'#fff'});
  }
}
const flight=.144;
function getView(){return camera(game.angle,unit,centerY+Math.sin(time*2.15)*4)}
function update(dt){
  time+=dt;
  if(warning&&time>=warning){warning=0;advise();syncCoach()}
  if(coachFlashUntil&&time>=coachFlashUntil){coachFlashUntil=0;coachFlashText='';syncCoach()}
  if(endTime===Infinity){
    const shots=step(game,dt),view=getView();
    for(const {slot,turret,block} of shots){
      const source=slotPosition(slot),goal=view(block),anim=animations.get(turret.id);
      anim.fired=time;anim.aim=Math.atan2(goal.x-source.x,source.y-goal.y);
      shotList.push({block,from:{x:source.x+Math.sin(anim.aim)*24,y:source.y-Math.cos(anim.aim)*24},start:time});
      tone(620+block.color*84,210,.096,.024);
      if(!turret.ammo){burst(source,block.color,13);tone(660,1220,.18,.042)}
    }
    if(shots.length){
      if(game.belt.includes(null))warning=0;
      advise();
      const nowOpen=exposedColors(game).size;
      if(nowOpen!==lastExposedCount){lastExposedCount=nowOpen;syncCoach()}
    }
    if(game.status!=='playing'){
      endTime=time;tip();syncCoach();
      const won=game.status==='won';
      boost=0;root.classList.remove('turbo');
      if(won&&!practice){
        const cfg=stage(game,seed);
        const clearSec=Math.max(0,Math.round(cfg.limit-timer.remaining));
        const leftSec=Math.max(0,Math.round(timer.remaining));
        rewards=player.win(game.level,seed,run.rating);
        winMeta=meta.recordWin({blocks:game.total,rating:run.rating,daily:Boolean(seed),totalStars:player.total()});
        const trophies=12+run.rating*6+(seed?20:0)+(['Zirve','Final'].includes(cfg.label)?12:0)+Math.min(10,Math.floor(run.record/3)*2);
        winLeague=league.award(trophies);
        analytics.track('level_win',{level:game.level,daily:Boolean(seed),rating:run.rating,clearSec,leftSec,blocks:game.total,record:run.record,rescued:run.rescued});
        menu.sync();
      }else if(!won&&!practice){
        analytics.track('level_fail',{level:game.level,daily:Boolean(seed),reason:game.status,leftSec:Math.round(timer.remaining),blocks:game.total-game.blocks.length});
      }
      if(game.status==='timeout'){
        lives.lose(attempt);refreshLives();
        if(!practice)analytics.track('heart_lost',{level:game.level,daily:Boolean(seed),remaining:lifeState.count});
      }
      aim='';root.classList.remove('aim');syncTools();
      if(won)burst({x:240,y:centerY},0,110,true);
      (won?[523,659,784,1047]:[294,220,147]).forEach((f,i)=>tone(f,f,.35,.075,i*.11+.16,'triangle'));
    }
  }
  shotList=shotList.filter(s=>{
    if(time-s.start<flight)return true;
    burst(getView()(s.block),s.block.color,8);
    tone(330+40*s.block.color,80,.081,.024,0,'triangle');return false;
  });
  particles=particles.filter(p=>time-p.birth<p.life);
  if(time-endTime>(game.status==='won'?1.24:.69))menu.show(game.status);
}
function effects(c,view){
  c.save();c.lineCap='round';
  if(impact){
    const k=(time-impact.start)/.52;
    if(k>=1)impact=null;
    else{
      c.save();c.globalAlpha=1-k;c.lineWidth=9*(1-k);
      c.shadowBlur=16;c.shadowColor='#ffd62e';c.strokeStyle='#fff1b8';
      c.beginPath();
      if(impact.kind==='hammer')c.arc(impact.x,impact.y,unit*(.4+4*k),0,2*Math.PI);
      else{c.moveTo(impact.x-480*k,impact.y);c.lineTo(impact.x+480*k,impact.y)}
      c.stroke();c.restore();
    }
  }
  for(const s of shotList){
    const t=clamp((time-s.start)/flight),q=view(s.block),p=s.from;
    const x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t,ink=colors[s.block.color];
    const a=x+(p.x-x)*Math.min(1,.26/t),b=y+(p.y-y)*Math.min(1,.26/t);
    const g=c.createLinearGradient(a,b,x,y);g.addColorStop(0,ink+'00');g.addColorStop(1,ink);
    c.strokeStyle=g;c.lineWidth=9;c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();
    c.shadowColor=ink;c.shadowBlur=14;c.fillStyle=ink;c.beginPath();c.arc(x,y,7,0,7);c.fill();c.shadowBlur=0;
    c.fillStyle='white';c.beginPath();c.arc(x-1,y-1,4,0,7);c.fill();
  }
  for(const p of particles){
    const t=time-p.birth,r=p.size*(1-t/p.life);
    c.save();c.translate(p.x+p.vx*t,p.y+p.vy*t+285*t*t);c.rotate(8*t);
    c.fillStyle=p.ink;c.fillRect(-r,-r,2*r,2*r);c.fillStyle='#ffffff77';c.fillRect(-r,-r,2*r,r*.49);c.restore();
  }
  c.restore();
}
function paint(){
  const view=getView(),c=ctx;
  c.clearRect(0,0,480,boardHeight+extra);
  const display=practice?'∞':clockText(timer.remaining);
  if($('#timer b').textContent!==display)$('#timer b').textContent=display;
  $('#timer').classList.toggle('urgent',!practice&&timer.remaining<=10);
  c.save();c.translate(0,extra);
  const progress=game.total-game.blocks.length-shotList.length;
  if(progress!==lastProgress){
    $('#track i').style.width=(100*progress/game.total)+'%';
    $('#track span').textContent=progress+' / '+game.total;lastProgress=progress;
  }
  drawBlocks(c,game.blocks.concat(shotList.map(s=>s.block)),game.angle,unit,view);
  drawBelt(c,game);tray(c,game,hover);
  game.belt.forEach((t,i)=>{
    if(!t)return;
    const a=animations.get(t.id),p=slotPosition(i),jump=clamp((time-a.start)/.29);
    const j=1-(1-jump)**2,k=clamp((time-a.fired)/.11);
    const x=a.from.x+(p.x-a.from.x)*j,y=a.from.y+(p.y-a.from.y)*j-Math.sin(jump*Math.PI)*60;
    const relax=clamp((time-a.fired-.1)*4);
    const direction=a.aim*(1-relax)+Math.atan2(240-x,y-centerY)*relax;
    tank(c,t,x,y+Math.sin(k*Math.PI)*4,63-7*j,direction*j);
  });
  effects(c,view);
  c.restore();
}
function loop(now){
  const dt=Math.max(0,(now-last)/1000);last=now;
  if(inHome){
    if(!document.hidden&&!menu.active){
      heroAngle+=Math.min(.1,dt)*.75;
      paintHero();
    }
    requestAnimationFrame(loop);
    return;
  }
  if(!menu.active&&!document.hidden){
    if(boost){
      boost=Math.max(0,boost-dt);
      if(!boost){root.classList.remove('turbo');advise()}
    }
    const running=started&&game.status==='playing'&&!practice;
    const manual=player.prefs.fast?2:1;
    const speed=!started||game.status!=='playing'?1:!game.reserve.some(Boolean)?3:manual*(boost?1.7:1);
    // 2× advances the whole run. Turbo and final auto-fire are free bonuses.
    const elapsed=running?Math.min(timer.remaining,dt*manual):0;
    const tick=Math.min(.4,running?elapsed/manual:dt)*speed,steps=Math.ceil(tick/.06);
    for(let i=0;i<steps&&!menu.active;i++)update(tick/steps);
    if(running&&timer.tick(elapsed)&&game.status==='playing'){
      game.status='timeout';update(0);
    }
    paint();
  }
  requestAnimationFrame(loop);
}
preferences();fit();
inHome=false;reset(player.next());
inHome=true;root.classList.add('onHome');$('#home').hidden=false;$('#home').classList.remove('inGame');
$('#board').inert=$('#header').inert=true;
syncHome();paintHero();
let splashDone=false;
function finishSplash(){
  if(splashDone)return;
  splashDone=true;
  const sp=$('#splash');
  if(!sp)return;
  $('#splashFill').style.width='100%';
  sp.classList.add('leaving');
  setTimeout(()=>{sp.hidden=true},280);
}
$('#splash').onclick=finishSplash;
requestAnimationFrame(()=>{$('#splashFill').style.width='82%'});
setTimeout(()=>{$('#splashFill').style.width='100%'},460);
setTimeout(finishSplash,820);
setInterval(refreshLives,1000);
window.addEventListener('storage',refreshLives);
new ResizeObserver(fit).observe(root);
requestAnimationFrame(loop);

