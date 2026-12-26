import {rad,clamp,blend} from './geometry.js';
const {min,max,sin,cos,abs,exp}=Math;
const N=165,D=96,dx=1.36/(N-1),dz=1.12/(D-1);
const V=x=>clamp(Math.round((x+.56)/dz),0,D-1),X=x=>clamp(Math.round((x+.68)/dx),0,N-1);
// Bound occupied space by projecting the triangle mesh on two planes.
function envelope(mesh,axis){
  const source=mesh.points,faces=mesh.faces;
  const high=new Float32Array(N*D).fill(-1),low=new Float32Array(N*D).fill(1);
  const xs=new Float32Array(source.length),zs=new Float32Array(source.length);
  for(let i=0;i<source.length;i++){
    const v=source[i];xs[i]=(v[0]+.68)/dx;zs[i]=(v[axis]+.56)/dz;
    const j=V(v[axis])*N+X(v[0]),y=v[3-axis];
    high[j]=max(y,high[j]);low[j]=min(y,low[j]);
  }
  for(let k=0;k<faces.length;k+=3){
    const a=faces[k],b=faces[k+1],c=faces[k+2],x=xs[a],z=zs[a];
    const x1=xs[b]-x,x2=xs[c]-x,z1=zs[b]-z,z2=zs[c]-z,det=x1*z2-x2*z1;
    if(abs(det)<.00001)continue;
    const x0=max(0,Math.ceil(x+min(0,x1,x2))),x3=min(N-1,Math.floor(x+max(0,x1,x2)));
    const z0=max(0,Math.ceil(z+min(0,z1,z2))),z3=min(D-1,Math.floor(z+max(0,z1,z2)));
    for(let h=z0;h<=z3;h++)for(let j=x0;j<=x3;j++){
      const u=((j-x)*z2-(h-z)*x2)/det,v=((h-z)*x1-(j-x)*z1)/det;
      if(u<0||v<0||u+v>1)continue;
      const y=(1-u-v)*source[a][3-axis]+u*source[b][3-axis]+v*source[c][3-axis],i=h*N+j;
      high[i]=max(high[i],y);low[i]=min(low[i],y);
    }
  }
  return {high,low};
}
function route(field,lane,base,dir,length){
  const row=V(lane)*N,fieldRow=dir===1?field.high:field.low;
  const raw=new Float32Array(N),path=new Float32Array(N);
  let peak=0;
  for(let j=0;j<N;j++){
    raw[j]=max(0,dir*(fieldRow[row+j]-base));peak=max(peak,raw[j]);
  }
  const a=exp(-dx/.116),b=exp(-dx/length);
  for(let j=N-2;j>=0;j--)raw[j]=max(raw[j],raw[j+1]*a);
  for(let j=1;j<N;j++)raw[j]=max(raw[j],raw[j-1]*b);
  for(let j=0;j<N;j++){
    let q=0;
    for(let k=-8;k<=8;k++)q+=raw[clamp(j+k,0,N-1)]*(9-abs(k));
    path[j]=max(raw[j],q/81*1.09);
  }
  return {path,peak};
}
const count=206,start=-1.68,delta=.017;
function height({path},x,length){
  const u=(x+.68)/dx;
  if(u<0)return path[0]*exp((x+.68)/.116);
  if(u>=N-1)return path[N-1]*exp((.68-x)/length);
  return blend(path[u|0],path[(u|0)+1],u-(u|0));
}
export function windField(mesh,kind,angle){
  const above=envelope(mesh,2),beside=envelope(mesh,1),tracks=[];
  const foil=kind==='foil',ball=kind==='ball',car=kind==='gt'||kind==='track';
  const radius=ball?.198:foil?.077:0,center=ball?.245:foil?.325:0;
  const length=ball?.22:foil?.18:.32;
  const incidence=(foil||kind==='track')?Math.sin(angle*rad):0;
  const tail=ball?.18:foil?.34:kind==='user'?mesh.points.reduce((top,v)=>max(top,v[0]),-.5):.481;
  function track(y,z,vertical,order,amp){
    const dir=vertical?(y<center?-1:1):Math.sign(z),base=vertical?center:0;
    const wall=route(vertical?above:beside,vertical?z:y,base,dir,length);
    const routePos=new Float32Array(count*4);
    const initial=vertical?abs(y-base):abs(z);
    const gap=vertical?(radius||wall.peak*.79):wall.peak*.74;
    for(let k=0;k<count;k++){
      const x=start+delta*k,d=height(wall,x,length);
      const diverted=initial+d*exp(-initial/(gap+.055));
      let yy=vertical?base+dir*diverted:y,zz=vertical?z:dir*diverted;
      const wake=x-tail,factor=clamp((wake+.035)*5.25);
      if(foil)yy+=incidence*clamp(wake+.32)*.2*exp(-abs(y-center)*3);
      if(kind==='track')yy+=incidence*factor*.22*exp(-abs(yy-.27)*5);
      if(car&&vertical&&wake>0)yy-=min(.09,initial*.42)*(1-exp(-wake*5));
      const tick=k*4;
      routePos[tick]=x;routePos[tick+1]=max(.019,yy);routePos[tick+2]=zz;
      routePos[tick+3]=factor*exp(-max(0,wake-.4)*.9)*(.52+.7*min(1,wall.peak/.18))*(1+abs(incidence)*.86);
    }
    tracks.push({routePos,order,amp});
  }
  if(car||kind==='user'){
    for(let i=0;i<8;i++)track(.034+i*.065,0,true,i/7,i<5?1:.64);
    for(const s of [-1,1]){
      for(let j=0;j<3;j++)track(.05+.029*j,s*(.088+.088*j),false,.18+j*.17,.34);
      track(.17,s*.127,true,.4,.42);
    }
  }else{
    for(let i=0;i<10;i++)track(center+(i-4.5)*(foil?.056:.048),0,true,i/9,1);
    for(const s of [-1,1]){
      if(ball)for(let j=0;j<3;j++)track(center,s*(.035+.083*j),false,.32+j*.21,.54);
      else for(const sign of [-1,1])track(center+.086*sign,s*.284,true,.5+.23*sign,.62);
    }
  }
  return tracks;
}
const palettes={
  ice:[[74,210,255],[162,244,255],[91,187,255],[155,153,255]],
  prism:[[44,134,255],[24,245,218],[255,199,60],[255,83,125],[160,113,255]],
  white:[[207,231,255],[234,245,255]]
};
const colors=Object.fromEntries(Object.entries(palettes).map(([name,stops])=>[name,Array.from({length:256},(_,i)=>{
  const t=i/255*(stops.length-1),a=min(stops.length-2,t|0);
  return stops[a].map((v,k)=>blend(v,stops[a+1][k],t-a));
})]));
const frac=q=>q-Math.floor(q);
const strand=Array.from({length:20},(_,i)=>[Math.sqrt(frac(.3+i*.618)),i*2.4,sin(i*18.96),cos(i*2.67)]);

