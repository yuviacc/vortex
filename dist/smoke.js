import {Orbit} from './orbit.js';
import {createPlume,patchLimit} from './plume.js';
import {softwareMist} from './mist.js';
import {gpuMist} from './mist-gl.js';

export function makeSmoke(canvas,params,allowGPU=true){
  const orbit=new Orbit(),plume=createPlume(params,orbit);
  let draw,gpu=false,maxPixels=520000,w=1,h=1,full=false,pending=false,cost=0,count=0;
  function software(){
    gpu=false;maxPixels=520000;
    draw=softwareMist(canvas);
  }
  if(allowGPU){
    try{draw=gpuMist(canvas,patchLimit);gpu=true;maxPixels=1150000}
    catch{software()}
  }else software();
  let collapsed=false,offset=0;
  function reframe(on){collapsed=on;orbit.goal.cx=.5+(on?0:offset)}
  function resize(still=false){
    const width=canvas.clientWidth||window.innerWidth,height=canvas.clientHeight||window.innerHeight;
    const aspect=width/height;
    const compact=width<=680||height<=480;
    offset=compact?0:Math.min(.19,153/width);
    const target=.5+(collapsed?0:offset);
    orbit.layout(aspect,orbit.aspect===aspect?orbit.cx:target,.452,Math.min(.862,aspect*(compact?.99:.87)));
    orbit.goal.cx=target;
    const budget=still?1900000:maxPixels;
    const ratio=Math.min(still?2:1.35,Math.sqrt(budget/(width*height)));
    const sw=Math.max(2,Math.round(width*ratio)),sh=Math.max(2,Math.round(height*ratio));
    full=still;pending=false;
    if(w===sw&&h===sh&&canvas.width===w&&canvas.height===h)return;
    w=sw;h=sh;
    try{draw.resize(w,h)}catch{software();draw.resize(w,h)}
  }
  function render(still=false){
    if(pending||full!==still)resize(still);
    const rows=plume.project(w,h);
    if(!gpu){draw.render(rows,params,still);return}
    try{draw.render(rows,params,still)}
    catch{software();draw.resize(w,h);draw.render(rows,params,still)}
  }
  function tune(ms){
    // Keep camera motion responsive. Pausing and exporting always use a
    // separate resolution budget, independent of this moving average.
    cost+=Math.min(ms,130);
    if(++count<32)return;
    const avg=cost/count;
    count=cost=0;
    const next=avg>34?Math.max(gpu?520000:245000,maxPixels*.68):
      avg<16?Math.min(gpu?1520000:740000,maxPixels*1.2):maxPixels;
    if(next!==maxPixels){maxPixels=next;pending=true}
  }
  function reset(blank=false){
    plume.reset(blank);
    if(!blank){orbit.aim('home');orbit.tick(0,true)}
  }
  plume.reset();
  return {step:plume.step,orbit,reset,resize,render,reframe,tune,reseed:()=>plume.reset(),recolor(){}};
}
