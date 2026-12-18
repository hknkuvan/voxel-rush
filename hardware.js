import {drawTurret} from './turrets.js';
import {colors} from './voxels.js';

const r=47,run=300,turn=Math.PI*r,length=2*(run+turn);
export function onBelt(phase){
  let d=phase%1*length;
  const back=d>=length/2;
  if(back)d-=length/2;
  const a=Math.max(0,d-run)/r;
  let x=d<run?90+d:390+r*Math.sin(a),y=510-r*Math.cos(a);
  return back?{x:480-x,y:1020-y,a:a+Math.PI}:{x,y,a};
}
export function inTray(i){return {x:55+(i%6)*74,y:684+Math.floor(i/6)*75}}
function box(c,x,y,w,h,rad,fill){
  c.beginPath();c.roundRect(x,y,w,h,rad);c.fillStyle=fill;c.fill();
}
function grad(c,top,bottom,...inks){
  const g=c.createLinearGradient(0,top,0,bottom);
  inks.forEach((s,i)=>g.addColorStop(i/(inks.length-1),s));return g;
}
export function label(c,s,x,y,size,ink='#fff',edge='#0c1236',width=size*.19){
  c.save();c.font='800 '+size+'px "Baloo 2",sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.lineJoin='round';c.lineWidth=width;c.strokeStyle=edge;c.fillStyle=ink;
  c.strokeText(s,x,y+size*.1);c.strokeText(s,x,y+size*.035);c.fillText(s,x,y+size*.035);c.restore();
}
export function drawBelt(c,g){
  // Nested stadiums form the metal outer rim, rubber track and recessed display.
  function band(radius,ink,dy=0){
    box(c,90-radius,510-radius+dy,run+radius*2,radius*2,radius,ink);
  }
  band(83,'#090c28aa',7);band(83,'#080d2c',3);band(82,'#0b1032');
  band(79,'#465ba2',3);band(79,grad(c,431,589,'#e4edff','#819de6','#d8ebff','#829ae6'));
  band(75,'#5266ac');band(72,'#0b1032');band(69,'#141b39');
  const n=32;
  for(let i=0;i<n;i++){
    const pos=onBelt(g.phase+i/n);
    c.save();c.translate(pos.x,pos.y);c.rotate(pos.a);
    const p0=onBelt(g.phase+(i-.5)/n),p1=onBelt(g.phase+(i+.5)/n);
    function pad(y,ink){
      const pt=(p,m)=>{let x=p.x-pos.x+Math.sin(p.a)*m,z=p.y-pos.y-Math.cos(p.a)*m;
        c.lineTo(Math.cos(pos.a)*x+Math.sin(pos.a)*z+(p===p0?1:-1),Math.cos(pos.a)*z-Math.sin(pos.a)*x+y)};
      c.beginPath();pt(p0,20);pt(p1,20);pt(p1,-20);pt(p0,-20);c.closePath();c.fillStyle=ink;c.fill();
    }
    pad(0,grad(c,-21,20,'#444e79','#333e67','#2d365d'));
    c.strokeStyle='#899fd62e';c.beginPath();c.moveTo(-11,-19);c.lineTo(11,-19);c.stroke();
    if(i%2===0){
      c.beginPath();c.moveTo(-4,-8);c.lineTo(4,0);c.lineTo(-4,8);
      c.lineJoin='round';c.lineCap='round';c.strokeStyle='#111936';c.lineWidth=6;c.stroke();
      c.strokeStyle='#89c8ff';c.lineWidth=4;c.stroke();
    }
    c.restore();
  }
  band(25,'#0a1137');band(22,'#8097dc',1);band(20,'#42589c');band(18,'#0c153a');
  const count=g.belt.filter(Boolean).length;
  const full=count===g.belt.length;
  c.save();
  c.textAlign='right';c.textBaseline='middle';c.fillStyle='#b6cbfa';c.font='1000 16px "Nunito Variable"';
  c.fillText('BANT',174,511);
  for(let i=0;i<g.belt.length;i++){
    const x=190+(5-g.belt.length)*11+i*22;
    box(c,x,501,18,18,5,'#020926');box(c,x+1,502,16,16,4,g.belt[i]?colors[g.belt[i].color]:'#344572');
    box(c,x+3,503,12,4,2,g.belt[i]?'#ffffff66':'#475888');
  }
  label(c,count+' / '+g.belt.length,334,510,21,full?'#ffb839':'#fff');
  c.restore();
}
const cache=new Map();
export function tank(c,t,x,y,s,aim=0){
  if(!cache.has(t.color)){
    const cn=document.createElement('canvas');cn.width=cn.height=208;const ctx=cn.getContext('2d');ctx.translate(104,104);drawTurret(ctx,t.color,192);cache.set(t.color,cn);
  }
  c.save();c.translate(x,y);c.rotate(aim);const w=s*208/192;c.drawImage(cache.get(t.color),-w/2,-w/2,w,w);
  c.translate(0,.08*s);c.rotate(-aim);
  label(c,t.ammo,0,0,s*(t.ammo>=100?.31:.39),'#fff','#16122e',s*.069);c.restore();
}
export function tray(c,g,hover){
  box(c,8,639,464,246,28,'#050a26',6);
  box(c,11,636,458,245,26,'#364b91');
  box(c,11,634,458,242,26,grad(c,636,876,'#627dd1','#3d4d9b','#34478d'));
  box(c,14,638,452,235,24,grad(c,638,870,'#283877','#1e2d65'));
  for(let i=0;i<18;i++){
    const {x,y}=inTray(i),lit=hover===i && g.reserve[i];
    box(c,x-33,y-34,66,69,16,lit?'#9bdcff':'#425699');
    box(c,x-33,y-34,66,67,16,lit?'#4779c9':'#0c153c');
    box(c,x-31,y-30,62,62,14,lit?'#325cad':'#162457');
    if(g.reserve[i])tank(c,g.reserve[i],x,y-(lit?5:1),lit?73:67);
  }
}

