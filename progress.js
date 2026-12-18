// Local progression. Nothing is sent off device; private/sandboxed contexts
// that block storage still support the full campaign for the current session.
const KEY='voxel-rush.progress.v1';
export function today(now=new Date()){
  return now.getFullYear()*10000+(now.getMonth()+1)*100+now.getDate();
}
export function profile(n,storage){
  let data={},saved=true;
  try{
    storage??=globalThis.localStorage;
    data=JSON.parse(storage.getItem(KEY)||'{}')||{};
  }catch{saved=false}
  const stars=Array.from({length:n},(_,i)=>[1,2,3].includes(data.stars?.[i])?data.stars[i]:0);
  const total=()=>stars.reduce((s,v)=>s+v,0);
  const daily=Object.fromEntries(Object.entries(data.daily||{}).filter(([key,v])=>/^\d{8}$/.test(key)&&[1,2,3].includes(v)));
  const skies=['Yörünge','Kutup','Nebula','Şafak','Okyanus','Güneş'];
  const unlocked=()=>[true,total()>=5,total()>=15,Object.keys(daily).length>0,total()>=45,stars.length===30&&stars.every(Boolean)];
  const next=()=>{const i=stars.indexOf(0);return i<0?n-1:i};
  const prefs={sky:unlocked()[data.sky]?Number(data.sky):0,sound:data.sound!==false,fast:data.fast===true};
  function save(){
    try{storage.setItem(KEY,JSON.stringify({stars,daily,...prefs}));saved=true}
    catch{saved=false}
  }
  function win(level,day,rating){
    const before=unlocked();
    const target=day?daily:stars, key=day||level;
    target[key]=Math.max(target[key]||0,rating);
    save();
    return skies.filter((_,i)=>unlocked()[i]&&!before[i]);
  }
  return {stars,total,daily,skies,unlocked,next,prefs,save,win,get saved(){return saved}};
}
export function newRun(){
  let previous=-1,chain=0,record=0;
  return {
    get chain(){return chain},
    get record(){return record},
    get rating(){return 1+Number(record>=6)+Number(record>=12)},
    rescued:false,
    add(color,exposed,availableColors=2){
      // A single-color layer gives no opportunity to alternate.
      chain=!exposed?0:previous===color&&availableColors>1?1:chain+1;
      previous=exposed?color:-1;
      record=Math.max(record,chain);
      return chain>0&&chain%3===0;
    }
  };
}

