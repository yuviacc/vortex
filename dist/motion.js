// Low resolution, mirrored frame differences drive the simulation.
// The camera is opt-in. No frames leave the page or enter exported images.
export function motionCamera(button,notify,emit){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;
  const c=document.createElement('canvas');c.width=64;c.height=48;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  let prev=null,last=0,request=0;
  function stop(){
    request++;
    video.srcObject?.getTracks().forEach(t=>t.stop());video.srcObject=null;
    prev=null;ctx.clearRect(0,0,64,48);
    button.setAttribute('aria-pressed','false');button.querySelector('span').textContent='Webcam';
  }
  button.onclick=async()=>{
    if(video.srcObject||button.getAttribute('aria-pressed')==='true'){stop();return;}
    if(!navigator.mediaDevices?.getUserMedia||document.permissionsPolicy?.allowsFeature?.('camera')===false){
      notify('Camera unavailable here. Use your mouse or touch to stir.',3800);return;
    }
    const id=++request;
    button.setAttribute('aria-pressed','true');button.querySelector('span').textContent='Cancel';
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:320,height:240,facingMode:'user'}});
      if(request!==id){stream.getTracks().forEach(t=>t.stop());return}
      video.srcObject=stream;stream.getVideoTracks()[0].onended=stop;
      await video.play();if(id!==request)return;
      button.querySelector('span').textContent='Stop cam';notify('Move your hand to stir · Camera stays on this device',3500);
    }catch(e){if(request===id){stop();notify('Camera unavailable. You can still drag or tap the fluid.',3600);}}
  };
  function sample(){
    if(!video.srcObject||video.readyState<2||performance.now()-last<50)return;
    last=performance.now();ctx.drawImage(video,0,0,64,48);
    const a=ctx.getImageData(0,0,64,48).data;
    if(prev){
      const changed=[];
      for(let y=0;y<48;y+=6)for(let x=0;x<64;x+=8){
        let total=0,dx=0,dy=0;
        for(let j=y;j<y+6;j++)for(let i=x;i<x+8;i++){
          const k=4*(i+j*64)+1,d=a[k]-prev[k];
          total+=Math.abs(d);
          dx+=d*(a[k+4]-a[k-4]||0);
          dy-=d*(a[k+256]-a[k-256]||0);
        }
        if(total>960)changed.push([total,[(60-x)/64,(y+3)/48,Math.tanh(dx/30000)*.29,Math.tanh(dy/30000)*.29,.039,.32]]);
      }
      changed.sort((a,b)=>b[0]-a[0]).slice(0,5).forEach(pair=>emit(pair[1]));
    }
    prev=a;
  }
  window.addEventListener('pagehide',stop);
  return {stop,sample};
}
