import {Orbit} from './orbit.js';
import {model,parseModel} from './geometry.js';
import {projection,buffers,drawSolid,finishes} from './chamber.js';
import {windField,smokeTrails} from './air.js';
const $=id=>document.getElementById(id);
const title={track:'Track car',gt:'Road coupe',foil:'Airfoil',ball:'Sphere',user:'Imported mesh'};
const base=()=>({speed:170,swirl:48,strength:95,style:'smoke',palette:'ice'});
const setup=(kind,paint,angle)=>({kind,paint,angle,axis:0,custom:null,name:'',mesh:null,tracks:null});
function paintRange(el,v){
  el.value=v;el.style.setProperty('--value',(100*(v-el.min)/(el.max-el.min))+'%');
}
function buttons(id,v){
  for(const b of $(id).children)b.setAttribute('aria-pressed',String(b.dataset.id===String(v)));
}
export function makeTunnel(canvas,{pause,notify,isWind}){
  const ctx=canvas.getContext('2d',{alpha:false}),orbit=new Orbit();
  orbit.poses={home:[-29,14],left:[-90,0],right:[90,0],front:[0,0],top:[0,90]};
  let params,designs,compare,edit,elapsed;
  let viewW=0,viewH=0,compact=false,inset=0,stacked=false,unit=0,panes=[],dirty=true,lastChange=-1000,clockStamp=-1;
  let moving=false,needSize=true,quality=1;
  const badges=[0,1].map(i=>{
    const b=document.createElement('button');b.className='wind-only designTitle';b.onclick=()=>pick(i);
    $('tools').before(b);return b;
  });
  function reframe(value){
    if(compact!==value){compact=value;needSize=true;invalidate()}
  }
  function resize(){
    viewW=canvas.clientWidth||innerWidth;viewH=canvas.clientHeight||innerHeight;
    inset=compact||viewW<=680||viewH<=480?0:Math.min(330,viewW*.44);
    const space=viewW-inset;
    stacked=compare&&space<Math.max(740,viewH*.87);
    const width=space/(compare&&!stacked?2:1),height=viewH/(stacked?2:1);
    unit=Math.min(width*(compare?.703:.633),height*(stacked?.69:.91));
    orbit.layout(viewW/viewH,(inset+space*.5)/viewW,stacked?.49:.505,unit/viewH);
    orbit.anchor=(x,y)=>{
      if(!compare||x===orbit.cx&&y===orbit.cy)return [x,y];
      if(stacked)return [x,y+(y<.5?.23:-.23)];
      return [x+(x<orbit.cx?.25:-.25)*space/viewW,y];
    };
    badges.forEach((b,i)=>{
      b.style.left=(inset+width*(stacked?.5:i+.5))+'px';
      b.style.top=(stacked?(i?1.72:.22)*height:Math.min(height*.78,height*.505+unit*.4))+'px';
    });
    needSize=false;panes.length=0;dirty=true;
  }
  function invalidate(quick=false){
    dirty=true;
    if(quick)lastChange=performance.now();
  }
  function timeline(){
    const stamp=Math.floor(elapsed*30);
    if(stamp===clockStamp)return;
    clockStamp=stamp;
    const end=Math.max(30,Math.ceil(elapsed),Math.min(Number($('seek').max),Math.floor(elapsed)+30));
    $('seek').max=end;$('seek').min=end-30;
    paintRange($('seek'),elapsed);
    $('elapsed').value=elapsed.toFixed(2)+' s';
  }
  function step(dt){elapsed+=dt;timeline()}
  function seek(value){
    pause(true);elapsed=Math.max(0,value);clockStamp=-1;timeline();invalidate();
  }
  $('earlier').onclick=()=>seek(elapsed-1/30);
  $('later').onclick=()=>seek(elapsed+1/30);
  $('seek').oninput=e=>seek(Number(e.target.value));
  function refresh(){
    const current=designs[edit];
    for(const id of ['compare','duo'])$(id).setAttribute('aria-pressed',String(compare));
    badges.forEach((b,i)=>{
      const d=designs[i],suffix=['track','foil'].includes(d.kind)?' · '+d.angle+'°':'';
      b.textContent=(i?'B':'A')+'   /   '+(d.kind==='user'?d.name.slice(0,19):title[d.kind])+suffix;
      b.hidden=!compare;b.setAttribute('aria-pressed',String(edit===i));
    });
    $('testSide').hidden=!compare;
    $('testModel').querySelector('[value=user]').hidden=!current.custom;
    $('testModel').value=current.kind;
    $('importInfo').hidden=current.kind!=='user';
    $('importInfo').querySelector('span').textContent=current.name;
    $('wingRow').hidden=!['track','foil'].includes(current.kind);
    $('wingRow').firstElementChild.textContent=current.kind==='track'?'Rear wing':'Pitch';
    paintRange($('wingAngle'),current.angle);
    $('wingRow').lastElementChild.value=current.angle+'°';
    buttons('windStyle',params.style);buttons('windPalette',params.palette);
    buttons('finish',current.paint);buttons('testSide',edit);
    for(const [id,k] of [['airSpeed','speed'],['wake','swirl'],['airDensity','strength']]){
      paintRange($(id),params[k]);if(k!=='speed')$(id).nextElementSibling.value=params[k]+'%';
    }
    $('windNumber').value=params.speed;
    timeline();
  }
  function pick(k){edit=k;refresh();invalidate()}
  $('compare').onclick=$('duo').onclick=()=>{
    compare=!compare;needSize=true;pick(compare?1:0);$('hint').classList.add('dismiss');
  };
  for(const b of $('testSide').children)b.onclick=()=>pick(Number(b.dataset.id));
  function changeModel(settings,quick=false){
    Object.assign(designs[edit],settings,{mesh:null,tracks:null});
    refresh();invalidate(quick);
  }
  $('testModel').onchange=e=>changeModel({kind:e.target.value});
  $('orient').onclick=()=>changeModel({axis:(designs[edit].axis+1)%6});
  $('loadModel').onclick=()=>$('modelFile').click();
  $('modelFile').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    e.target.value='';
    const target=designs[edit];
    try{
      if(file.size>16*1024*1024)throw Error('Choose a model smaller than 16 MB.');
      const custom=parseModel(await file.arrayBuffer(),file.name);
      const mesh=model('user',0,custom,0);
      if(!designs.includes(target))return;
      Object.assign(target,{kind:'user',axis:0,custom,name:file.name,mesh,tracks:null});
      refresh();invalidate();
      if(isWind())notify('Imported locally · '+custom.length.toLocaleString()+' triangles');
    }catch(e){notify(e.message||'Could not load model.',4200)}
  };
  for(const [i,paint] of finishes.entries()){
    const b=document.createElement('button');b.dataset.id=i;
    b.title=['Solar orange','Glacier silver','Cobalt blue','Jade green','Iris violet'][i];
    b.setAttribute('aria-label',b.title+' paint');
    b.style.setProperty('--paint','rgb('+paint.join(',')+')');b.innerHTML='<i></i>';
    b.onclick=()=>{designs[edit].paint=i;refresh();invalidate()};
    $('finish').append(b);
  }
  $('wingAngle').oninput=e=>changeModel({angle:+e.target.value},true);
  for(const [id,k] of [['airSpeed','speed'],['wake','swirl'],['airDensity','strength']]){
    $(id).oninput=e=>{params[k]=Number(e.target.value);refresh();invalidate()};
  }
  for(const [id,k] of [['windStyle','style'],['windPalette','palette']])for(const b of $(id).children){
    b.onclick=()=>{params[k]=b.dataset.id;refresh();invalidate()};
  }
  function reset(){
    params=base();elapsed=0;clockStamp=-1;edit=0;compare=false;
    $('seek').min=0;$('seek').max=30;
    designs=[setup('track',0,12),setup('gt',1,0)];
    orbit.aim('home');orbit.tick(0,true);
    refresh();needSize=true;invalidate();
  }
  function render(still=false){
    if(needSize)resize();
    const fast=!still&&(moving||performance.now()-lastChange<180);
    const budget=still?2150000:fast?345000:1150000*quality;
    const ratio=Math.min(still?2:1.25,Math.sqrt(budget/(viewW*viewH)));
    const w=Math.round(viewW*ratio),h=Math.round(viewH*ratio);
    if(canvas.width!==w||canvas.height!==h||panes.length===0){
      canvas.width=w;canvas.height=h;panes.length=0;
      ctx.fillStyle='#060d1a';ctx.fillRect(0,0,w,h);
    }
    const offset=compare?Math.round(inset*ratio):0;
    const width=compare&&!stacked?Math.floor((w-offset)/2):w-offset,height=stacked?Math.floor(h/2):h;
    const count=compare?2:1;
    for(let i=0;i<count;i++){
      const d=designs[i];
      if(!d.mesh)d.mesh=model(d.kind,d.angle,d.custom,d.axis);
      if(!d.tracks)d.tracks=windField(d.mesh,d.kind,d.angle);
      const left=offset+(stacked?0:i*width),top=stacked?i*height:0;
      const cx=compare?width*.5:w*orbit.cx,cy=height*(stacked?(i?.412:.533):.505);
      const view=projection(orbit,width,height,cx,cy,unit*ratio*orbit.zoom,d.kind);
      let cache=panes[i];
      if(!cache||cache.frame.width!==width||cache.frame.height!==height){
        const frame=ctx.createImageData(width,height);
        cache=panes[i]={...buffers(width,height),frame,data:new Uint32Array(frame.data.buffer)};
      }
      const pose=[orbit.yaw,orbit.pitch,orbit.x,orbit.y,orbit.z,orbit.zoom,d.paint].join(',');
      if(cache.pose!==pose||cache.mesh!==d.mesh){
        drawSolid(view,d.mesh,finishes[d.paint],d.kind,cache);
        cache.pose=pose;cache.mesh=d.mesh;
      }
      const result=smokeTrails(view,cache,d.tracks,params,elapsed,fast||compare&&!still);
      cache.data.set(result);ctx.putImageData(cache.frame,left,top);
    }
    if(compare){
      ctx.fillStyle='#739dc556';
      if(stacked)ctx.fillRect(offset,height,width,1);
      else ctx.fillRect(offset+width,0,1,h);
    }
    dirty=false;
  }
  let latency=0,ticks=0;
  function tune(ms){
    if(moving)return;
    latency+=Math.min(ms,120);
    if(++ticks<34)return;
    if(latency/ticks>49)quality=Math.max(.54,quality*.76);
    if(latency/ticks<21)quality=Math.min(1,quality*1.16);
    ticks=latency=0;
  }
  function motion(changed){
    if(changed)lastChange=performance.now();
    moving=changed;
    return dirty;
  }
  reset();
  return {orbit,step,resize,reset,reframe,render,tune,motion,recolor(){}};
}
