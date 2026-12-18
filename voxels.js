// Orthographic projection. All cubes have the same orientation, so each material
// only needs to be rasterized once per frame, including its edge highlights.
export const colors=['#ff327b','#ffc01e','#13dfef','#aa59ff','#7ceb29'];
const dark=['#a5084a','#e06706','#0869b7','#5022c9','#239834'];
const light=['#ffa7c3','#fff599','#adffff','#eac2ff','#dfff9e'];
const rad=Math.PI/10,cp=Math.cos(rad),sp=Math.sin(rad);
export function camera(angle,scale,cy){
  const sn=Math.sin(angle),cs=Math.cos(angle);
  return ({x,y,z})=>{
    const depth=z*cs-x*sn;
    return {x:240+(x*cs+z*sn)*scale,y:cy+(depth*sp-y*cp)*scale,z:depth*cp+y*sp};
  }
}
function mix(a,b,n){
  const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
  return '#'+[16,8,0].map(k=>Math.round(((x>>k)&255)*(1-n)+((y>>k)&255)*n).toString(16).padStart(2,'0')).join('');
}
const surfaces=colors.map(()=>document.createElement('canvas'));
function texture(i,angle){
  const surface=surfaces[i], c=surface.getContext('2d');
  if(surface.width!==144)surface.width=surface.height=144;
  c.setTransform(3,0,0,3,72,72);c.clearRect(-24,-24,48,48);
  const project=camera(angle,24,0);
  const axes=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}].map(p=>{
    const v=project(p),s=v.z>0?1:-1;
    return {x:(v.x-240)*s,y:v.y*s,z:v.z*s};
  });
  function poly(pts,fill){
    c.beginPath();for(const p of pts)c.lineTo(...p);c.closePath();c.fillStyle=fill;c.fill();
  }
  const hue=colors[i], shadow=dark[i], shine=light[i];
  for(let side=0;side<3;side++){
    const n=axes[side],u=axes[(side+1)%3],v=axes[(side+2)%3];
    if(n.z<.005)continue;
    c.save();c.transform(u.x,u.y,v.x,v.y,n.x*.5,n.y*.5);
    const lum=side===1?1.47:Math.max(.03,n.z*.97-n.x/47);
    const tint=lum>1?mix(hue,shine,(lum-1)*1.46):mix(shadow,hue,lum);
    const edge=lum>1?mix(shadow,hue,.93):mix(shadow,hue,lum*.53);
    c.fillStyle=edge;c.fillRect(-.509,-.509,1.018,1.018);
    const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
    const inset=corners.map(p=>p.map(x=>x*.855));
    for(let j=0;j<4;j++){
      const k=(j+1)%4,sign=j<2?1:-1;
      const dir=sign*(j%2===0?v.y+v.x*.42:-u.y-u.x*.42);
      poly([corners[j],corners[k],inset[k],inset[j]],dir>0?mix(hue,shine,Math.min(1,.15+lum*.32+dir/70)):edge);
    }
    const grad=c.createLinearGradient(-u.y/48,-v.y/48,u.y/48,v.y/48);
    grad.addColorStop(0,tint);grad.addColorStop(1,lum>1?mix(hue,shine,.39):mix(shadow,hue,lum*.83));
    c.fillStyle=grad;c.fillRect(-.44,-.44,.88,.88);
    c.restore();
  }
  return surface;
}
// The camera always points downward. A cube with all three camera-facing
// neighbors present is occluded for the entire current quarter turn.
let skin=[], first, size, quadrant;
function visibleShell(blocks,angle){
  const dx=Math.sin(angle)>0?-1:1,dz=Math.cos(angle)>0?1:-1;
  const key=dx+2*dz;
  if(first!==blocks[0]||size!==blocks.length||quadrant!==key){
    first=blocks[0];size=blocks.length;quadrant=key;
    const coord=({x,y,z})=>x+64*y+4096*z;
    const grid=new Set(blocks.map(coord));
    skin=blocks.filter(b=>{
      const p=coord(b);
      return !grid.has(p+dx)||!grid.has(p+64)||!grid.has(p+4096*dz);
    });
  }
  return skin;
}
export function drawBlocks(c,blocks,angle,scale,project){
  const sprites=[];
  const sorted=visibleShell(blocks,angle).map(b=>{
    const p=project(b);p.color=b.color;return p;
  }).sort((a,b)=>a.z-b.z);
  for(const p of sorted){
    const sprite=sprites[p.color]??=texture(p.color,angle);
    c.drawImage(sprite,p.x-scale,p.y-scale,scale*2,scale*2);
  }
}
