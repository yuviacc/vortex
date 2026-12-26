const $=id=>document.getElementById(id);
const views=['right','top','front','left','bottom','back'];
const colors=['#ff758e','#76e2af','#71b4ff'];
const names=['Right','Top','Front','Left','Bottom','Back'];
const pose={front:[0,0],right:[90,0],top:[0,90],iso:[42,29]};

export function bindViewer(el,cam,hooks){
  const touches=new Map();
  const presets=[...$('views').children];
  const axes=views.map((view,j)=>{
    const i=j%3,negative=j>=3;
    const line=document.createElement('i'),dot=document.createElement('button');
    dot.title=names[j]+' view';dot.setAttribute('aria-label',dot.title);
    if(negative)dot.className='reverse';else dot.textContent='XYZ'[i];
    dot.style.setProperty('--axis',colors[i]);line.style.setProperty('--axis',colors[i]);
    dot.onclick=()=>go(view);
    $('axes').append(line,dot);return {line,dot,i,negative};
  });
  function display(){
    for(const {line,dot,i,negative} of axes){
      const sign=negative?-1:1;
      const x=cam.right[i]*39*sign,y=-cam.up[i]*39*sign;
      line.style.transform='rotate('+Math.atan2(y,x)+'rad)';
      line.style.width=Math.hypot(x,y)+'px';line.style.opacity=negative?.28:.87;
      dot.style.transform='translate('+x+'px,'+y+'px)';
      dot.style.zIndex=String(105+Math.round(cam.forward[i]*100)*sign);
      dot.style.opacity=negative&&Math.hypot(x,y)<8?'0':'1';
      dot.style.pointerEvents=dot.style.opacity==='0'?'none':'auto';
    }
    for(const b of presets){
      const [a,p]=cam.poses?.[b.dataset.view]||pose[b.dataset.view];
      const selected=Math.cos(cam.yaw-a*Math.PI/180)>.9999&&Math.abs(cam.pitch*180/Math.PI-p)<.8;
      b.setAttribute('aria-pressed',String(selected));
    }
    $('zoomLevel').textContent=Math.round(cam.zoom*100)+'%';
    $('minus').disabled=cam.zoom<.551;$('plus').disabled=cam.zoom>3.199;
    $('spin').setAttribute('aria-pressed',String(cam.spin));
  }
  function go(view){cam.aim(view);display();hooks.interact()}
  function stop(){if(cam.spin){cam.spin=false;display()}}
  function move(dx,dy,pan){
    stop();
    if(pan)cam.pan(dx,dy);else cam.turn(dx,dy);
  }
  for(const b of presets)b.onclick=()=>go(b.dataset.view);
  $('home').onclick=()=>go('home');
  $('spin').onclick=()=>{cam.spin=!cam.spin;display();hooks.interact()};
  $('minus').onclick=()=>cam.magnify(1/1.2);
  $('plus').onclick=()=>cam.magnify(1.2);
  $('zoomLevel').onclick=()=>cam.magnify(1/cam.goal.zoom);
  el.onwheel=e=>{
    e.preventDefault();hooks.interact();
    const dy=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?innerHeight:1);
    cam.magnify(Math.exp(-Math.max(-260,Math.min(260,dy))*(e.ctrlKey?.008:.00135)),...hooks.coords(e));
  };
  el.oncontextmenu=e=>e.preventDefault();
  el.ondblclick=e=>{if(hooks.tool()!=='ink'&&e.button===0)go('home')};
  el.onpointerdown=e=>{
    if(e.button>2||touches.size>=2)return;
    const [x,y]=hooks.coords(e);
    const mode=e.button||e.shiftKey?'pan':hooks.tool();
    const p={x,y,mode,started:false};
    touches.set(e.pointerId,p);el.setPointerCapture(e.pointerId);
    hooks.interact();
    if(touches.size===2){
      for(const item of touches.values())item.mode='pinch';
      stop();cam.held=true;hooks.hideCursor();return;
    }
    if(mode==='ink'){
      if(e.pointerType!=='touch'){
        p.started=true;hooks.beginStroke();hooks.tap(x,y);hooks.cursor(x,y);
      }
    }else{
      stop();cam.held=true;hooks.hideCursor();
    }
  };
  el.onpointermove=e=>{
    const [x,y]=hooks.coords(e),p=touches.get(e.pointerId);
    if(e.pointerType==='mouse'&&(p?.mode||hooks.tool())==='ink')hooks.cursor(x,y);
    if(!p)return;
    const dx=x-p.x,dy=y-p.y;
    if(touches.size===2){
      const [a,b]=touches.values(),other=p===a?b:a;
      const distance=(u,v)=>Math.hypot((u-other.x)*cam.aspect,v-other.y);
      const before=distance(p.x,p.y),after=distance(x,y);
      if(before>.01&&after>.01)cam.magnify(after/before,(p.x+other.x)/2,(p.y+other.y)/2);
      cam.pan(dx/2,dy/2);
    }else if(p.mode==='ink'){
      if(!p.started){p.started=true;hooks.beginStroke()}
      hooks.inject(x,y,p.x,p.y);
    }else if(p.mode!=='pinch')move(dx,dy,p.mode==='pan');
    p.x=x;p.y=y;
  };
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{
    const p=touches.get(e.pointerId);
    if(!p)return;
    if(p.mode==='ink'&&!p.started&&e.type==='pointerup'){hooks.beginStroke();hooks.tap(p.x,p.y)}
    touches.delete(e.pointerId);if(!touches.size)cam.held=false;
  };
  el.onpointerleave=hooks.hideCursor;
  function cancel(){touches.clear();cam.held=false}
  window.addEventListener('blur',cancel);
  function key(e){
    if(e.target.matches('input,select')||e.ctrlKey||e.metaKey||e.altKey)return false;
    const k=e.key.toLowerCase(),control={o:'spin','+':'plus','=':'plus','-':'minus','0':'home',home:'home'}[k];
    if(control){if(!e.repeat||control==='plus'||control==='minus')$(control).click()}
    else if(k.startsWith('arrow')){
      hooks.interact();move(((k==='arrowleft')-(k==='arrowright'))*.024,((k==='arrowup')-(k==='arrowdown'))*.04,e.shiftKey||hooks.tool()==='pan');
    }else if(/^[123]$/.test(k))hooks.chooseTool(['ink','orbit','pan'][Number(k)-1]);
    else if(k==='enter'&&e.target===el&&hooks.tool()==='ink'){hooks.beginStroke();hooks.tap(cam.cx,cam.cy)}
    else return false;
    e.preventDefault();return true;
  }
  display();
  function attach(next,wind){
    cancel();cam=next;
    for(const [i,b] of presets.entries()){
      b.dataset.view=(wind?['left','front','top','right']:['front','right','top','iso'])[i];
      b.textContent=(wind?['Front','Side','Top','Rear']:['Front','Side','Top','Iso'])[i];
      b.title=b.textContent+' view';
    }
    for(const [i,{dot}] of axes.entries()){
      const name=(wind?['Rear','Top','Side','Front','Bottom','Far side']:names)[i];
      dot.title=name+' view';dot.setAttribute('aria-label',dot.title);
    }
    display();
  }
  return {display,cancel,key,attach,tick(dt){const changed=cam.tick(dt);if(changed)display();return changed}};
}
