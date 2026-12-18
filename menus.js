import {createGame,createDailyGame,LEVEL_NAMES,LEVEL_COUNT} from './engine.js';
import {drawBlocks,camera} from './voxels.js';
import {today} from './progress.js';
import {stage,tools,clockText} from './campaign.js';
import {BASE_MODULES,MAX_MODULE_TIER} from './meta.js';
import {drawBase} from './base-art.js';
import {formatRemaining} from './tournament.js';

const $=sel=>document.querySelector(sel);
const detail=$('#detail'),extras=$('#extras'),overlay=$('#overlay');
const powerLabel={hammer:'Çekiç',rocket:'Roket',clock:'Ek Süre'};
function add(parent,kind,text='',css=''){
  const e=document.createElement(kind);e.textContent=text;e.className=css;parent.append(e);return e;
}
const thumbnails=new Map();
function preview(parent,g){
  const canvas=add(parent,'canvas');
  canvas.width=228;canvas.height=168;canvas.setAttribute('aria-hidden','true');
  const c=canvas.getContext('2d');
  const proj=camera(-.28,1,0);
  const pixels=g.blocks.map(proj);
  const bounds=k=>[Math.min(...pixels.map(p=>p[k])),Math.max(...pixels.map(p=>p[k]))];
  const [l,r]=bounds('x'),[t,b]=bounds('y');
  const scale=Math.min(224/(r-l+2),164/(b-t+2));
  c.translate(114-240-(l+r-480)*.5*scale,84-(t+b)*.5*scale);
  drawBlocks(c,g.blocks,-.28,scale,camera(-.28,scale,0));
}
function rating(parent,n){
  const row=add(parent,'span','','rating');
  row.setAttribute('aria-label',n+' yıldız');
  for(let j=0;j<3;j++)add(row,'i','★',j<n?'':'off');
}
function chestSvg(){
  return '<svg class="chestHero" viewBox="0 0 96 96" aria-hidden="true"><rect x="12" y="34" width="72" height="46" rx="10" fill="#a84e1b" stroke="#261036" stroke-width="4"/><path d="M12 42q0-20 36-20t36 20v6H12Z" fill="#e67f22" stroke="#261036" stroke-width="4"/><rect x="12" y="45" width="72" height="8" fill="#ffd847" stroke="#261036" stroke-width="3"/><rect x="40" y="42" width="16" height="18" rx="4" fill="#fff099" stroke="#261036" stroke-width="3"/><circle cx="48" cy="51" r="3" fill="#4f2214"/><path d="M22 14l4 8m48-8-4 8M48 6v10" stroke="#ffe76b" stroke-width="4" stroke-linecap="round"/></svg>';
}
export function menus(profile,actions){
  let mode='',back='',pick=null,page=0,baseTab='base';
  const pageSize=6;
  const go=$('#go'),again=$('#again');
  function close(){
    mode='';overlay.hidden=true;
    const inHome=Boolean(actions.state().inHome);
    $('#board').inert=$('#header').inert=inHome;
    actions.resume();
  }
  function sync(){
    $('#game').dataset.sky=profile.prefs.sky;
    $('#game').classList.toggle('master',profile.total()===3*LEVEL_COUNT);
    $('#map small').textContent=profile.total()===3*LEVEL_COUNT?'★ Voksel Ustası':profile.total()+' / '+3*LEVEL_COUNT+' yıldız';
    $('#daily small').textContent=profile.daily[today()]?'Tamamlandı':'Yeni bulmaca';
    const st=actions.state();
    if(st.meta){
      $('#base small').textContent=st.meta.pendingCount?'Sandık hazır!':'Üs %'+st.meta.basePercent+' · '+st.meta.cubes+'💎';
      const b=$('#base .badge');
      b.hidden=!st.meta.pendingCount;
      b.textContent=st.meta.pendingCount;
    }
    if(st.league){
      $('#league small').textContent=st.league.league.badge+' #'+st.league.rank+' · '+st.league.score+'🏆';
      const b=$('#league .badge');
      b.hidden=!st.league.pendingReward&&st.league.score===0;
      b.textContent=st.league.pendingReward?'!':'#'+st.league.rank;
    }
  }
  function aux(label,onclick,css=''){const b=add(extras,'button',label,css);b.onclick=onclick;return b}
  function base(tag,title,description,primary,onGo,secondary,onAgain){
    overlay.hidden=false;$('#board').inert=$('#header').inert=true;
    $('#panel').classList.toggle('mapPanel',mode==='map');
    $('#panel').classList.toggle('widePanel',['base','league','analytics','chest'].includes(mode));
    $('#tag').textContent=tag;$('#title').textContent=title;
    detail.replaceChildren();extras.replaceChildren();
    $('#panel p').textContent=description;$('#panel p').hidden=!description;
    go.textContent=primary;go.onclick=onGo;
    go.disabled=false;
    again.hidden=!secondary;again.textContent=secondary||'';again.onclick=onAgain||null;
    go.focus({preventScroll:true});overlay.scrollTop=0;
  }
  function cancel(){
    if(mode==='switch'){show(back);return}
    if(mode==='chest'){show(back||'base');return}
    if(mode==='paused'||mode==='lives'){close();return}
    if(!['map','daily','base','league','analytics'].includes(mode))return;
    const {game}=actions.state();
    if(game.status!=='playing')show(game.status);
    else close();
  }
  function start(level,day=0){
    const {game,seed,started}=actions.state();
    if(game.status==='playing'&&started&&!actions.state().practice){
      if(seed===day&&(day||game.level===level)){close();return}
      back=mode;mode='switch';pick=()=>actions.reset(level,day);
      base('OYUN SÜRÜYOR','Bölüm Değiştirilsin mi?','Bu turdaki hamlelerin silinecek. Kazandığın yıldızlar sende kalır.','Geçiş Yap',pick,'Vazgeç',cancel);
    }else actions.reset(level,day);
  }
  function addFeedbackWidget(parent,isFail){
    const {feedbackSent}=actions.state();
    const box=add(parent,'div','','feedbackBox');
    add(box,'small',feedbackSent?'Geri bildirimin kaydedildi — teşekkürler!':isFail?'Zorluk testi: Neden takıldın?':'Zorluk testi: Bu bölüm nasıldı?');
    const row=add(box,'div','','feedbackBtns');
    const items=isFail
      ?[['hard','Süre Az',['timer']],['hard','Renk Karışık',['colors']],['hard','Çok Zor',['difficulty']]]
      :[['easy','Çok Kolay',[]],['balanced','Dengeli',[]],['hard','Çok Zor',[]]];
    for(const [val,label,tags] of items){
      const b=add(row,'button',label,feedbackSent===label?'picked':'');
      b.onclick=()=>{
        actions.submitFeedback(val,tags,label);
        box.querySelector('small').textContent='Geri bildirimin kaydedildi — teşekkürler!';
        row.querySelectorAll('button').forEach(x=>x.classList.toggle('picked',x===b));
      };
    }
  }
  function addChestSection(parent,metaState,returnTo){
    const ready=metaState.pendingCount>0;
    const bar=add(parent,'div','','chestBar'+(ready?' ready':''));
    const head=add(bar,'header');
    add(head,'span',ready?'🎁 Ödül sandığı hazır!':'🎁 Ödül sandığı');
    add(head,'b',ready?metaState.pendingCount+' sandık':metaState.chestProgress+' / '+metaState.chestStep);
    const track=add(bar,'div','','barTrack');
    const fill=add(track,'div','','barFill');
    fill.style.width=(ready?100:Math.round(100*metaState.chestProgress/metaState.chestStep))+'%';
    if(ready){
      const btn=add(bar,'button','Sandığı Aç!','chestOpenBtn');
      btn.onclick=()=>{
        const opened=actions.openChest();
        if(opened){back=returnTo;show('chest')}
      };
    }
  }
  function refresh(){
    if(!['timeout','lives'].includes(mode))return;
    const {lifeState,practice,started,game}=actions.state();
    const {count,nextMs}=lifeState;
    const row=$('#detail .lifeRow');
    if(!row)return;
    row.querySelectorAll('span').forEach((s,i)=>s.classList.toggle('empty',i>=count));
    row.setAttribute('aria-label',count+' kalp');
    $('#detail .cooldown').textContent=nextMs?'Sonraki kalp  '+clockText(nextMs/1000):'Kalpler dolu';
    const inRun=game.status==='playing'&&started&&!practice;
    go.disabled=!count&&!inRun;
    go.textContent=inRun?'Devam Et':!count?'Kalp Bekleniyor':mode==='timeout'?'Tekrar Dene':practice?'Süreli Oyna':'Oyuna Dön';
    again.hidden=!!count||inRun;
  }
  function show(next,requestedPage){
    mode=next;
    const st=actions.state();
    const {game,run,seed,rewards,practice,lifeState,meta,league,analytics,winMeta,winLeague,lastChest}=st,lv=game.level;
    const title=LEVEL_NAMES[lv],tag=seed?'GÜNLÜK  ·  '+title:'BÖLÜM '+(lv+1)+'  ·  '+title;
    const reset=()=>actions.reset(lv,seed,practice);
    const map=()=>show('map'),daily=()=>show('daily');
    const capacity=game.belt.length;
    if(mode==='timeout'||mode==='lives'){
      const timedOut=mode==='timeout';
      const notice=lifeState.saved?'':' Bu oturumda kalpler cihazına kaydedilemiyor.';
      const description=timedOut?'Bir kalp kaybettin. Sonraki denemede art arda farklı renkler seçerek turbo kazan.':'Süre dolduğunda bir kalp gider. Her 20 dakikada bir kalp yenilenir. Oyun kapalıyken de süre işler.';
      base(timedOut?tag:'KALPLER',timedOut?'Süre Doldu!':lifeState.count?'Kalplerin':'Kalplerin Bitti',description+notice,'Oyuna Dön',timedOut||practice?()=>actions.reset(lv,seed):close,'Ücretsiz Antrenman',()=>actions.reset(lv,seed,true));
      const row=add(detail,'div','','lifeRow');
      for(let i=0;i<5;i++)add(row,'span','♥');
      add(detail,'div','','cooldown');
      if(timedOut&&!practice)addFeedbackWidget(detail,true);
      refresh();aux('Ana Menü',actions.home);aux('Bölümler',map);
    }else if(mode==='paused'){
      base(practice?'ANTRENMAN':tag,'Oyun Duraklatıldı','Dışarıdan açık olan renkleri vurarak iç blokları aç. Farklı açık renkler seçerek seri yap. Tek renk kaldığında aynı renkle devam edebilirsin. Bantta '+capacity+' top hedefsiz kalırsa bant kilitlenir. 2× modu sayacı da hızlandırır.','Devam Et',close,'Yeniden Başlat',reset);
      aux('Ana Menü',actions.home);
      aux('Bölümler',map);aux('Günlük',daily);
      aux('Üs',()=>show('base'));aux('Lig',()=>show('league'));
      aux('Analitik ve Test',()=>show('analytics'));
      aux(profile.prefs.sound?'Sesi Kapat':'Sesi Aç',()=>{actions.toggleSound();show('paused')});
    }else if(mode==='lost'){
      const can=!run.rescued;
      base(tag,'Bant Kilitlendi!',can?'Banttaki hiçbir topun hedefi yok. Son topu bir kez geri alıp yerine dış katmanın renginde bir top koyabilirsin.':'Bu turda kurtarma hakkını kullandın. Yeni denemede son yuvayı dış katmandaki bir renge ayır.',can?'Son Topu Geri Al':'Tekrar Dene',can?actions.recover:reset,can?'Baştan Dene':null,reset);
      if(!practice)addFeedbackWidget(detail,true);
      aux('Ana Menü',actions.home);aux('Bölümler',map);
    }else if(mode==='won'&&practice){
      base('ANTRENMAN','Harika Prova!','Bu turda yıldız kazanılmaz. Süreli bölümde de aynı taktiği deneyebilirsin.','Süreli Oyna',()=>actions.reset(lv,seed),'Tekrar Çalış',reset);
    }else if(mode==='won'){
      const final=lv===LEVEL_COUNT-1;
      const earned=rewards.length?rewards.join(' ve ')+(rewards.length===1?' teması açıldı! ':' temaları açıldı! '):'';
      const hint=seed?'Günlük rekorun '+profile.daily[seed]+'/3 yıldız.':final?'Tüm bölümleri tamamladın.':'Sıradaki şekil: '+LEVEL_NAMES[lv+1]+'.';
      base(tag,seed?'Günlük Tamamlandı!':final?'Tebrikler!':'Bölüm Tamamlandı!',earned+hint,seed||final?'Bölümlere Dön':'Sonraki Bölüm',seed||final?map:()=>actions.reset(lv+1),'Tekrar Oyna',reset);
      rating(detail,run.rating);
      if(winMeta||winLeague){
        const rRow=add(detail,'div','','rewardRow');
        if(winMeta?.cubesEarned)add(rRow,'span','+'+winMeta.cubesEarned+' 💎 Küp','pill cubes');
        if(winLeague?.gained)add(rRow,'span','+'+winLeague.gained+' 🏆 Kupa','pill trophies');
        if(winLeague?.movedUp)add(rRow,'span','▲ +'+winLeague.movedUp+' sıra (#'+winLeague.rank+')','pill rankUp');
      }
      if(meta)addChestSection(detail,meta,'won');
      if(!seed&&profile.total()===3*LEVEL_COUNT)add(detail,'div','★ Voksel Ustası • 90 yıldız','record');
      const unlocked=!seed&&profile.next()===lv+1&&tools.find(t=>t.at===lv+2);
      if(unlocked){
        const icon=$('#'+unlocked.key+' svg').cloneNode(true);
        icon.setAttribute('class','newPower');detail.append(icon);
        add(detail,'div',unlocked.name+' açıldı! '+unlocked.hint);
      }
      add(detail,'div','En iyi seri  ×'+run.record+(run.rating<3?'   •   Sonraki yıldız  ×'+(run.rating===1?6:12):'   •   Tam puan'),'record');
      addFeedbackWidget(detail,false);
      if(!final&&!seed)aux('Bölümler',map);
      aux('Ana Menü',actions.home);
      aux('Uzay Üssü',()=>show('base'));
      aux('Haftalık Lig',()=>show('league'));
      if(!seed)aux('Günlük',daily);
      if(rewards.length)aux('Temayı Kullan',()=>{profile.prefs.sky=profile.skies.indexOf(rewards[0]);profile.save();sync();map()});
    }else if(mode==='chest'){
      const ch=lastChest;
      const more=meta.pendingCount>0;
      base('ÖDÜL SANDIĞI',ch?ch.title:'Ödül Sandığı','Sandıktan kazandıkların hesabına eklendi.',more?'Sıradaki Sandığı Aç ('+meta.pendingCount+')':'Harika!',more?()=>{if(actions.openChest())show('chest')}:cancel,'Uzay Üssüne Git',()=>show('base'));
      if(ch){
        const hero=add(detail,'div');hero.innerHTML=chestSvg();
        const grid=add(detail,'div','','chestGrid');
        const c1=add(grid,'div','+'+ch.cubes+' 💎','chestCard');add(c1,'small','Üs inşası için Voksel Küpü');
        const c2=add(grid,'div','+'+ch.trophies+' 🏆','chestCard');add(c2,'small','Haftalık Lig puanı');
        const c3=add(grid,'div','+1 '+(powerLabel[ch.powerKey]||'Güç'),'chestCard');add(c3,'small','Ekstra güç stoğu');
        if(ch.heartGranted){
          const c4=add(grid,'div','+1 ♥ Kalp','chestCard');add(c4,'small','Anında kalp yenileme');
        }
      }
    }else if(mode==='base'){
      const discovered=profile.stars.filter(Boolean).length;
      base('💎 '+meta.cubes+' KÜP  ·  ÜS %'+meta.basePercent,'Uzay Üssü ve Koleksiyon','',st.inHome?'Geri Dön':'Oyuna Dön',cancel);
      if(meta.pendingCount>0)addChestSection(detail,meta,'base');
      const tabs=add(detail,'div','','subTabs');
      const tBase=add(tabs,'button','Uzay Üssü ('+meta.completedSteps+'/'+meta.totalSteps+')',baseTab==='base'?'active':'');
      const tCol=add(tabs,'button','Koleksiyon ('+discovered+'/'+LEVEL_COUNT+')',baseTab==='collection'?'active':'');
      tBase.onclick=()=>{baseTab='base';show('base')};
      tCol.onclick=()=>{baseTab='collection';show('base')};
      if(baseTab==='base'){
        const canvas=add(detail,'canvas','','baseCanvas');
        canvas.width=360;canvas.height=170;
        drawBase(canvas,meta.base);
        const list=add(detail,'div','','moduleList');
        for(const mod of BASE_MODULES){
          const tier=meta.base[mod.id]||0;
          const maxed=tier>=MAX_MODULE_TIER;
          const cost=maxed?0:mod.costs[tier];
          const row=add(list,'div','','moduleRow');
          const info=add(row,'div','','moduleInfo');
          add(info,'b',mod.name+(tier?' (Sv. '+tier+')':''));
          add(info,'small',mod.desc);
          const pips=add(info,'span','','tierPips');
          for(let p=0;p<MAX_MODULE_TIER;p++)add(pips,'i','',p<tier?'on':'');
          const btn=add(row,'button',maxed?'Tamam':cost+' 💎','upgradeBtn');
          btn.disabled=maxed||meta.cubes<cost;
          btn.onclick=()=>{
            const res=actions.upgradeBase(mod.id);
            if(res?.ok)show('base');
          };
        }
      }else{
        const grid=add(detail,'div','','collectionGrid');
        LEVEL_NAMES.forEach((name,i)=>{
          const stars=profile.stars[i]||0;
          const card=add(grid,'div','','collectCard'+(stars===0?' locked':stars===3?' gold':''));
          if(!thumbnails.has(i))thumbnails.set(i,createGame(i));
          preview(card,thumbnails.get(i));
          add(card,'span',stars?(i+1)+' · '+name:(i+1)+' · ???');
          add(card,'small',stars===3?'★★★ Usta':stars?'★'.repeat(stars):'Kilitli');
        });
      }
      aux('Bölümler',map);aux('Haftalık Lig',()=>show('league'));
    }else if(mode==='league'){
      base(league.weekKey+'  ·  '+formatRemaining(league.remainingMs)+' kaldı',league.league.badge+' '+league.league.name,'Bölüm kazanarak, sandık açarak ve üssünü geliştirerek kupa topla. İlk 3 bir üst lige yükselir!',st.inHome?'Geri Dön':'Oyuna Dön',cancel);
      if(league.pendingReward){
        const r=league.pendingReward;
        const box=add(detail,'div','','chestBar ready');
        const hd=add(box,'header');
        add(hd,'span','Geçen hafta #'+r.rank+(r.promoted?' • Yükseldin!':''));
        add(hd,'b','+'+r.cubes+' 💎'+(r.chest?' + 🎁':''));
        const claim=add(box,'button','Haftalık Ödülü Al!','chestOpenBtn');
        claim.onclick=()=>{actions.claimLeague();show('league')};
      }
      const banner=add(detail,'div','','leagueBanner');
      const left=add(banner,'div');
      add(left,'b','#'+league.rank+'  ·  '+league.score+' 🏆');
      add(left,'small','En iyi derece: #'+league.bestRank+'  •  İlk 3 yükselir');
      const board=add(detail,'div','','leagueBoard');
      for(const row of league.board){
        const el=add(board,'div','','leagueRow'+(row.rank<=3?' promo':'')+(row.isPlayer?' me':''));
        add(el,'span',row.rank<=3?['🥇','🥈','🥉'][row.rank-1]:'#'+row.rank,'rk');
        add(el,'span',row.isPlayer?'Sen (Oyuncu)':row.name);
        add(el,'span',row.score+' 🏆','sc');
      }
      add(detail,'div','Çevrimdışı lig simülasyonu • Sunucu bağlandığında gerçek oyuncularla eşleşir.','leagueNote');
      aux('Uzay Üssü',()=>show('base'));aux('Bölümler',map);
    }else if(mode==='analytics'){
      const a=analytics;
      base('ÜRÜN TELEMETRİSİ VE ZORLUK TESTİ','Analitik Özeti','Oyuncu ayrılma noktaları, bölüm süreleri ve zorluk geri bildirimleri cihazda toplanır.','Kapat',cancel);
      const kpis=add(detail,'div','','kpiGrid');
      const addKpi=(val,lbl)=>{const c=add(kpis,'div','','kpiCard');add(c,'b',val);add(c,'small',lbl)};
      addKpi(String(a.sessions),'Oturum');
      addKpi('%'+a.winRate,'Kazanma oranı');
      addKpi(String(a.totals.heartsLost),'Kaybedilen kalp');
      addKpi(a.dropoff?'Bölüm '+(a.dropoff.level+1):'Yok','Ayrılma noktası');
      if(a.recommendations.length){
        const recs=add(detail,'div','','recList');
        for(const r of a.recommendations.slice(0,4)){
          add(recs,'div',r.text,'recItem'+(r.severity==='high'?' high':''));
        }
      }
      if(a.levels.length){
        const wrap=add(detail,'div','','funnelWrap');
        const tbl=add(wrap,'table','','funnelTable');
        const thead=add(tbl,'thead');
        const hr=add(thead,'tr');
        for(const h of ['Bölüm','Başla','Zafer','Süre/Kilit','Kalan','Zor'])add(hr,'th',h);
        const tbody=add(tbl,'tbody');
        for(const r of a.levels){
          const tr=add(tbody,'tr');
          add(tr,'td',(r.level+1)+'·'+LEVEL_NAMES[r.level]);
          add(tr,'td',String(r.starts));
          add(tr,'td',String(r.wins));
          add(tr,'td',r.timeouts+'/'+r.deadlocks);
          add(tr,'td',r.wins?r.avgLeft+' sn':'-');
          add(tr,'td',String(r.hard));
        }
      }
      const status=add(detail,'div','','exportStatus');
      aux('JSON Kopyala',()=>{
        const report=actions.exportAnalytics();
        if(navigator.clipboard?.writeText){
          navigator.clipboard.writeText(report).then(()=>{status.textContent='Telemetri raporu panoya kopyalandı.'}).catch(()=>{status.textContent='Rapor hazır ('+report.length+' bayt).'});
        }else status.textContent='Rapor hazır ('+report.length+' bayt).';
      });
      aux('JSON İndir',()=>{
        const report=actions.exportAnalytics();
        const blob=new Blob([report],{type:'application/json'});
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;link.download='voxel-rush-playtest.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        status.textContent='voxel-rush-playtest.json indirildi.';
      });
      aux('Bölümler',map);
    }else if(mode==='daily'){
      const key=today(),g=createDailyGame(key),best=profile.daily[key]||0;
      const date=new Date().toLocaleDateString('tr-TR',{day:'numeric',month:'long'});
      base(date+' • '+Object.keys(profile.daily).length+' gün tamamlandı','Günlük Bulmaca',LEVEL_NAMES[g.level]+' • '+g.belt.length+' yuva • '+clockText(stage(g,true).limit)+'. '+(profile.unlocked()[3]?'Her gün yeni bir renk düzeni.':'Bitir ve Şafak temasını aç.'),seed===key&&game.status==='playing'?'Devam Et':best?'Tekrar Oyna':'Günlüğü Oyna',()=>start(g.level,key),'Geri',cancel);
      preview(detail,g);rating(detail,best);
    }else if(mode==='map'){
      const top=profile.next();
      const fromHome=Boolean(st.inHome);
      page=requestedPage??Math.floor((seed||game.status!=='playing'||fromHome?top:lv)/pageSize);
      base(profile.total()+' / '+3*LEVEL_COUNT+' YILDIZ',profile.total()===3*LEVEL_COUNT?'★ Voksel Ustası':'Bölümler',profile.saved?'':'Bu cihaz ilerlemeyi yalnızca oturum boyunca saklayabiliyor.',fromHome?'Geri Dön':game.status==='playing'?'Oyuna Dön':'Bölüm '+(top+1)+' • Oyna',fromHome||game.status==='playing'?close:()=>actions.reset(top));
      const pager=add(detail,'div');pager.id='pager';
      const prev=add(pager,'button','‹');
      prev.setAttribute('aria-label','Önceki sayfa');prev.disabled=page===0;prev.onclick=()=>show('map',page-1);
      add(pager,'span',(page*pageSize+1)+' – '+Math.min(LEVEL_COUNT,(page+1)*pageSize));
      const more=add(pager,'button','›');
      more.setAttribute('aria-label','Sonraki sayfa');more.disabled=(page+1)*pageSize>=LEVEL_COUNT;more.onclick=()=>show('map',page+1);
      LEVEL_NAMES.forEach((name,i)=>{
        if(Math.floor(i/pageSize)!==page)return;
        const button=add(detail,'button','','levelBtn'+(!seed&&lv===i?' current':''));
        button.disabled=i>top;
        if(!thumbnails.has(i))thumbnails.set(i,createGame(i));
        preview(button,thumbnails.get(i));
        add(button,'span',(i+1)+' · '+name);
        const config=stage(thumbnails.get(i));
        const award=tools.find(t=>t.at===i+1);
        const tough=['Zirve','Final','Zor'].includes(config.label);
        add(button,'small',award?award.name+' açılır':clockText(config.limit)+' • '+config.label,award?'unlock':tough?'tough':'');
        if(!button.disabled)rating(button,profile.stars[i]);
        button.onclick=()=>start(i);
      });
      add(extras,'div','Gökyüzü teması','themeLabel');
      const hints=['','5 ★','15 ★','Günlük','45 ★','30. bölüm'];
      profile.skies.forEach((name,i)=>{
        const enabled=profile.unlocked()[i];
        const b=aux(enabled?name:name+' · '+hints[i],()=>{profile.prefs.sky=i;profile.save();sync();show('map',page)},'theme'+(profile.prefs.sky===i?' chosen':''));
        b.disabled=!enabled;b.setAttribute('aria-pressed',profile.prefs.sky===i);
      });
      aux('Uzay Üssü',()=>show('base'));
      aux('Haftalık Lig',()=>show('league'));
      aux('Analitik',()=>show('analytics'));
      // Keep 'Günlük Bulmaca' last for consistent navigation & regression tests.
      aux('Günlük Bulmaca',daily);
    }
  }
  $('#map').onclick=()=>{if(actions.state().game.status==='playing')show('map')};
  $('#daily').onclick=()=>{if(actions.state().game.status==='playing')show('daily')};
  $('#base').onclick=()=>{if(actions.state().game.status==='playing')show('base')};
  $('#league').onclick=()=>{if(actions.state().game.status==='playing')show('league')};
  $('#pause').onclick=()=>{if(actions.state().game.status==='playing')show('paused')};
  document.addEventListener('keydown',e=>{
    if(e.repeat||!['Escape','KeyP'].includes(e.code))return;
    if(mode)cancel();else if(!actions.state().inHome)$('#pause').click();
  });
  sync();
  return {show,sync,close,refresh,get active(){return !!mode}};
}
