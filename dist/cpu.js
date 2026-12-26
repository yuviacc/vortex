import {palette,field,velocity,dims} from './model.js';

import {colors,mixtureIndex,blocked} from './materials.js';
// Same pressure projection and semi-Lagrangian transport, for systems
// without floating-point GPU framebuffers. Dye has its own finer grid.
function sample(a,x,y,w,h){
  if(x<0)x=0; if(y<0)y=0;
  if(x>=w-1)x=w-1.0001;if(y>=h-1)y=h-1.0001;
  const l=x|0,t=y|0,i=t*w+l;
  x-=l;y-=t;
  return (1-y)*(a[i]+x*(a[i+1]-a[i]))+y*(a[i+w]+x*(a[i+w+1]-a[i+w]));
}
function resample(a,w,h,tw,th) {
  if(w===tw&&h===th)return a;
  const b=new Float32Array(tw*th);
  for(let y=0,i=0;y<th;y++)for(let x=0;x<tw;x++,i++)
    b[i]=sample(a,(x+.5)*w/tw-.5,(y+.5)*h/th-.5,w,h);
  return b;
}
export function makeCPU(canvas,image,params){
  const ctx=canvas.getContext('2d',{alpha:false});
  let w,h,dw,dh,u,v,m,n,p,q,div,spin,pigment,dye,next,frame,pixels,lut;
  let red,yellow,nextR,nextY,heat,warm,multi=false;
  const mixer=new Uint32Array(colors().buffer);
  let limit=810;
  function allocate(reset=false,blank=false){
    const [a,b,c,d]=dims(canvas,params.grid,false,limit);
    if(!reset&&a===w&&b===h&&c===dw&&d===dh)return;
    if(reset){
      u=new Float32Array(a*b);v=new Float32Array(a*b);
      dye=blank?new Float32Array(c*d):field(image,c,d);
      if(!blank){
        const init=velocity(a,b);
        for(let i=0;i<a*b;i++){u[i]=init[4*i];v[i]=init[4*i+1];}
      }
    }else {
      u=resample(u,w,h,a,b);v=resample(v,w,h,a,b);
      dye=resample(dye,dw,dh,c,d);
    }
    if(reset){
      multi=false;red=new Float32Array(c*d);yellow=new Float32Array(c*d);
      heat=new Float32Array(a*b);
    }else{
      red=resample(red,dw,dh,c,d);yellow=resample(yellow,dw,dh,c,d);
      heat=resample(heat,w,h,a,b);
    }
    nextR=new Float32Array(c*d);nextY=new Float32Array(c*d);warm=new Float32Array(a*b);
    w=a;h=b;dw=c;dh=d;
    m=new Float32Array(w*h);n=new Float32Array(w*h);
    p=new Float32Array(w*h);q=new Float32Array(w*h);
    spin=new Float32Array(w*h);div=new Float32Array(w*h);pigment=new Float32Array(w*h);
    next=new Float32Array(dw*dh);
    canvas.width=dw;canvas.height=dh;
    frame=ctx.createImageData(dw,dh);pixels=new Uint32Array(frame.data.buffer);
  }
  function curl(){
    for(let y=1;y<h-1;y++)for(let i=y*w+1,e=i+w-2;i<e;i++){
      spin[i]=.5*(v[i+1]-v[i-1]-u[i+w]+u[i-w]);
    }
  }
  function step(dt,inputs) {
    const W=w,H=h,t=dt*H;
    const decay=Math.exp(-dt*params.damping*1.6),confinement=dt*params.swirl*.163;
    const {walls,force,dist,hasWalls,hasSources}=params.layout.bake(W,H);
    const strength=params.force/6500;
    const [inkR,inkY]=params.ink, cooling=Math.exp(-dt*1.36);
    if((inkR||inkY)&&inputs.length)multi=true;
    curl();pigment.fill(0);
    for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
      if(hasWalls&&walls[i]){m[i]=n[i]=warm[i]=0;continue}
      const tx=x-u[i]*t*.5,ty=y-v[i]*t*.5;
      let bx=x-sample(u,tx,ty,W,H)*t,by=y-sample(v,tx,ty,W,H)*t;
      if(hasWalls&&dist[i]<=2+Math.abs(x-bx)+Math.abs(y-by)&&blocked(walls,W,H,x,y,bx,by)){bx=x;by=y;}
      warm[i]=sample(heat,bx,by,W,H)*cooling;
      let dx=0,dy=0;
      if(x>0&&x<W-1&&y>0&&y<H-1){
        dx=Math.abs(spin[i+W])-Math.abs(spin[i-W]);
        dy=Math.abs(spin[i-1])-Math.abs(spin[i+1]);
      }
      const f=confinement*spin[i]/(Math.sqrt(dx*dx+dy*dy)+1e-6);
      m[i]=sample(u,bx,by,W,H)*decay+f*dx;n[i]=sample(v,bx,by,W,H)*decay+f*dy;
      if(hasSources){m[i]+=dt*strength*force[4*i+1];n[i]+=dt*strength*force[4*i+2];}
      if(params.gravity||params.buoyancy){
        const d=dye[Math.floor((y+.5)*dh/H)*dw+Math.floor((x+.5)*dw/W)];
        n[i]+=dt*1.65*(params.gravity*d-params.buoyancy*warm[i]);
      }
    }
    for(const [cx,cy,fx,fy,r,amount] of inputs){
      const x0=cx*W-.5,y0=cy*H-.5,radius=r*H,rr=1/(radius*radius);
      const sx=Math.max(0,Math.floor(x0-radius*3)),ex=Math.min(W,Math.ceil(x0+radius*3));
      const sy=Math.max(0,Math.floor(y0-radius*3)),ey=Math.min(H,Math.ceil(y0+radius*3));
      for(let y=sy;y<ey;y++)for(let x=sx,i=y*W+x;x<ex;x++,i++){
        const d=Math.exp(-rr*((x-x0)*(x-x0)+(y-y0)*(y-y0)));
        if(hasWalls&&(walls[i]||(dist[i]<=2+Math.abs(x-x0)+Math.abs(y-y0)&&blocked(walls,W,H,x,y,x0,y0))))continue;
        m[i]+=fx*d;n[i]+=fy*d;pigment[i]+=amount*d;
      }
    }
    for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
      warm[i]=Math.min(1,warm[i]+Math.max(0,pigment[i])*1.25);
      const speed=m[i]*m[i]+n[i]*n[i];
      if(speed>4){const a=2/Math.sqrt(speed);m[i]*=a;n[i]*=a;}
    }
    for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
      if(hasWalls){
        if(walls[i]){p[i]=div[i]=0;continue}
        div[i]=.5*((x===W-1||walls[i+1]?-m[i]:m[i+1])-(x===0||walls[i-1]?-m[i]:m[i-1])+
        (y===H-1||walls[i+W]?-n[i]:n[i+W])-(y===0||walls[i-W]?-n[i]:n[i-W]));
        p[i]*=.78;continue;
      }
      div[i]=.5*((x===W-1?-m[i]:m[i+1])-(x===0?-m[i]:m[i-1])+
               (y===H-1?-n[i]:n[i+W])-(y===0?-n[i]:n[i-W]));
      p[i]*=.78;
    }
    [heat,warm]=[warm,heat];
    for(let k=0;k<params.jacobi;k++){
      for(let y=0;y<H;y++){
        const t=y===0?0:W,b=y===H-1?0:W,j=y*W,e=j+W-1;
        if(hasWalls){
          for(let i=j;i<=e;i++){
            q[i]=walls[i]?0:.25*((i===j||walls[i-1]?p[i]:p[i-1])+(i===e||walls[i+1]?p[i]:p[i+1])+
              (walls[i-t]?p[i]:p[i-t])+(walls[i+b]?p[i]:p[i+b])-div[i]);
          }
          continue;
        }
        q[j]=.25*(p[j]+p[j+1]+p[j-t]+p[j+b]-div[j]);
        for(let i=j+1;i<e;i++)q[i]=.25*(p[i-1]+p[i+1]+p[i-t]+p[i+b]-div[i]);
        q[e]=.25*(p[e-1]+p[e]+p[e-t]+p[e+b]-div[e]);
      }
      const a=p;p=q;q=a;
    }
    for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
      const sink=hasSources?force[4*i+3]:0;
      const a=sink>.15?Math.min(.22,dt*5)*strength:0;
      u[i]=(x===0||x===W-1||walls[i]||walls[i-1]||walls[i+1])?0:m[i]-.5*(p[i+1]-p[i-1])+a*force[i*4+1];
      v[i]=(y===0||y===H-1||walls[i]||walls[i-W]||walls[i+W])?0:n[i]-.5*(p[i+W]-p[i-W])+a*force[i*4+2];
      if(sink>0)pigment[i]-=dt*strength*.28*sink;
    }
    const fade=Math.exp(-dt*params.fade*.18),sh=dh*dt;
    // Compute the linear interpolation coefficients once per velocity
    // cell and scanline, so the dye loop only needs one texture sample.
    const width=dw,height=dh,source=dye,out=next,aU=u,aV=v,aD=pigment;
    const sx=W/width,sy=H/height;
    const R=red,Y=yellow,ro=nextR,yo=nextY;
    for(let y=0;y<height;y++){
      const posY=Math.max(0,Math.min(H-1.001,(y+.5)*sy-.5));
      const row=posY|0,fy=posY-row,by=row*W;
      let x=0;
      for(let col=0;col<W-1;col++){
        const j=by+col;
        const end=col===W-2?width:Math.ceil((col+1.5)/sx-.5);
        const leftU=aU[j]+fy*(aU[j+W]-aU[j]);
        const leftV=aV[j]+fy*(aV[j+W]-aV[j]);
        const leftD=aD[j]+fy*(aD[j+W]-aD[j]);
        const du=(aU[j+1]+fy*(aU[j+W+1]-aU[j+1])-leftU);
        const dv=(aV[j+1]+fy*(aV[j+W+1]-aV[j+1])-leftV);
        const dd=(aD[j+1]+fy*(aD[j+W+1]-aD[j+1])-leftD);
        const nearWall=hasWalls&&dist[j]<=4+sh*(sx*(Math.abs(leftU)+Math.abs(du))+sy*(Math.abs(leftV)+Math.abs(dv)));
        for(let i=y*width+x;x<end;x++,i++){
          let fx=(x+.5)*sx-.5-col;
          if(fx<0)fx=0;else if(fx>1)fx=1;
          let px=x-sh*(leftU+fx*du),py=y-sh*(leftV+fx*dv);
          if(px<0)px=0;else if(px>=width-1)px=width-1.001;
          if(py<0)py=0;else if(py>=height-1)py=height-1.001;
          if(nearWall){
            if(walls[Math.floor((x+.5)*sx)+Math.floor((y+.5)*sy)*W]){out[i]=ro[i]=yo[i]=0;continue}
            if(blocked(walls,W,H,(x+.5)*sx-.5,posY,(px+.5)*sx-.5,(py+.5)*sy-.5)){
              px=Math.min(x,width-1.001);py=Math.min(y,height-1.001);
            }
          }
          const col0=px|0,row0=py|0,k=col0+row0*width;
          px-=col0;py-=row0;
          const top=source[k]+px*(source[k+1]-source[k]);
          const bottom=source[k+width]+px*(source[k+width+1]-source[k+width]);
          const transported=(top+py*(bottom-top))*fade;
          const amount=leftD+fx*dd;
          const rate=1-Math.max(0,Math.min(.96,(transported-.54)*2.1));
          const a=transported+(amount>0?rate*amount:amount);
          const d=a<0?0:a>1?1:a;
          out[i]=d;
          if(multi){
            const extra=amount>0?amount:0;
            const scale=d>0?d/(transported+extra+1e-9):0;
            const l=k+width;
            const a0=R[k]+px*(R[k+1]-R[k]),a1=R[l]+px*(R[l+1]-R[l]);
            const b0=Y[k]+px*(Y[k+1]-Y[k]),b1=Y[l]+px*(Y[l+1]-Y[l]);
            ro[i]=scale*((a0+py*(a1-a0))*fade+extra*inkR);
            yo[i]=scale*((b0+py*(b1-b0))*fade+extra*inkY);
          }
        }
      }
    }
    if(multi){[red,nextR]=[nextR,red];[yellow,nextY]=[nextY,yellow];}
    const old=dye;dye=next;next=old;
  }
  function recolor(){lut=new Uint32Array(palette(params.mode==='vorticity'&&params.color==='blue'?'vorticity':params.color).buffer)}
  function render(){
    if(params.mode==='vorticity'){
      curl();
      for(let y=0,i=0;y<dh;y++)for(let x=0;x<dw;x++,i++){
        const c=sample(spin,(x+.5)*w/dw-.5,(y+.5)*h/dh-.5,w,h)*h;
        pixels[i]=lut[(128+127.5*c/(Math.abs(c)+1.85))|0];
      }
    } else if(multi&&params.color==='blue'){
      for(let i=0;i<dye.length;i++){
        const d=dye[i];pixels[i]=mixer[mixtureIndex(red[i],yellow[i],d)*256+((d*255+.5)|0)];
      }
    } else for(let i=0;i<dye.length;i++)pixels[i]=lut[(dye[i]*255+.5)|0];
    ctx.putImageData(frame,0,0);
  }
  allocate(true);recolor();render();
  return {step,render,budget(size){limit=size;allocate();render()},resize:()=>allocate(),reset:(empty=false)=>allocate(true,empty),recolor};
}