// Deterministic tracer field with a convected wake. Camera movements and
// seeking the timeline do not require replaying the entire experiment.
export function smokeTrails(view,cache,tracks,params,clock,fast=false){
  const {w,h,cx,cy,x,y,z,r,u,f,dist,focal}=view;
  const {depth,pixels}=cache;
  if(!cache.ink){
    cache.ink=new Float32Array(w*h);cache.tint=new Float32Array(w*h);
    cache.blur=new Float32Array(w*h);cache.output=new Uint32Array(w*h);
  }
  const {ink,tint,blur,output}=cache;
  output.set(pixels);
  if(params.speed===0||params.strength===0)return output;
  ink.fill(0);tint.fill(0);blur.fill(0);
  const dots=params.style==='dots',line=params.style==='line',smoke=!dots&&!line;
  const weight=clamp(focal/dist/640,.46,2.6),time=clock*params.speed/170;
  const t=params.swirl*.01*(.39+.61*params.speed/170);
  const n=dots?7:line?1:fast?7:18;
  const intensity=params.strength*.01*clamp(params.speed/37,.21,1);
  let xmin=w,xmax=0,ymin=h,ymax=0;
  for(let i=0;i<tracks.length;i++){
    const {routePos:p,order,amp}=tracks[i],inkHue=order*255;
    const power=intensity*amp*(dots?2.7:line?1.78:5.6)*weight/n;
    for(let j=0;j<n;j++){
      let last=0,xx=0,yy=0,dd=0;
      const [rho,phi,off,shift]=strand[j],phase=phi+i*1.6;
      for(let k=0;k<count;k++){
        const ix=k*4,X=p[ix],wake=p[ix+3],s=X-time*.73;
        const q=sin(s*11+off*1.5+i*.72),v=sin(s*23.8+shift*1.73+i*1.9+q*.74);
        const swirl=wake*t;
        const size=line?0:rho*(.0082+.013*wake+.005*q);
        const angle=phase+s*4+q+swirl*5,jitter=.0019*q+.002*v;
        const Y=max(.006,p[ix+1]+size*cos(angle)+jitter+(q*.074+v*.024+off*.025)*swirl);
        const Z=p[ix+2]+size*sin(angle)+jitter*.6+(.102*cos(s*9+shift*1.31+i*.72)+.027*v)*swirl;
        const ax=X-x,ay=Y-y,az=Z-z,d=dist-ax*f[0]-ay*f[1]-az*f[2];
        if(d<.15){last=0;continue}
        const a=focal/d,sx=cx+(ax*r[0]+az*r[2])*a,sy=cy-(ax*u[0]+ay*u[1]+az*u[2])*a;
        if(last&&min(xx,sx)<w&&max(xx,sx)>=0&&min(yy,sy)<h&&max(yy,sy)>=0){
          const dx=sx-xx,dy=sy-yy;
          const steps=min(64,1+(max(abs(dx),abs(dy))*(dots?.5:line?1.45:fast?.64:.86)|0));
          const phase=frac(3.57*s+off*2.01+i*.12+.17*q+.11*v);
          const pulse=exp(-55*(phase-.5)**2);
          const amount=power*(1+wake*.98)*(line?.47+2.9*pulse:dots?(phase<.077?4.4:0):.64+1.10*pulse+.20*v)*clamp((1.69-abs(X))/.45)*clamp((d-.16)/.46);
          if(amount>0)for(let m=0;m<steps;m++){
            const ratio=m/steps,bx=xx+ratio*dx,by=yy+ratio*dy;
            if(bx<0||by<0||bx>=w-1||by>=h-1)continue;
            const px=bx|0,py=by|0,id=py*w+px;
            if(dd+(d-dd)*ratio>depth[id])continue;
            if(px<xmin)xmin=px;if(px>xmax)xmax=px;if(py<ymin)ymin=py;if(py>ymax)ymax=py;
            const lx=bx-px,ly=by-py,A=amount*(1-lx)*(1-ly),B=amount*lx*(1-ly),C=amount*(1-lx)*ly,D=amount*lx*ly;
            ink[id]+=A;ink[id+1]+=B;ink[id+w]+=C;ink[id+w+1]+=D;
            tint[id]+=A*inkHue;tint[id+1]+=B*inkHue;tint[id+w]+=C*inkHue;tint[id+w+1]+=D*inkHue;
          }
        }
        last=1;xx=sx;yy=sy;dd=d;
      }
    }
  }
  const hues=colors[params.palette],radius=smoke?min(7,max(3,Math.round(weight*5))):2;
  xmin=max(1,xmin-8);xmax=min(w-2,xmax+8);ymin=max(1,ymin-8);ymax=min(h-2,ymax+8);
  for(let j=ymin;j<=ymax;j++){
    let sum=0;
    for(let i=xmin-radius;i<=xmax;i++){
      if(i+radius<w)sum+=ink[j*w+i+radius];
      if(i>radius)sum-=ink[j*w+i-radius-1];
      if(i>=xmin)blur[j*w+i]=sum/(radius*2+1);
    }
  }
  for(let j=ymin;j<=ymax;j++)for(let id=j*w+xmin,end=j*w+xmax;id<=end;id++){
    const v=ink[id]*3+ink[id-1]+ink[id+1]+ink[id-w]+ink[id+w];
    const aura=((blur[id-w*2]||0)+blur[id-w]+blur[id]+blur[id+w]+(blur[id+w*2]||0))*.2;
    const mass=v*.136+aura*(smoke?.83:.26);
    if(!(mass>.004))continue;
    const q=pixels[id],alpha=mass/(mass+.89);
    const wash=alpha*alpha*.57,lum=alpha*(1-wash),white=255*alpha*wash;
    const hue=v<.0002?88:clamp(((tint[id]*3+tint[id-1]+tint[id+1]+tint[id-w]+tint[id+w])/v)|0,0,255);
    const col=hues[hue],fade=1-alpha*.54;
    const R=min(255,(q&255)*fade+col[0]*lum+white),G=min(255,(q>>8&255)*fade+col[1]*lum+white),B=min(255,(q>>16&255)*fade+col[2]*lum+white);
    output[id]=0xff000000|R|(G<<8)|(B<<16);
  }
  return output;
}
