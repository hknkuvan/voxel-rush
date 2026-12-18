// Timing probes are deterministic simulations, not player data.
// Fill at most one slot per reaction interval; avoid entirely hidden colors.
// Deliberately leave combo, fast-forward and new powers out of the estimate.
import {LEVEL_NAMES,createGame,deploy,step,exposedColors} from './engine.js';
function timed(level,delay,angle){
  const g=createGame(level);
  g.angle+=angle;
  let next=0;
  for(let i=0;i<=2400;i++){
    if(i>=next&&g.belt.includes(null)&&g.reserve.some(Boolean)){
      const open=exposedColors(g);
      const load=[0,0,0,0,0];
      for(const t of g.belt)if(t)load[t.color]++;
      const allowed=g.reserve.filter(t=>t&&open.has(t.color)).sort((a,b)=>load[a.color]-load[b.color]);
      if(allowed.length){deploy(g,g.reserve.indexOf(allowed[0]));next=i+delay}
    }
    step(g,.1);
    if(g.status==='won')return Math.ceil((i+1)/10);
    if(g.status==='lost')return 'lost';
  }
  throw Error('Stuck '+level);
}
for(let i=0;i<LEVEL_NAMES.length;i++){
  const runs=[timed(i,8,0),timed(i,13,.75),timed(i,18,2)];
  console.log(i+1,LEVEL_NAMES[i],createGame(i).belt.length,createGame(i).total,runs.join(' '));
}
