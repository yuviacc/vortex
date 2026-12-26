// Solid pass with a depth buffer shared by the smoke renderer.
import {clamp} from './geometry.js';
const {max,min,abs,floor}=Math;
export const finishes=[[247,79,24],[185,212,237],[48,133,255],[61,226,186],[189,121,255]];
export function projection(cam,w,h,cx,cy,scale,kind){
  const {right:r,up:u,forward:f,dist}=cam;
  const x=cam.x,y=cam.y+(kind==='foil'?.309:kind==='ball'?.241:kind==='user'?.218:.15),z=cam.z;
  return {w,h,cx,cy,x,y,z,r,u,f,dist,focal:scale*dist};
}
const pack=(r,g,b)=>0xff000000|min(255,r)|(min(255,g)<<8)|(min(255,b)<<16);
const sq=x=>x*x,fract=x=>x-floor(x),edge=x=>abs(fract(x+.5)-.5);
function studio(view,pixels,kind){
  const {w,h,cx,cy,x,y,z,r,u,f,dist,focal}=view;
  const ox=x+dist*f[0],oy=y+dist*f[1],oz=z+dist*f[2];
  const car=kind==='track'||kind==='gt';
  for(let j=0;j<h;j++){
    const t=(cy-j)/focal,ax=u[0]*t-f[0],ay=u[1]*t-f[1],az=u[2]*t-f[2];
    const d=-oy/ay,hit=d>0&&d<dist+6&&oy>.003;
    const streak=1.25/(1+sq((j-cy+.285*focal/dist)/(.235*focal/dist)));
    const fade=clamp((dist+5-d)*.36),foot=clamp(oy/(d*1.4),.025,1),weight=.125/(d/focal+.0001);
    for(let i=0;i<w;i++){
      const s=(i-cx)/focal,sky=streak/(1+sq(s*2.55));
      let red=2+7*sky,green=6+15*sky,blue=17+23*sky;
      if(hit){
        const fx=ox+d*(ax+r[0]*s),fz=oz+d*(az+r[2]*s),xx=abs(fx),zz=abs(fz);
        const pool=1/(1+sq(fx*.84)+sq(fz*1.37));
        const shadow=1-.96/(1+sq(sq(xx/(car?.496:.37)))+sq(sq(zz/(car?.212:.255))));
        const rim=1/(1+sq((zz-.62)*8)+sq(xx*.96)),light=.64*pool+.41*rim;
        const grid=clamp(1-edge(fx*8)*weight)+clamp(1-edge(fz*8)*weight*foot);
        const marking=xx<1.45&&abs(zz-.418)<.002&&(fract(fx*6)<.56)?1:0;
        const ticks=xx<1.4&&zz>.438&&zz<.438+(edge(fx*2)<.004?.045:.018)&&edge(fx*10)<.011?1:0;
        const track=max(0,1-abs(zz-.725)*140)/(1+sq(fx*.74));
        const lines=(12*grid*pool+26*marking+33*ticks+track*95)*min(1,.32+foot*2.8);
        const reflect=1/(1+sq(zz*13)+sq(fx*1.8));
        const v=(light*39+lines)*shadow;
        red+=fade*(v*.46+5*reflect);green+=fade*(v*.76+3*reflect);blue+=fade*v;
      }
      pixels[j*w+i]=pack(red,green,blue);
    }
  }
}
const metals=[[0,0,0],[9,21,35],[22,29,39],[27,31,38],[159,175,192],[7,11,19],[209,247,255],[255,26,35],[251,66,24],[78,88,101],[42,53,69]];
function shade(n,m,vx,vy,vz,paint,out,k){
  let a=n[3],b=n[4],c=n[5];
  const inv=1/Math.sqrt(vx*vx+vy*vy+vz*vz);
  vx*=inv;vy*=inv;vz*=inv;
  let dot=a*vx+b*vy+c*vz;
  if(dot<0){a=-a;b=-b;c=-c;dot=-dot}
  const rx=2*dot*a-vx,ry=2*dot*b-vy;
  const high=1/(1+sq((ry-.67+rx*.14)*13)),long=1/(1+sq((ry-.245+rx*.125)*38));
  const strip=1/(1+sq((ry-.94)*34)),panel=1/(1+sq((rx+.76)*18)+sq((ry-.46)*3.4));
  const rim=(1-dot)**3,key=clamp(-.43*a+.8*b+.37*c);
  const light=.36+.43*key+.28*max(b,0)+.11*max(-a,0);
  const gloss=m===0?1:m===1?.88:m===4?.9:m===9?.39:m===10?.27:m===2?.11:.025;
  const reflection=gloss*(high*96+long*145+strip*129+panel*177+rim*85+max(0,ry)*17);
  const base=m===0?paint:metals[m],diffuse=m===6||m===7?1:light;
  const ao=m===0||m===2?clamp(.58+n[1]*4,.56,1):1;
  out[k+3]=min(255,ao*(base[0]*diffuse+reflection*.78));
  out[k+4]=min(255,ao*(base[1]*diffuse+reflection*.95));
  out[k+5]=min(255,ao*(base[2]*diffuse+reflection*1.13));
}
export function drawSolid(view,mesh,paint,kind,cache){
  const {w,h,cx,cy,x,y,z,r,u,f,dist,focal}=view,{points,faces}=mesh;
  const {pixels,depth}=cache;
  depth.fill(1e4);studio(view,pixels,kind);
  const p=cache.work?.length>=6*points.length?cache.work:(cache.work=new Float32Array(points.length*6));
  for(let i=0;i<points.length;i++){
    const v=points[i],dx=v[0]-x,dy=v[1]-y,dz=v[2]-z;
    const d=dist-f[0]*dx-f[1]*dy-f[2]*dz,s=focal/max(d,.055),k=i*6;
    p[k]=cx+(r[0]*dx+r[2]*dz)*s;p[k+1]=cy-(u[0]*dx+u[1]*dy+u[2]*dz)*s;p[k+2]=d;
    shade(v,v[6],dist*f[0]-dx,dist*f[1]-dy,dist*f[2]-dz,paint,p,k);
  }
  for(let k=0;k<faces.length;k+=3){
    const ia=faces[k]*6,ib=faces[k+1]*6,ic=faces[k+2]*6;
    const x0=p[ia],x1=p[ib],x2=p[ic],y0=p[ia+1],y1=p[ib+1],y2=p[ic+1];
    const dx1=x1-x0,dx2=x2-x0,dy1=y1-y0,dy2=y2-y0,area=dx1*dy2-dx2*dy1;
    if(abs(area)<.001||min(p[ia+2],p[ib+2],p[ic+2])<.055)continue;
    const left=max(0,Math.ceil(min(x0,x1,x2))),right=min(w-1,floor(max(x0,x1,x2)));
    const top=max(0,Math.ceil(min(y0,y1,y2))),bottom=min(h-1,floor(max(y0,y1,y2)));
    if(left>right||top>bottom)continue;
    const du=dy2/area,dv=-dy1/area;
    for(let j=top;j<=bottom;j++){
      let b=(left-x0)*du-(j-y0)*dx2/area,c=(left-x0)*dv+(j-y0)*dx1/area;
      for(let i=left,l=j*w+i;i<=right;i++,l++,b+=du,c+=dv){
        const a=1-b-c;
        if(a<-.00001||b<-.00001||c<-.00001)continue;
        const d=a*p[ia+2]+b*p[ib+2]+c*p[ic+2];
        if(d>=depth[l])continue;
        depth[l]=d;
        pixels[l]=pack(a*p[ia+3]+b*p[ib+3]+c*p[ic+3],a*p[ia+4]+b*p[ib+4]+c*p[ic+4],a*p[ia+5]+b*p[ib+5]+c*p[ic+5]);
      }
    }
  }
}
export function buffers(w,h){return {pixels:new Uint32Array(w*h),depth:new Float32Array(w*h)}}
