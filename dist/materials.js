// Normalized red/yellow/blue pigment mixtures. Blue is the remaining fraction.
export const inks=[
  ['Azure','#298aff',0,0],['Violet','#ac72ff',.45,0],
  ['Crimson','#ff486b',1,0],['Tangerine','#ff903f',.53,.47],
  ['Lemon','#ffe461',0,1],['Jade','#26d8a0',0,.50]
];
// A lookup table keeps the nonlinear artist's mixing model identical across
// WebGL and software rendering. Index = (yellow*33 + red)*256 + density.
import {palette} from './model.js';
let chart;
export function colors(){
  if(chart)return chart;
  const base=palette();
  chart=new Uint8Array(33*33*256*4);
  for(let j=0;j<=32;j++)for(let i=0;i<=32;i++){
    const sum=Math.max(i+j,32),r=i/sum,y=j/sum,b=1-y-r;
    const weights=[r*r,y*y,b*b,2*r*y,2*b*y,2*b*r];
    const hue=[0,0,0];
    const anchors=[[255,33,72],[255,224,25],[8,110,248],[255,93,0],[0,255,121],[139,26,255]];
    weights.forEach((w,k)=>anchors[k].forEach((v,c)=>hue[c]+=w*v));
    const m=255/Math.max(...hue);
    const sat=1-Math.min(1,12*r*y*b);
    const mix=Math.min(1,3*(r+y));
    for(let k=0;k<256;k++){
      const t=k/255,high=Math.pow(t,3.5)*.42,shade=Math.min(1,Math.pow(t*1.86,1.28));
      const offset=4*((j*33+i)*256+k);
      for(let c=0;c<3;c++){
        const h=(hue[c]*m*sat+135*(1-sat))*shade;
        const toned=(h+[1,4,16][c]*(1-shade))*(1-high)+255*high;
        chart[offset+c]=Math.min(255,Math.round(base[k*4+c]*(1-mix)+toned*mix));
      }
      chart[offset+3]=255;
    }
  }
  return chart;
}
export function mixtureIndex(r,y,d){
  if(d<.0001)return 0;
  const scale=32/d;
  return Math.min(32,(r*scale+.5)|0)+Math.min(32,(y*scale+.5)|0)*33;
}

