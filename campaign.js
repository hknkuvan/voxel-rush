// Difficulty is a cadence, not a monotonically shrinking clock. Times are
// tuned against unboosted runs. New tool levels give room to experiment.
const stages = [
  [100,'Başlangıç'],[80,'Rahat'],[70,'Normal'],[75,'Normal'],[70,'Zor'],
  [90,'Rahat'],[95,'Normal'],[90,'Zor'],[90,'Rahat'],[90,'Zirve'],
  [70,'Normal'],[85,'Yeni Güç'],[70,'Normal'],[80,'Zor'],[88,'Zirve'],
  [80,'Rahat'],[65,'Normal'],[80,'Zor'],[72,'Zirve'],[80,'Yeni Güç'],
  [75,'Normal'],[68,'Zor'],[72,'Normal'],[82,'Zirve'],[75,'Yeni Güç'],
  [75,'Normal'],[72,'Zor'],[85,'Zor'],[90,'Rahat'],[82,'Final']
];
export function stage(g,daily=false){
  const [limit,label]=daily?[100,'Günlük']:stages[g.level];
  return {limit,label};
}
export const tools=[
  {key:'hammer',name:'Çekiç',at:12,hint:'Kırmak istediğin blok grubuna dokun.'},
  {key:'rocket',name:'Roket',at:20,hint:'Temizlemek istediğin yatay sıraya dokun.'},
  {key:'clock',name:'Ek Süre',at:25,hint:'Sayaca 15 saniye ekler.'}
];
export function clockText(value){
  const t=Math.ceil(Math.max(0,value));
  return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
}
export function nearestBlock(blocks,project,unit,x,y){
  // Collect hits under the pointer and select the front surface. The small
  // snap radius accommodates fingertip imprecision near a silhouette.
  let nearest=null,score=-Infinity;
  for(const b of blocks){
    const p=project(b);
    const d=Math.hypot(x-p.x,y-p.y)/unit;
    if(d>1.15)continue;
    const rank=p.z-(d>.72?40:0)-d*.8;
    if(rank>score){nearest=b;score=rank}
  }
  return nearest;
}

