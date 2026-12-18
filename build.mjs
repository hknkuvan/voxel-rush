import {build} from 'esbuild';
import {mkdirSync,readFileSync as read,writeFileSync as write} from 'node:fs';

const {outputFiles} = await build({entryPoints:['main.js'],bundle:true,minify:true,write:false,target:'es2020'});
const families=[
  ['@fontsource/baloo-2','800.css'],
  ['@fontsource-variable/nunito','index.css'],
];
const fonts=families.map(([pkg,file])=>{
  const base='node_modules/'+pkg+'/';
  const css=read(base+file,'utf8').split('/*').filter(s=>s.includes('-latin-')).map(s=>'/*'+s).join('');
  return css.replace(/url\(\.\/(.*?\.woff2)\).*?;/g,(_,p)=>'url(data:font/woff2;base64,'+read(base+p).toString('base64')+') format("woff2");')
    +'\n/*'+read(base+'LICENSE','utf8').replaceAll('*/','')+'*/';
}).join('\n');
const page=read('game.html','utf8').replace('/*fonts*/',()=>fonts).replace('/*progress*/',()=>read('progress.css','utf8')).replace('/*game*/',()=>outputFiles[0].text);
const standalone=page.replace('/*size*/','#game{position:fixed;inset:0}');
write('index.html',standalone);
write('inline.html',page.replace('/*size*/','#game{position:relative;height:780px;border-radius:var(--radius,16px);padding:16px;box-sizing:border-box}'));
mkdirSync('www',{recursive:true});
write('www/index.html',standalone);
mkdirSync('mobile',{recursive:true});
write('mobile/gameHtml.js','export default '+JSON.stringify(standalone)+';\n');

