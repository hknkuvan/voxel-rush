// Static illustration is repainted only when the viewport changes.
export function starfield(canvas,w,h,dpr){
  canvas.width=w*dpr;canvas.height=h*dpr;
  const c=canvas.getContext('2d'),unit=Math.min(w/1150,h/880);
  c.scale(dpr,dpr);
  const tau=Math.PI*2;
  let seed=42;
  const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  function gradient(g,...stops){
    stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));
    return g;
  }
  function glow(x,y,rx,ry,color){
    c.save();c.translate(x,y);c.scale(rx,ry);
    c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,1),color,color.slice(0,7)+'00');
    c.fillRect(-1,-1,2,2);c.restore();
  }
  c.fillStyle=gradient(c.createLinearGradient(0,0,0,h),'#111743','#212565','#161844','#0c1237');c.fillRect(0,0,w,h);
  glow(w*.5,h*.36,Math.max(w*.5,h*.72),h*.73,'#2855bcee');
  glow(w*.7,h*.52,w*.54,h*.55,'#5932b467');
  glow(w*.16,h*.79,w*.32,h*.42,'#3b26a077');
  for(let i=0;i<w*h/1920;i++){
    let x=rand()*w,y=rand()*h,r=rand()**3*1.55+.42;
    c.globalAlpha=.14+rand()*.64;
    c.fillStyle=['#baceff','#9a9fff','#ffffff','#6db9ff'][i%4];
    if(i%21===0){
      glow(x,y,r*9,r*9,'#659fffaa');
      c.fillStyle='#b8e8ff';
      c.save();c.translate(x,y);c.scale(r*3,r*4);
      c.beginPath();c.moveTo(0,-1);
      for(let j=0;j<4;j++){c.quadraticCurveTo(.07,-.08,1,0);c.rotate(Math.PI/2)}
      c.fill();c.restore();
    }else{c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
  }
  c.globalAlpha=1;
  function planet(x,y,r,angle,colors,ring){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r);
    glow(0,0,1.52,1.52,colors[0]+'77');
    function arc(start,width,ink){
      c.beginPath();c.ellipse(0,0,1.6,.29,0,start,start+Math.PI);c.lineWidth=width;c.strokeStyle=ink;c.stroke();
    }
    if(ring){arc(Math.PI,.16,ring[1]);arc(Math.PI,.07,ring[0])}
    c.save();c.beginPath();c.arc(0,0,1,0,tau);c.clip();
    c.fillStyle=gradient(c.createRadialGradient(-.32,-.62,.05,-.32,-.62,1.65),...colors);c.fillRect(-1,-1,2,2);
    for(let j=0;j<14;j++){
      c.beginPath();c.ellipse(0,-1.23+j*.15,1.38,.31,0,0,Math.PI);
      c.strokeStyle=j%3===0?'#9ecdff26':'#20146226';c.lineWidth=.02+rand()**2*.18;c.stroke();
    }
    c.fillStyle=gradient(c.createRadialGradient(-.45,-.52,.39,-.48,-.6,1.53),'#10093c00','#10093c25','#09083999','#090839cc');c.fillRect(-1,-1,2,2);
    c.fillStyle=gradient(c.createLinearGradient(0,-1,0,.2),'#c4faff63','#c4faff00','#c4faff00');
    c.beginPath();c.arc(0,0,1,0,tau);c.arc(.02,.08,.97,0,tau,true);c.fill('evenodd');c.restore();
    if(ring){arc(0,.18,ring[1]);arc(0,.105,ring[0]);arc(0,.024,'#ffe7fa88')}
    c.restore();
  }
  const blue=['#3caff2','#3e69d6','#373398','#231867'],purple=['#cf88ff','#9553eb','#6024a1','#312274'];
  const compact=w/h<.92;
  c.globalAlpha=compact?.58:.91;
  planet(compact?w*.015:w*.14,h*.32,unit*84,-.38,purple,['#ab86ff','#684bdd']);
  planet(compact?w*.99:w*.858,h*.19,unit*36,.34,blue);
  if(!compact){
    planet(w*.205,h*.77,unit*23,-.25,purple);
    planet(w*.935,h*.878,unit*158,-.53,blue);
    planet(w*.815,h*.712,unit*12,.22,blue);
  }
  for(const [x,y] of [[.27,.18],[.74,.5],[.084,.64],[.93,.34]]){
    c.save();c.translate(w*x,h*y);c.rotate(-.62);c.scale(unit,unit);
    c.fillStyle=gradient(c.createLinearGradient(0,0,118,0),'#aff5ffaa','#619ffe55','#649dff00');
    c.beginPath();c.moveTo(0,-1.5);c.lineTo(118,0);c.lineTo(0,1.5);c.fill();glow(0,0,12,6,'#a9eaff99');c.restore();
  }
}

