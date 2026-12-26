// Composite only the simulation and solid walls. UI, force markers and webcam frames
// are excluded. The recording dimensions stay fixed across resizes.
export function capture(button,notify,getScene){
  let session=null;
  const label=button.querySelector('span');
  const exportFile=(blob,name)=>{
    if(!blob||blob.size===0){notify('No image data was available. Please try again.');return;}
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.download='VORTEX-'+Date.now()+'.'+name;a.href=url;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  function make(){
    const c=document.createElement('canvas'),[scene]=getScene();
    c.width=Math.max(2,scene.width&~1);c.height=Math.max(2,scene.height&~1);
    return c.getContext('2d',{alpha:false});
  }
  function copy(g){
    const [scene,overlay]=getScene();
    const {width:w,height:h}=g.canvas;
    const s=Math.min(w/scene.width,h/scene.height),dw=scene.width*s,dh=scene.height*s;
    g.fillStyle='#010410';g.fillRect(0,0,w,h);
    g.drawImage(scene,(w-dw)/2,(h-dh)/2,dw,dh);
    if(overlay)g.drawImage(overlay,(w-dw)/2,(h-dh)/2,dw,dh);
  }
  function still(){
    const c=make();copy(c);
    c.canvas.toBlob(blob=>{
      exportFile(blob,'png');if(blob)notify('Frame exported as PNG',1600);
    });
  }
  function status(active){
    button.setAttribute('aria-pressed',String(active));
    const name=active?'Stop recording':'Record';
    button.title=active?'Stop and save recording':'Record the simulation';
    button.setAttribute('aria-label',name);
    button.querySelector('use').setAttribute('href',active?'#i-stop':'#i-record');
    label.hidden=!active;
  }
  function stop(){
    const old=session;if(!old)return;
    session=null;status(false);clearInterval(old.timer);
    if(old.rec.state!=='inactive')old.rec.stop();
    old.stream.getTracks().forEach(track=>track.stop());
  }
  function tick(){
    if(!session)return;
    const s=Math.floor((performance.now()-session.start)/1000);
    label.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
    if(s>=120)stop();
  }
  function frame(){
    if(!session)return;
    const now=performance.now();
    if(now-session.last>31){copy(session.g);session.last=now;}
  }
  function toggle(){
    if(session){stop();return}
    let stream;
    try{
      const mimeType=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mimeType)throw Error('No encoding');
      const g=make();stream=g.canvas.captureStream(30);
      const rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:6000000});
      const chunks=[];
      rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
      rec.onstop=()=>{
        if(session?.rec===rec)stop();
        if(!chunks.length){notify('No frames captured. Try a longer clip.');return;}
        exportFile(new Blob(chunks,{type:mimeType}),mimeType.includes('mp4')?'mp4':'webm');
        notify('Recording saved',2200);
      };
      rec.onerror=()=>{stop();notify('Recording stopped by the browser')};
      rec.start(1000);
      session={rec,stream,g,start:performance.now(),last:-1000,timer:setInterval(tick,250)};
      status(true);tick();frame();notify('Recording · Press stop to save · 2 min max',3000);
    }catch{
      stream?.getTracks().forEach(t=>t.stop());status(false);
      notify('Video capture is unavailable in this browser. Use Save frame for a PNG.',4000);
    }
  }
  window.addEventListener('pagehide',stop);
  return {still,frame,toggle,stop,get active(){return !!session}};
}
