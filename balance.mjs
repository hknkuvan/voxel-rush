// Product check, not player data. Compare an indiscriminate tapper and a
// player picking alternating exposed colors. Both fill empty slots immediately.
import {createGame,deploy,step,exposedColors,LEVEL_NAMES} from './engine.js';
import {newRun} from './progress.js';
const samples=Number(process.argv[2]||20);
let seed=37;
function play(level,smart){
  const g=createGame(level),run=newRun();
  let last=-1;
  for(let ticks=0;ticks<900&&g.status==='playing';ticks++){
    while(g.belt.includes(null)&&g.reserve.some(Boolean)){
      const open=exposedColors(g);
      let options=g.reserve.flatMap((t,i)=>t?[i]:[]);
      if(smart){
        options=options.filter(i=>open.has(g.reserve[i].color));
        if(!options.length)break;
        const alternates=options.filter(i=>g.reserve[i].color!==last);
        if(alternates.length)options=alternates;
      }
      const i=options[(seed=seed*16807%2147483647)%options.length];
      last=g.reserve[i].color;
      run.add(last,open.has(last),open.size);
      deploy(g,i);
    }
    step(g,.2);
  }
  if(g.status==='playing')throw Error('Stalled game '+level);
  return g.status==='won'?run.rating:0;
}
for(const smart of [false,true]){
  seed=37;
  for(let i=0;i<LEVEL_NAMES.length;i++){
    const scores=Array.from({length:samples},()=>play(i,smart));
    console.log(smart?'match':'random',i+1,LEVEL_NAMES[i],scores.filter(Boolean).length+'/'+samples,'wins',scores.filter(n=>n===3).length,'perfect');
  }
}

