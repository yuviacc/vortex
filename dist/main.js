import {makeGL} from './webgl.js';
import {makeCPU} from './cpu.js';
import {drifters,dims} from './model.js';
import {motionCamera} from './motion.js';

import {Layout,inks} from './materials.js';
import {capture} from './capture.js';
import {bindViewer} from './viewer.js';
import {makeTunnel} from './tunnel.js';
import {makeSmoke} from './smoke.js';

const $=id=>document.getElementById(id);
let canvas=$('lab'),sim,paused=false,auto=true,clock=0,resizePending=false,inputs=[],timer;
let tool='ink',volume=false,wind=false,tunnel,fluid,cloud,viewer,webgl=false,settle=0;
const layout=new Layout();
let mobile=matchMedia('(max-width:680px), (max-height:480px)');
const controls=[
  ['smokeSettings','density','Density',.2,2.5,.01,1,'Optical thickness of the smoke'],
  ['smokeSettings','spinRate','Spin rate',2,48,1,12,'Auto orbit speed in degrees per second'],
  ['flow','swirl','Swirl',0,50,1,34,'Strength of small spinning currents'],
  ['flow','fade','Fade',0,2.5,.01,.55,'How quickly the dye disappears'],
  ['flow','damping','Damping',0,1,.01,.10,'How quickly motion slows down'],
  ['flow','brush','Brush',.04,.8,.01,.20,'Width of your dye brush'],
  ['flow','force','Force',0,15000,100,6500,'Strength of the injected motion'],
  ['forces','gravity','Gravity',0,1,.01,0,'Downward force on dense ink or smoke'],
  ['forces','buoyancy','Buoyancy',0,1,.01,0,'Lift of freshly injected, warm ink or smoke'],
  ['solver','jacobi','Jacobi',4,44,2,24,'Pressure iterations per simulation step'],
  ['solver','grid','Grid',64,256,8,144,'Velocity grid resolution. A lower value uses less computing power']
];
const params={source:'plume',mode:'dye',color:'blue',ink:[0,0],layout},sliders=[];
const image=new Image();
image.src='initial-density.png';
function notify(s,ms=2400){
  clearTimeout(timer);$('message').textContent=s;$('message').hidden=false;
  timer=setTimeout(()=>$('message').hidden=true,ms);
}
for(const [group,key,label,min,max,step,initial,tip] of controls){
  const row=document.createElement('div');row.className='control';row.title=tip;
  row.innerHTML='<label for="'+key+'">'+label+'</label><input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+initial+'"><output for="'+key+'"></output>';
  $(group).append(row);
  const r=$(key);
  function change(){
    const v=Number(r.value);params[key]=v;
    row.lastChild.textContent=key==='spinRate'?v+'°/s':key==='force'?(v/1000).toFixed(1)+'k':v.toFixed(step<1?2:0);
    r.style.setProperty('--value',100*(v-min)/(max-min)+'%');
    if(key==='grid'&&sim)resizePending=true;
    if(key==='density'&&volume&&!wind&&paused){cloud.render();settle=performance.now()+170}
  }
  r.oninput=change;change();sliders.push(()=>{r.value=initial;change()});
}
function select(group,value){
  params[group]=value;
  for(const b of $(group).children)b.setAttribute('aria-pressed',String(value===b.dataset.id));
  sim?.recolor();sim?.render();
}
for(const group of ['mode','color'])for(const b of $(group).children)b.onclick=()=>select(group,b.dataset.id);
function resolution(){return dims($('lab'),params.grid,false).slice(0,2)}
function paintObjects(){
  const c=$('objects');
  if(c.width!==window.innerWidth||c.height!==window.innerHeight){
    c.width=window.innerWidth;c.height=window.innerHeight;
  }
  if(!volume&&layout.shapes.length&&!layout.saved)layout.bake(...resolution());
  const guides=$('markers');
  if(guides.width!==c.width||guides.height!==c.height){guides.width=c.width;guides.height=c.height}
  layout.drawWalls(c);layout.drawMarkers(guides);
  $('undo').disabled=!layout.shapes.length;
}
function chooseInk(i){
  const [name,color,r,y]=inks[i];
  params.ink=[r,y];
  for(const [k,b] of [...$('pigment').children].entries())b.setAttribute('aria-pressed',String(k===i));
  document.documentElement.style.setProperty('--ink',color);
  if(!volume){select('mode','dye');select('color','blue')}
  chooseTool('ink');
}
for(const [i,[name,color]] of inks.entries()){
  const b=document.createElement('button');b.title=name;b.setAttribute('aria-label',name+' ink');
  b.style.setProperty('--swatch',color);b.innerHTML='<i></i>';b.onclick=()=>chooseInk(i);
  $('pigment').appendChild(b);
}
$('tune').onclick=()=>{
  $('solver').hidden=!$('solver').hidden;
  $('tune').setAttribute('aria-expanded',String(!$('solver').hidden));
};
const toolButtons=[...$('tools').querySelectorAll('button[data-tool]')];
function chooseTool(name){
  tool=name;pointers.clear();viewer?.cancel();hideCursor();
  $('smoke').classList.toggle('pan',name==='pan');
  $('smoke').classList.toggle('orbit',name==='orbit');
  for(const b of toolButtons)b.setAttribute('aria-pressed',String(name===b.dataset.tool));
  $('hint').querySelector('span').textContent={
    ink:volume?'Drag to release smoke':'Drag to stir the fluid',wall:'Draw a solid wall to redirect the flow',
    drain:'Tap to place a drain',vortex:'Tap to place a whirlpool',
    erase:'Drag across walls or force points to remove them',pan:'Drag to move the view · Home to recenter',
    orbit:mobile.matches?'Drag to orbit · Pinch to zoom':'Drag to orbit · Scroll to zoom · Right-drag to pan'
  }[name];
  $('hint').classList.remove('dismiss');
}
for(const b of toolButtons)b.onclick=()=>chooseTool(b.dataset.tool);
$('guides').onclick=()=>{
  const off=$('markers').hidden=!$('markers').hidden;
  icon('guides',off?'hide':'eye',off?'Show markers':'Hide markers',(off?'Show':'Hide')+' markers (M) · Always hidden in exports');
};
$('undo').onclick=()=>{layout.undo();paintObjects()};
function action(x,y,px,py,item){
  if(tool==='ink'){
    if(x===px&&y===py)tap(x,y);else inject(x,y,px,py);
    return;
  }
  if(!item)item=layout.add(tool,x,y,toolRadius());
  else if(tool==='erase'){
    const n=Math.ceil(Math.hypot((x-px)*aspect(),y-py)/(.5*item.r));
    for(let k=1;k<=n;k++)layout.extend(item,px+(x-px)*k/n,py+(y-py)*k/n);
  }else layout.extend(item,x,y);
  paintObjects();return item;
}
function pickSource(id){
  params.source=id;
  for(const b of $('source').children)b.setAttribute('aria-pressed',String(id===b.dataset.id));
}
for(const b of $('source').children)b.onclick=()=>{
  if(!volume)return;
  pickSource(b.dataset.id);setAuto(true);inputs.length=0;
  cloud.reseed();cloud.render(paused);
  if(mobile.matches)compact(true);
};
function interact(){
  $('hint').classList.add('dismiss');$('message').hidden=true;
  if(mobile.matches)compact(true);
}
const originalCanvasLabel=$('smoke').getAttribute('aria-label');
function medium(mode){
  if(!fluid||mode===(wind?'wind':volume?'smoke':'fluid'))return;
  hideCursor();pointers.clear();viewer?.cancel();inputs.length=0;settle=0;
  wind=mode==='wind';volume=wind||mode==='smoke';
  if(wind)camera.stop();
  document.body.classList.toggle('volume',volume);document.body.classList.toggle('wind',wind);
  $('lab').hidden=$('objects').hidden=volume;$('smoke').hidden=!volume;
  canvas=volume?$('smoke'):$('lab');
  for(const b of $('medium').children)b.setAttribute('aria-pressed',String(b.dataset.id===mode));
  if(wind&&!tunnel)tunnel=makeTunnel(canvas,{pause,notify,isWind:()=>wind});
  if(!wind&&volume&&!cloud)cloud=makeSmoke(canvas,params,webgl);
  sim=wind?tunnel:volume?cloud:fluid;
  if(volume){
    if(!viewer)viewer=bindViewer(canvas,sim.orbit,{tool:()=>tool,chooseTool,interact,coords,beginStroke,inject,tap,cursor,hideCursor});
    viewer.attach(sim.orbit,wind);
    sim.reframe($('panel').classList.contains('mini'));
    canvas.setAttribute('aria-label',wind?'3D wind tunnel. Drag to orbit, right drag to pan, scroll to zoom. Press 0 to return home.':originalCanvasLabel);
    $('home').title='Reset camera view (0)';
  }
  sim.resize();sim.render();
  if(volume&&paused)settle=performance.now()+160;
  if(!volume){layout.bake(...resolution());paintObjects()}
  $('tools').querySelector('[data-tool=ink] span').textContent=volume?'Smoke':'Ink';
  $('tools').querySelector('[data-tool=ink]').title=volume?'Draw smoke (1)':'Inject ink (1)';
  $('tools').setAttribute('aria-label',wind?'Wind tunnel and camera controls':volume?'Smoke and camera controls':'Drawing tools');
  $('auto').title=volume?'Continuously emit smoke (A)':'Continuously stir the fluid (A)';
  $('burst').title=volume?'Inject a burst of smoke (B)':'Inject a burst of dye (B)';
  $('clear').title=volume?'Clear smoke and turn off auto flow (C)':'Clear fluid and turn off auto flow (C)';
  chooseTool(volume?'orbit':'ink');
  if(mobile.matches)compact(true);
  if(['','#smoke','#fluid','#wind'].includes(location.hash)){
    try{history.replaceState(null,'',location.pathname+location.search+(volume?'#'+mode:''))}catch{}
  }
}
for(const b of $('medium').children)b.onclick=()=>medium(b.dataset.id);
function compact(on){
  $('panel').classList.toggle('mini',on);
  if(volume)sim?.reframe(on);
  const b=$('collapse');b.setAttribute('aria-expanded',String(!on));b.title=on?'Show controls (H)':'Hide controls (H)';
  b.setAttribute('aria-label',on?'Show controls':'Hide controls');
}
compact(mobile.matches);
mobile.onchange=e=>compact(e.matches);
$('panel').querySelector('header').onclick=e=>{
  const mini=$('panel').classList.contains('mini');
  if(mini||e.target.closest('#collapse'))compact(!mini);
};
function icon(id,symbol,label,title){
  const b=$(id);b.setAttribute('aria-label',label);b.title=title;
  b.querySelector('use').setAttribute('href','#i-'+symbol);
}
let fpsStart=0,frames=0;
function pause(on){
  paused=on;settle=on&&volume?performance.now()+140:0;frames=0;fpsStart=performance.now();
  $('fps').textContent=on?'Paused':'Live';
  $('toolbar').classList.toggle('paused',on);
  icon('pause',on?'play':'pause',on?'Resume':'Pause',on?'Resume (Space)':'Pause (Space)');
}
$('pause').onclick=()=>pause(!paused);
function setAuto(on){auto=on;$('auto').setAttribute('aria-checked',String(on));}
$('auto').onclick=()=>{setAuto(!auto);if(auto&&paused)pause(false)};
const camera=motionCamera($('camera'),notify,jet=>inputs.push(jet));
$('clear').onclick=()=>{
  setAuto(false);camera.stop();inputs.length=0;
  if(!volume){layout.reset();paintObjects()}
  sim?.reset(true);sim?.render();
  chooseTool('ink');
  notify(volume?'Cleared · Drag to add smoke':'Cleared · Drag to add dye',1800);
};
$('reset').onclick=()=>{
  if(wind){pause(false);speed(1);tunnel.reset();viewer.display();chooseTool('orbit');notify('Wind tunnel reset',1400);return}
  if($('markers').hidden)$('guides').click();
  camera.stop();clock=0;inputs.length=0;sliders.forEach(f=>f());setAuto(true);pause(false);
  solverEdited=false;measured=elapsed=detail=0;speed(1);layout.reset();paintObjects();chooseInk(0);select('mode','dye');select('color','blue');
  if(volume)$('lab').hidden=false;
  fluid?.budget?.(810);fluid?.reset();
  if(volume)$('lab').hidden=true;
  pickSource('plume');cloud?.reset();viewer?.display();if(volume)chooseTool('orbit');sim?.render();notify('Simulation reset',1400);
};
function fullscreenState(on){icon('fullscreen',on?'exit':'full',on?'Exit full screen':'Full screen',on?'Exit full screen (F)':'Full screen (F)')}
document.onfullscreenchange=()=>fullscreenState(!!document.fullscreenElement);
$('fullscreen').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{notify('Full screen is unavailable here. Open the lab in its own tab or press F11.',4000);}
};
const captureTools=capture($('record'),notify,()=>[canvas,volume?null:$('objects')]);
$('save').onclick=()=>{if(sim){if(volume)sim.render(true);else sim.render();captureTools.still()}};
$('record').onclick=()=>{if(!sim)return;if(!captureTools.active&&paused&&!volume)pause(false);sim.render();captureTools.toggle();if(volume&&paused)settle=performance.now()+180};
let timeScale=1;
function speed(n){
  timeScale=n;$('speed').textContent=n+'×';$('speed').classList.toggle('slow',n<1);
  $('speed').title='Playback speed · '+n+'×';
}
$('speed').onclick=()=>speed(timeScale===1?.5:timeScale===.5?.25:1);
function aspect(){return canvas.clientWidth/Math.max(1,canvas.clientHeight)}
function radius(){return params.brush*.16*Math.min(1,Math.sqrt(aspect()))}
function toolRadius(){
  const r=radius();
  return tool==='wall'?Math.max(.009,r*.56):tool==='erase'?Math.max(.03,r*1.4):
    tool==='vortex'||tool==='drain'?Math.min(.32,.086+1.8*r):r;
}
function beginStroke(){
  if(paused&&tool!=='orbit'&&tool!=='erase'&&tool!=='wall')pause(false);
  if(mobile.matches)compact(true);
  $('hint').classList.add('dismiss');$('message').hidden=true;
}
function burst(){
  beginStroke();if(paused)pause(false);
  const a=aspect(),strength=params.force/6500;
  const x=.45+Math.random()*.24,y=.37+Math.random()*.26;
  for(let i=0;i<12;i++){
    const theta=2*Math.PI*(i+.3*Math.random())/12,r=(.05+.115*Math.random())*Math.min(1,a);
    const v=(.64+Math.random()*.52)*strength;
    inputs.push([x+Math.cos(theta)*r/a,y+Math.sin(theta)*r,v*Math.cos(theta+.6),v*Math.sin(theta+.6),Math.max(radius(),.034)*1.3,.48+Math.random()*.67]);
  }
}
$('burst').onclick=burst;
const pointers=new Map();
function cursor(x,y){
  const r=toolRadius()*canvas.clientHeight;
  const b=$('cursor');b.hidden=false;b.style.left=x*100+'%';b.style.top=y*100+'%';b.style.width=b.style.height=r*2+'px';
  canvas.classList.add('in');
}
function hideCursor(){canvas.classList.remove('in');$('cursor').hidden=true}
function coords(e){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
function inject(x,y,px,py){
  const dx=(x-px)*aspect(),dy=y-py,d=Math.hypot(dx,dy);
  const r=radius(),strength=params.force/6500;
  const steps=Math.min(volume?5:10,Math.max(1,Math.ceil(d/(r*(volume?1.12:.73)))));
  for(let i=1;i<=steps;i++){
    const f=strength*Math.min(23/steps,.68/(d+.0001));
    inputs.push([px+(x-px)*i/steps,py+(y-py)*i/steps,dx*f,dy*f,r,Math.min(.67,.055+d*16/steps)]);
  }
}
function tap(x,y){
  const a=Math.random()*Math.PI*2,r=radius(),s=.44*params.force/6500;
  inputs.push([x,y,Math.cos(a)*s,Math.sin(a)*s,r,1.12]);
}
function bindCanvas(el){
  el.onpointerdown=e=>{
    if(e.button!==0)return;
    const [x,y]=coords(e);
    beginStroke();el.setPointerCapture(e.pointerId);
    const item=action(x,y,x,y);
    pointers.set(e.pointerId,{x,y,item});
    if(e.pointerType==='mouse'&&tool!=='orbit')cursor(x,y);
  };
  el.onpointermove=e=>{
    const [x,y]=coords(e);
    if(e.pointerType==='mouse'&&tool!=='orbit')cursor(x,y);
    const p=pointers.get(e.pointerId);if(!p)return;
    action(x,y,p.x,p.y,p.item);p.x=x;p.y=y;
  };
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>pointers.delete(e.pointerId);
  el.onpointerleave=el.onblur=hideCursor;
  let kx=.55,ky=.5;
  el.onkeydown=e=>{
    if(e.key==='Enter'||e.key.startsWith('Arrow')){
      e.preventDefault();beginStroke();
      const x=kx,y=ky;
      kx=Math.max(.01,Math.min(.99,kx+.035*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))));
      ky=Math.max(.01,Math.min(.99,ky+.035*((e.key==='ArrowDown')-(e.key==='ArrowUp'))));
      cursor(kx,ky);
      action(kx,ky,x,y);
    }
  };
}
document.addEventListener('keydown',e=>{
  if(wind&&e.target.matches('select'))return;
  if(wind&&['1','c','b','a'].includes(e.key.toLowerCase()))return;
  if(volume&&viewer.key(e))return;
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
  if(e.key==='Escape'&&mobile.matches){compact(true);return}
  if(e.key===' '&&e.target.matches('button:focus-visible'))return;
  if(!volume&&e.key.toLowerCase()==='m'){$('guides').click();return}
  if(!volume&&/^[1-5]$/.test(e.key)){chooseTool(toolButtons[+e.key-1].dataset.tool);return}
  const key={' ':'pause',a:'auto',c:'clear',b:'burst',s:'save',f:'fullscreen',h:'collapse',r:'reset'}[e.key.toLowerCase()];
  if(key){e.preventDefault();$(key).click();}
});
let last=0,measured=0,elapsed=0,solverEdited=false;
for(const key of ['grid','jacobi'])$(key).addEventListener('input',()=>{solverEdited=true});
let detail=0;
function tuneCPU(ms){
  if(!sim.budget||detail===2)return;
  // Long-running wall and colour experiments can cost more than the
  // startup frame. Sample the solver continuously, ignoring isolated spikes.
  measured++;
  if(measured>2)elapsed+=Math.min(ms,160);
  if(measured<17)return;
  const cost=elapsed/15;
  measured=0;elapsed=0;
  if(cost<41||(detail===1&&cost<62))return;
  detail=cost>85?2:detail+1;
  if(!solverEdited){
    $('grid').value=detail===2?88:112;
    $('jacobi').value=detail===2?12:18;
    $('grid').oninput();$('jacobi').oninput();
  }
  sim.budget(detail===2?520:660);paintObjects();
}
function animate(now) {
  const real=Math.min(.1,Math.max(.001,(now-last)/1000)),dt=Math.min(.05,real)*timeScale;last=now;
  if(volume){
    sim.orbit.speed=wind?12:params.spinRate;
    const moved=viewer.tick(real);
    const changed=wind&&tunnel.motion(moved);
    if(paused){
      if(moved||changed||resizePending){settle=now+205;if(!resizePending)sim.render()}
      else if(settle&&now>=settle){sim.render(true);settle=0}
    }
  }
  if(resizePending){resizePending=false;sim.resize();if(!volume)layout.bake(...resolution());paintObjects();sim.render();}
  if(!paused){
    const started=performance.now();
    clock+=dt;
    camera.sample();
    const batch=inputs.length>19?inputs.slice(-19):inputs;
    if(auto&&!volume)batch.push(...drifters(clock,dt,aspect(),params.force/6500));
    sim.step(dt,batch,auto);inputs.length=0;sim.render();
    if(!volume)tuneCPU(performance.now()-started);
    else sim.tune(performance.now()-started);
    frames++;
    if(now-fpsStart>720){
      $('fps').textContent=Math.round(1000*frames/(now-fpsStart))+' FPS';
      fpsStart=now;frames=0;
    }
  }
  if(captureTools.active){if(paused&&!volume)sim.render();captureTools.frame()}
  requestAnimationFrame(animate);
}
function fallback(){
  webgl=false;
  const old=$('lab'),newCanvas=old.cloneNode();old.replaceWith(newCanvas);
  newCanvas.hidden=false;fluid=makeCPU(newCanvas,image,params);newCanvas.hidden=volume;
  if(!volume){canvas=newCanvas;sim=fluid}
  bindCanvas(newCanvas);
}
async function boot(){
  chooseInk(0);paintObjects();await image.decode();
  try{
    sim=fluid=makeGL(canvas,image,params);webgl=true;bindCanvas(canvas);
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();fallback();notify('Graphics reset · Switched to CPU simulation');
    },{once:true});
  }catch(e){console.info('Using CPU simulation.',e.message);fallback();}
  const route=()=>medium(location.hash==='#wind'?'wind':location.hash==='#smoke'?'smoke':'fluid');route();window.addEventListener('hashchange',route);
  window.addEventListener('resize',()=>{resizePending=true});
  document.onvisibilitychange=()=>{last=fpsStart=performance.now();frames=0;if(document.hidden){camera.stop();captureTools.stop()}};
  last=fpsStart=performance.now();
  requestAnimationFrame(animate);
}
boot().catch(e=>{console.error(e);notify('The simulation could not start. Reload the page to try again.',60000)});

