// A material cross section consists of a closed ring of tracers. Neighbouring
// rings form deforming layers of smoke. As a layer stretches its mass is
// distributed over a larger projected area; folds concentrate the density.
import {colors,mixtureIndex} from './materials.js';
const TAU=2*Math.PI;
const STEPS=4096,table=Float32Array.from({length:STEPS},(_,i)=>Math.sin(TAU*i/STEPS));
const sin=a=>{const t=a*651.8986469,i=Math.floor(t);return table[i&4095]+(table[(i+1)&4095]-table[i&4095])*(t-i)};
const cos=a=>sin(a+1.570796327);
const N=48,dx=Float32Array.from({length:N},(_,i)=>cos(i*TAU/N)),dz=Float32Array.from({length:N},(_,i)=>sin(i*TAU/N));
function ring(){return {x:new Float32Array(N),y:new Float32Array(N),z:new Float32Array(N),prev:null}}
// Reserve a separate pool for the brush so a long stroke cannot erase
// the automatic plume. Both pools together fit in 16-bit element indices.
const SOURCE_LIMIT=920,MAX=1360;
export const patchLimit=N*MAX;
export function createPlume(params,cam){
  const rows=Array.from({length:MAX},ring);
  let tail=0,brush=0,serial=0,clock=0,spawn=0,burst=0;
  const ends=[null,null,null,null],lut=colors();
  const ts=1/43;
  function add(x,y,z,r,shape,vx,vy,vz,amount,prev,jet=0){
    const index=jet===1?SOURCE_LIMIT+(brush++%(MAX-SOURCE_LIMIT)):tail++%SOURCE_LIMIT;
    const q=rows[index];
    if(prev===q||!prev?.amount)prev=null;
    q.originY=jet===1?y:0;
    q.id=++serial;q.prev=prev;q.parent=prev?.id;q.birth=clock;q.amount=amount;
    q.first=-1;q.vx=vx;q.vy=vy;q.vz=vz;q.jet=jet;q.trail=1;
    const idx=(mixtureIndex(...params.ink,1)*256+121)*4;
    q.R=lut[idx]/255;q.G=lut[idx+1]/255;q.B=lut[idx+2]/255;
    for(let i=0;i<N;i++){
      const a=TAU*i/N;
      const rr=r*(1+.18*cos(a*3+shape)+.105*sin(a*5-shape*1.7)+.068*sin(a*9+.84*shape));
      const size=jet===2?.75*r+.25*rr:rr;
      q.x[i]=x+size*dx[i];q.y[i]=y+size*(jet===2?.04:.14)*cos(shape+4*a);q.z[i]=z+size*dz[i];
    }
    return q;
  }
  function puff(cx,cy,cz,size,vx,vy,vz,weight,angle,torus=false){
    let last=null;
    const n=torus?26:7;
    for(let j=0;j<=n;j++){
      const a=torus?TAU*j/n:Math.PI*(j/n-.5);
      const r=torus?size*(1+.24*cos(a)):size*cos(a);
      const q=add(cx,cy+size*(torus?.24:1)*sin(a),cz,r,angle,vx,vy,vz,weight,last,torus?2:1);
      last=q;
    }
  }
  function automatic(t){
    const force=params.force/6500;
    if(params.source==='rings'){
      if(t>=burst){
        burst=t+1.47;
        puff(.068*sin(t*1.4),-.32,.045*cos(t*1.4),.142,.026*sin(t),.19*force,0,.00155,t*2.5,true);
      }
      return;
    }
    for(let j=0;j<3;j++){
      const a=t*2.2+j*2.094;
      const twin=params.source==='twin';
      if(twin&&j===2)break;
      const sign=j===0?1:-1;
      const x=twin?sign*.156:.023*cos(a)+.046*sin(t*2.67);
      const z=twin?sign*.069:.030*sin(a)+.033*cos(t*2.41);
      const r=twin?.042:.034+j*.010;
      const vx=(twin?-sign*.28:.075*cos(a)+.086*sin(t*3.2))*force;
      const vz=(twin?-sign*.084:.104*sin(a))*force;
      const q=add(x,-.372+.009*sin(4*t),z,r,t*3.1+1.21*j,vx,(.195+.052*cos(a))*force,vz,.00096*(twin?1.38:1),ends[j]);
      q.birth=t;q.first=Math.max(0,clock-t);
      ends[j]=q;
    }
  }
  function step(dt,inputs,auto){
    clock+=dt;
    if(!auto){ends.fill(null);spawn=0}
    else{
      spawn+=dt;
      while(spawn>=ts){
        spawn-=ts;automatic(clock-spawn);
      }
    }
    for(const [a,b,u,v,r,paint] of inputs){
      if(paint<=0)continue;
      const [x,y,z]=cam.toWorld(a,b),s=1/cam.scale;
      const right=cam.right,up=cam.up;
      const impulse=i=>(right[i]*u-up[i]*v)*.95*s;
      const width=s*r*1.32;
      puff(x,y,z,width,impulse(0),impulse(1),impulse(2),Math.min(.0031,.00039+paint*.0029)*(width/.044)**1.55,clock*4);
    }
    const S=params.swirl/34,T=clock;
    const fall=.49*params.gravity,hot=.5*params.buoyancy;
    const dissipation=Math.exp(-dt*(.035+params.fade*.48));
    const resistance=Math.exp(-(1.58+params.damping*3)*dt);
    for(let j=0;j<MAX;j++){
      const q=rows[j];if(!q.amount)continue;
      const age=T-q.birth;
      const elapsed=q.first>=0?q.first:dt;
      q.first=-1;
      if(age>=7||q.trail<.007){q.amount=0;continue}
      q.trail*=dissipation;
      const X=q.x,Y=q.y,Z=q.z;
      const driftX=q.vx,driftZ=q.vz;
      const base=q.vy+(.146+hot/(1+age*.7))/(1+.058*age)-fall;
      const curl=S*(q.jet===2?.32:.94)*Math.min(1,.18+age*1.12);
      const roll=.6*S/(1+age*.5);
      q.vx*=resistance;q.vy*=resistance;q.vz*=resistance;
      for(let i=0;i<N;i++){
        const x=X[i],y=Y[i],z=Z[i];
        // Six transverse shears give a solenoidal, multiscale stirring field.
        const a=sin(8.3*y-T*1.18+1.6*cos(8*z+T*.77))+.52*cos(21*y+15*z-T*3)
                 +.22*sin(45*z-26*y+T*4.7)+.09*cos(94*y+43*z-T*9.7);
        const b=cos(11.7*x+T*.85+1.48*sin(10*z-T*.69))+.54*sin(26*z+17*x+T*1.9)
                 +.23*cos(42*x-32*z+T*4.2)+.09*sin(44*x+102*z-T*3.1);
        const c=cos(9.4*y-T*1.5+1.7*sin(7*x+T*.6))+.48*sin(21*y-19*x-T*2.8)
                 +.24*cos(38*x+38*y-T*3.9)+.09*sin(75*x+55*y-T*10.5);
        X[i]=x+elapsed*(driftX+curl*a*.119-roll*z-.082*x);
        Y[i]=y+elapsed*(base+curl*b*.106);
        Z[i]=z+elapsed*(driftZ+curl*c*.11+roll*x-.082*z);
      }
    }
  }
  // Perspective divide, depth weighting and a soft vertical boundary.
  // Projected sections are shared by the two rendering paths.
  function project(w,h){
    const {right:R,up:U,forward:F,cx,cy,dist,scale}=cam;
    const f=h*scale*dist,focus=w*cx,center=h*cy;
    const ready=[];
    for(let j=0;j<MAX;j++){
      const q=rows[j];if(!q.amount)continue;
      const age=clock-q.birth;
      q.density=q.amount*q.trail*Math.min(1,(7-age)*1.8)*Math.min(1,age*10+(q.jet===1?.25:0));
      if(!q.px){q.px=new Float32Array(N);q.py=new Float32Array(N);q.weight=new Float32Array(N)}
      const X=q.x,Y=q.y,Z=q.z;
      for(let i=0;i<N;i++){
        const x=X[i]-cam.x,y=Y[i]-cam.y,z=Z[i]-cam.z;
        const d=dist-x*F[0]-y*F[1]-z*F[2],s=f/Math.max(.135,d);
        q.px[i]=focus+(x*R[0]+z*R[2])*s;
        q.py[i]=center-(x*U[0]+y*U[1]+z*U[2])*s;
        const fade=Math.min(1,Math.max(0,(.64-Math.abs(Y[i]-q.originY))*3.85),Math.max(0,(d-.135)*8));
        q.weight[i]=s*s*fade*Math.max(.18,1+(dist-d)*1.1);
      }
      if(q.prev?.id===q.parent&&q.prev?.amount)ready.push(q);
    }
    return ready;
  }
  function reset(empty=false){
    for(const q of rows)q.amount=0;
    ends.fill(null);clock=0;spawn=0;burst=0;tail=0;brush=0;
    if(!empty)for(let j=0;j<100;j++)step(2*ts,[],true);
  }
  return {step,project,reset};
}
