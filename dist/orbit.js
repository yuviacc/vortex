const TAU=2*Math.PI,DEG=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const shortest=a=>Math.atan2(Math.sin(a),Math.cos(a));
const angles={front:[0,0],right:[90,0],back:[180,0],left:[-90,0],top:[0,90],bottom:[0,-90],iso:[42,29],home:[-18,8]};
// Right-handed world, y up. The target lies on the brush plane, so
// drawing and zooming use the very same perspective projection as the smoke.
export class Orbit {
  yaw=-18*DEG; pitch=8*DEG; zoom=1; x=0; y=0; z=0;
  spin=false;speed=12;held=false;
  goal={yaw:this.yaw,pitch:this.pitch,zoom:1,x:0,y:0,z:0};
  constructor(){this.layout(1.5,.59,.46,1)}
  layout(aspect,cx,cy,fit){
    this.aspect=aspect;this.goal.cx=this.cx=cx;this.cy=cy;this.fit=fit;this.basis();
  }
  basis(){
    const a=Math.cos(this.yaw),b=Math.sin(this.yaw),p=Math.cos(this.pitch),q=Math.sin(this.pitch);
    this.right=[a,0,-b];this.up=[-b*q,p,-a*q];this.forward=[b*p,q,a*p];
    this.scale=this.zoom*this.fit;
    this.dist=1.82/Math.pow(this.zoom,.4);
  }
  toWorld(sx,sy){
    const dx=(sx-this.cx)*this.aspect/this.scale,dy=(this.cy-sy)/this.scale;
    return this.right.map((v,i)=>[this.x,this.y,this.z][i]+dx*v+dy*this.up[i]);
  }
  project(x,y,z){
    x-=this.x;y-=this.y;z-=this.z;
    const d=v=>v[0]*x+v[1]*y+v[2]*z;
    const s=this.scale*this.dist/(this.dist-d(this.forward));
    return [this.cx+d(this.right)*s/this.aspect,this.cy-d(this.up)*s];
  }
  aim(view){
    const [a,p]=this.poses?.[view]||angles[view];
    this.goal.yaw=this.yaw+shortest(a*DEG-this.yaw);this.goal.pitch=p*DEG;
    if(view==='home')Object.assign(this.goal,{x:0,y:0,z:0,zoom:1});
    this.spin=false;
  }
  turn(dx,dy){
    this.goal.yaw-=dx*TAU;
    this.goal.pitch=clamp(this.goal.pitch+dy*Math.PI,-Math.PI/2,Math.PI/2);
  }
  translate(ax,ay){
    const t=this.goal;
    t.x-=ax*this.right[0]+ay*this.up[0];t.y-=ax*this.right[1]+ay*this.up[1];t.z-=ax*this.right[2]+ay*this.up[2];
    const k=Math.max(1,Math.hypot(t.x,t.y,t.z)/.82);t.x/=k;t.y/=k;t.z/=k;
  }
  pan(dx,dy){this.translate(dx*this.aspect/(this.fit*this.goal.zoom),-dy/(this.fit*this.goal.zoom))}
  magnify(factor,sx=this.cx,sy=this.cy){
    if(this.anchor)[sx,sy]=this.anchor(sx,sy);
    const old=this.goal.zoom;
    const next=clamp(old*factor,.55,3.2);
    const offset=(1/next-1/old)/this.fit;
    this.translate((sx-this.cx)*this.aspect*offset,(this.cy-sy)*offset);
    this.goal.zoom=next;
  }
  tick(dt,instant=false){
    let changed=false;
    if(this.spin&&!this.held)this.goal.yaw+=dt*this.speed*DEG;
    const alpha=instant?1:1-Math.exp(-dt*(this.held?35:12));
    for(const key of ['yaw','pitch','zoom','x','y','z','cx']){
      const d=this.goal[key]-this[key];
      if(!d)continue;
      this[key]=Math.abs(d)<.00005?this.goal[key]:this[key]+d*alpha;changed=true;
    }
    if(Math.abs(this.yaw)>TAU*2){
      const offset=Math.round(this.yaw/TAU)*TAU;
      this.yaw-=offset;this.goal.yaw-=offset;
    }
    if(changed)this.basis();
    return changed;
  }
}

