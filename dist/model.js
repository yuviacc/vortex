export function palette(mode='blue'){
  let stops=mode==='blue'?['010410','041437','052e75','034ab2','0666de','148bfc','35acff','6acbff','a3e2ff','cdf0ff','effcff']:mode==='spectrum'?['030416','211155','4614a4','2765ed','18cafb','2dfbc5','c2ff71','ffd955','ff7638','ff3367','ffcef5']:mode==='vorticity'?['bbf6ff','078eff','043886','042050','05122c','010410','220b35','53168e','9946e7','f995ff','fff6ff']:['010204','101217','272931','41444b','5b5e66','777980','93959c','adafb6','cbccd1','e6e7eb','fff'];
  const bytes=new Uint8Array(256*4);
  const a=stops.map(s=>parseInt(s==='fff'?'ffffff':s,16));
  for(let i=0;i<256;i++) {
    const g=i/255*(a.length-1), b=Math.min(a.length-2,g|0), t=g-b;
    for(let c=0;c<3;c++){const s=(2-c)*8;bytes[i*4+c]=Math.round(((a[b]>>s)&255)*(1-t)+((a[b+1]>>s)&255)*t)}
    bytes[i*4+3]=255;
  }
  return bytes;
}

// All velocity components and brush radii are measured in canvas heights.
// Coordinates run down the page. The initial density is a scalar field,
// pre-integrated by tools/initial-field.cpp and sampled only at reset.
export function field(image, w,h) {
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const crop= Math.max(w/image.width,h/image.height);
  const a=image.width*crop,b=image.height*crop;
  if(w/h<1.18) ctx.drawImage(image,(w-a)*.62,(h-b)*.5,a,b);
  else ctx.drawImage(image,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data;
  const res=new Float32Array(w*h);
  for(let i=0;i<res.length;i++) res[i]=pixels[i*4]/255;
  return res;
}
export function velocity(w,h){
  const res=new Float32Array(w*h*4);
  const aspect=w/h, scale=Math.min(1,aspect/1.3);
  const vortices=[
    [.453,.35,.214,1.26],[.694,.64,.241,-1.39],[.27,.78,.199,.92],
    [.87,.24,.145,1.18],[.57,.16,.117,-1.05],[.41,.623,.085,-1.29],
    [.54,.79,.101,1.29],[.72,.41,.101,1.22],[.92,.72,.171,1.02],
    [.27,.42,.156,-1.31],[.10,.27,.224,.95],[.632,.326,.079,1.4]
  ];
  for(let j=0,i=0;j<h;j++) for(let k=0;k<w;k++,i+=4){
    const x=(k+.5)/w, y=(j+.5)/h;
    let u=0,v=0;
    for(const [cx,cy,r,s] of vortices){
      const a=(x-cx)*aspect,b=y-cy,m=s*Math.exp(-(a*a+b*b)/(r*r*scale*scale));
      u-=b*m; v+=a*m;
    }
    for(let l=0;l<5;l++) {
      const freq=25*Math.pow(1.78,l),phase=l*13.273;
      const strength=.017*Math.pow(.59,l),a=x*aspect*freq+phase,b=y*freq-phase;
      u+=strength*Math.cos(a)*Math.sin(b); v-=strength*Math.sin(a)*Math.cos(b);
    }
    res[i]=u*Math.min(1,x*15,(1-x)*15);
    res[i+1]=v*Math.min(1,y*15,(1-y)*15);
  }
  return res;
}
// Moving injectors add local momentum and pigment; all subsequent
// transport is calculated by the velocity and pressure solves.
export function drifters(t,dt,aspect,force) {
  const s=Math.sin,c=Math.cos;
  const out=[];
  for(let k=0;k<5;k++){
    const q=k*2.39996;
    const x=.52+.286*s(t*.42+q)+.098*s(t*1.67+q*2.11);
    const y=.5+.268*c(t*.56+q*1.3)+.131*s(t*1.39-q);
    const a=q*4.71+s(t*.83+q)*2.3-t*(k%2===0?1.3:-1.05);
    const impulse=dt*(.83+.47*s(q*4+t*2.4))*force;
    const radius=(.060+.015*c(t*1.1-q))*Math.min(1,Math.sqrt(aspect));
    const color=(k===0||k===3?-1.55:2.78)*(1.05+.85*c(t*2.11+q));
    out.push([x,y,c(a)*impulse,s(a)*impulse,radius,dt*color]);
  }
  return out;
}
export function dims(canvas,grid,gpu,limit=900) {
  const a=canvas.clientWidth/Math.max(1,canvas.clientHeight);
  const h=Math.round(Math.min(grid/Math.min(1,a),grid*2.23/Math.max(1,a)));
  const w=Math.max(8,Math.round(h*a));
  const ratio=Math.min(gpu?1.5:1, (gpu?1860:limit)/Math.max(canvas.clientWidth,canvas.clientHeight),
    Math.sqrt((gpu?1950000:456000)/(canvas.clientWidth*canvas.clientHeight || 1)));
  return [w,Math.max(8,h),Math.max(8,Math.round(canvas.clientWidth*ratio)),Math.max(8,Math.round(canvas.clientHeight*ratio))];
}