// Each tool stroke is stored in normalized coordinates, independent of
// solver resolution. The same geometry drives the drawing and the physics.
export class Layout{
  shapes=[]; version=0; saved=null;
  add(type,x,y,r){
    const item={type,r,points:[[x,y]]};
    this.shapes.push(item);this.version++;
    return item;
  }
  extend(item,x,y){
    if(item.type==='wall'||item.type==='erase')item.points.push([x,y]);
    else item.points[0]=[x,y];
    this.version++;
  }
  undo(){this.shapes.pop();this.version++}
  reset(){this.shapes=[];this.version++}
  get points(){
    const nodes=[];
    for(const q of this.shapes){
      if(q.type==='erase'){
        for(let i=nodes.length-1;i>=0;i--){
          const [x,y]=nodes[i].points[0];
          if(q.points.some(([a,b])=>Math.hypot((x-a)*this.aspect,y-b)<q.r+.025))nodes.splice(i,1);
        }
      }else if(q.type!=='wall')nodes.push(q);
    }
    return nodes;
  }
  bake(w,h){
    if(this.saved&&this.saved.w===w&&this.saved.h===h&&this.saved.rev===this.version)return this.saved;
    const walls=new Uint8Array(w*h),force=new Float32Array(w*h*4);
    this.aspect=w/h;
    for(const {type,r,points} of this.shapes){
      if(type!=='wall'&&type!=='erase')continue;
      const on=type==='wall'?1:0;
      const radius=Math.max(on?1.6:2.1,r*h),rr=radius*radius;
      let a=points[0][0]*w,b=points[0][1]*h;
      for(const [x,y] of points){
        const dx=x*w-a,dy=y*h-b;
        const n=1+Math.floor(Math.hypot(dx,dy)/(.45*radius));
        for(let k=0;k<=n;k++){
          const cx=a+dx*k/n-.5,cy=b+dy*k/n-.5;
          const left=Math.max(0,Math.ceil(cx-radius)),right=Math.min(w-1,cx+radius);
          const top=Math.max(0,Math.ceil(cy-radius)),bottom=Math.min(h-1,cy+radius);
          for(let v=top;v<=bottom;v++)for(let u=left;u<=right;u++)
            if((u-cx)**2+(v-cy)**2<=rr)walls[u+v*w]=on;
        }
        a=x*w;b=y*h;
      }
    }
    const sources=this.points;
    if(sources.length||walls.includes(1)){
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
        if(walls[i]){force[i*4]=1;continue}
        for(const node of sources){
          const [cx,cy]=node.points[0],r=node.r;
          const dx=((x+.5)/w-cx)*(w/h),dy=(y+.5)/h-cy,d2=dx*dx+dy*dy;
          if(d2>8*r*r)continue;
          if(node.type==='vortex'){
            const s=2*Math.exp(-d2/(r*r))/r;
            force[i*4+1]-=s*dy;force[i*4+2]+=s*dx;
          }else{
            // A drain removes both volume and dye after projection.
            const current=Math.exp(-d2/(r*r))/(Math.sqrt(d2)+.016);
            force[i*4+3]+=current;
            force[i*4+1]-=.8*dx*current;force[i*4+2]-=.8*dy*current;
          }
        }
      }
    }
    // A lower bound on the distance to the nearest obstacle allows traces
    // through open water to skip ray tests altogether.
    const dist=new Uint16Array(w*h);
    dist.fill(65000);
    if(walls.includes(1)){
      for(let i=0;i<dist.length;i++){
        if(walls[i])dist[i]=0;
        else dist[i]=Math.min(i%w?dist[i-1]+1:65000,i>=w?dist[i-w]+1:65000);
      }
      for(let i=dist.length-1;i>=0;i--)
        dist[i]=Math.min(dist[i],(i+1)%w?dist[i+1]+1:65000,i+w<dist.length?dist[i+w]+1:65000);
    }
    return this.saved={w,h,rev:this.version,walls,force,dist,hasWalls:walls.includes(1),hasSources:sources.length>0};
  }
  drawWalls(canvas){
    const w=canvas.width,h=canvas.height;
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,w,h);
    this.aspect=w/h;
    ctx.lineCap=ctx.lineJoin='round';
    for(const {type,r,points} of this.shapes){
      if(type!=='wall'&&type!=='erase')continue;
      ctx.globalCompositeOperation=type==='wall'?'source-over':'destination-out';
      const grid=this.saved?.h||144;
      const radius=Math.max(1.6*h/grid,r*h)+h/grid*.48;
      ctx.beginPath();ctx.moveTo(points[0][0]*w,points[0][1]*h);
      for(const [x,y] of points)ctx.lineTo(x*w,y*h);
      ctx.lineWidth=2*radius+2;ctx.strokeStyle='#95d9f9';ctx.stroke();
      ctx.lineWidth=2*radius;ctx.strokeStyle='#101e34';ctx.stroke();
      ctx.lineWidth=1.2;ctx.strokeStyle='#395572';ctx.stroke();
    }
    ctx.globalCompositeOperation='source-over';
  }
  // The editing surface is never passed to the photo or video compositor.
  drawMarkers(canvas){
    const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,w,h);
    for(const item of this.points){
      const [x,y]=item.points[0],drain=item.type==='drain';
      ctx.save();ctx.translate(x*w,y*h);
      const size=Math.max(10,Math.min(18,h*.022));
      ctx.scale(size/16,size/16);
      ctx.beginPath();ctx.arc(0,0,16,0,2*Math.PI);
      ctx.fillStyle='#051022e8';ctx.fill();ctx.lineWidth=1.5;
      ctx.strokeStyle=drain?'#ffa388':'#7ee7ff';ctx.stroke();
      ctx.beginPath();
      if(drain){
        ctx.arc(0,0,6.5,0,Math.PI*2);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,2,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill();
      }else{
        for(let k=0;k<76;k++){const a=k*.15;ctx.lineTo(Math.cos(a)*k*.14,Math.sin(a)*k*.14)}
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
// Backtrace in subcell steps to prevent tunnelling across even thin walls.
export function blocked(walls,w,h,x,y,tx,ty){
  const dx=tx-x,dy=ty-y,n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*1.25);
  for(let k=1;k<=n;k++){
    const u=Math.max(0,Math.min(w-1,(x+k*dx/n+.5)|0));
    const v=Math.max(0,Math.min(h-1,(y+k*dy/n+.5)|0));
    if(walls[v*w+u])return true;
  }
  return false;
}
