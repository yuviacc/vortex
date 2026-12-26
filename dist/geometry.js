// World units are the car length. Y points up. Flow travels toward positive X.
export const TAU=Math.PI*2,rad=Math.PI/180,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const blend=(a,b,t)=>a+(b-a)*t;
const {sin,cos,abs,sqrt}=Math;
const sub=(p,q)=>[p[0]-q[0],p[1]-q[1],p[2]-q[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{const d=Math.hypot(...v)||1;return v.map(c=>c/d)};
const mix=(a,b,t)=>a.map((v,j)=>blend(v,b[j],t));
function curve(v,x){
  let i=0;while(i<v.length-2&&x>v[i+1][0])i++;
  const [x0,a]=v[i],[x1,b]=v[i+1],t=clamp((x-x0)/(x1-x0));
  const left=v[Math.max(0,i-1)],right=v[Math.min(i+2,v.length-1)];
  return blend(a,b,t*t*(3-2*t))+t*(1-t)*(x1-x0)*((1-t)*(b-left[1])/(x1-left[0])-t*(right[1]-a)/(right[0]-x0));
}
class Mesh{
  points=[];faces=[];
  tri(a,b,c,m){
    const n=unit(cross(sub(b,a),sub(c,a))),i=this.points.length;
    for(const p of [a,b,c])this.points.push([...p,...n,m]);
    this.faces.push(i,i+1,i+2);
  }
  panel(a,b,c,d,m){this.tri(a,b,c,m);this.tri(a,c,d,m)}
  surface(nx,ny,fn,m){
    const start=this.points.length,stride=nx+1,v=[];
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)v.push(fn(i/nx,j/ny));
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const k=i+j*stride,du=sub(v[k+(i<nx?1:0)],v[k-(i?1:0)]),dv=sub(v[k+(j<ny?stride:0)],v[k-(j?stride:0)]);
      this.points.push([...v[k],...unit(cross(du,dv)),m]);
      if(i&&j){
        const p=k+start;
        this.faces.push(p-stride-1,p-stride,p,p-stride-1,p,p-1);
      }
    }
  }
  strut(a,b,r,mat,sides=6,end=r){
    const d=unit(sub(b,a)),u=unit(cross(d,abs(d[1])>.92?[1,0,0]:[0,1,0])),v=cross(d,u);
    this.surface(sides,1,(t,k)=>mix(a,b,k).map((c,i)=>c+blend(r,end,k)*(u[i]*cos(t*TAU)+v[i]*sin(t*TAU))),mat);
  }
  line(n,fn,r,m){
    let a=fn(0);
    for(let j=1;j<=n;j++){const b=fn(j/n);this.strut(a,b,r,m,4);a=b}
  }
  box(x,y,z,l,h,w,m,angle=0){
    const p=(i,j,k)=>[x+(l*i*cos(angle)-h*j*sin(angle))*.5,y+(h*j*cos(angle)+l*i*sin(angle))*.5,z+w*k*.5];
    for(const s of [-1,1]){
      this.panel(p(s,-1,-1),p(s,1,-1),p(s,1,1),p(s,-1,1),m);
      this.panel(p(1,s,-1),p(1,s,1),p(-1,s,1),p(-1,s,-1),m);
      this.panel(p(-1,-1,s),p(1,-1,s),p(1,1,s),p(-1,1,s),m);
    }
  }
  oval(x,y,z,a,b,c,m,nu=24,nv=10){
    this.surface(nu,nv,(u,v)=>{
      const theta=TAU*u,phi=(v-.5)*3.14;
      return [x+a*cos(theta)*cos(phi),y+b*sin(phi),z+c*sin(theta)*cos(phi)];
    },m);
  }
}
const PAINT=0,GLASS=1,CARBON=2,RUBBER=3,ALLOY=4,BLACK=5,LAMP=6,RED=7,BRAKE=8,STEEL=9,TRIM=10;
function wheel(m,x,s,z){
  const pt=(r,t,d)=>[x+cos(t)*r,.084+sin(t)*r,s*(z+d)];
  const circle=(ra,rb,za,zb,mat,n=40)=>m.surface(n,1,(u,v)=>pt(blend(ra,rb,v),u*TAU,blend(za,zb,v)),mat);
  circle(.071,.083,-.063,-.056,RUBBER);
  circle(.083,.083,-.056,-.008,RUBBER);
  circle(.083,.079,-.008,-.001,RUBBER);
  circle(.079,.063,-.001,.001,RUBBER);
  circle(.075,.0745,0,.0008,BLACK);
  circle(.063,.061,0,.002,ALLOY);
  circle(.061,.059,.002,.0025,TRIM);
  circle(.059,.056,.0025,0,STEEL);
  circle(.056,.056,0,-.04,CARBON);
  circle(.056,0,-.04,-.04,BLACK);
  circle(.048,.016,-.013,-.013,STEEL);
  circle(.017,0,-.012,-.012,CARBON);
  circle(.072,0,-.062,-.062,BLACK);
  for(let j=0;j<30;j++){
    const a=j*TAU/30;
    m.strut(pt(.040,a,-.012),pt(.044,a+.036,-.012),.00115,CARBON,3);
  }
  m.box(x+(x>0?-.037:.037),.088,s*(z-.009),.016,.045,.009,BRAKE);
  for(let j=0;j<5;j++){
    const a=j*TAU/5+.12;
    for(const dir of [-1,1]){
      const b=a+dir*.246;
      m.panel(pt(.011,a-dir*.19,-.004),pt(.059,b-.038,.002),pt(.059,b+.038,.002),pt(.016,a+dir*.18,-.002),TRIM);
      m.strut(pt(.016,a+dir*.13,.0001),pt(.058,b,.002),.00165,ALLOY,4,.00105);
    }
  }
  circle(.013,.011,-.002,.002,TRIM,20);circle(.011,0,.002,.002,BLACK,20);
  circle(.004,0,.0025,.0025,ALLOY,14);
  for(let i=0;i<5;i++)m.strut(pt(.008,i*TAU/5,.001),pt(.008,i*TAU/5,.003),.00155,ALLOY,4,.0001);
}
function wing(m,angle){
  const a=angle*rad;
  const fp=(u,v,y=0)=>[.433+.093*(u-.5)*cos(a)-y*sin(a),.261+.093*(u-.5)*sin(a)+y*cos(a)-.006*sin(Math.PI*u),v*.226];
  for(const s of [-1,1]){
    m.box(.424,.211,s*.117,.018,.096,.008,CARBON,-.14);
    m.box(.435,.26,s*.222,.115,.045,.005,CARBON,a);
    m.line(3,t=>fp(t,s,.018),.002,PAINT);
    m.surface(16,2,(u,v)=>fp(u,v*2-1,s*.004),CARBON);
  }
  m.surface(1,1,(u,v)=>fp(0,v*2-1,(u-.5)*.008),STEEL);
  m.surface(1,1,(u,v)=>fp(1,v*2-1,(u-.5)*.008),PAINT);
}
function car(m,gt){
  const width=x=>curve([[-.5,.147],[-.47,.191],[-.323,.209],[-.191,.195],[.03,.183],[.19,.201],[.31,.216],[.445,.209],[.5,.19]],x);
  const hood=x=>curve([[-.5,.088],[-.47,.105],[-.39,.126],[-.25,.141],[-.165,.145],[.06,.142],[.245,.154],[.36,.16],[.5,.178]],x);
  const shoulder=x=>curve([[-.5,.084],[-.45,.117],[-.39,.156],[-.31,.192],[-.27,.19],[-.13,.148],[.025,.141],[.15,.158],[.29,.197],[.37,.191],[.49,.169],[.5,.161]],x);
  const arch=x=>{const d=abs(abs(x)-.30);return d<.093?.084+sqrt(.093**2-d*d):d<.099?blend(.084,.026,(d-.093)/.006):.026};
  const cap=(x,t)=>{
    const v=abs(t),y=blend(hood(x),shoulder(x),v**4*(5-4*v))+.006*sin(v*Math.PI)-.005*v**16;
    return [x,y,t*width(x)*.973];
  };
  const side=(x,v,s)=>{
    const h=shoulder(x)-.005,base=Math.min(arch(x),h-.002);
    return [x,blend(h,base,v),s*width(x)*(.973+.036*sin(Math.PI*v**.6)-.042*v*v)];
  };
  m.surface(86,42,(u,v)=>cap(u-.5,2*v-1),PAINT);
  for(const s of [-1,1]){
    m.surface(166,10,(u,v)=>side(u-.5,v,s),PAINT);
    for(const center of [-.3,.3]){
      const edge=(u,d)=>{
        const x=center+.094*cos(Math.PI*u);
        return [x,.084+.094*sin(Math.PI*u),s*(width(x)*.993+d)];
      };
      m.surface(36,1,(u,v)=>edge(u,-.062*v),BLACK);
      m.line(36,u=>edge(u,.001),.002,TRIM);
      wheel(m,center,s,center<0?.209:.216);
    }
    m.box(0,.026,s*.184,.399,.02,.032,CARBON);
    m.box(.003,.034,s*.20,.383,.003,.002,PAINT);
    if(!gt){
      m.panel([.062,.05,s*.195],[.177,.133,s*.204],[.196,.144,s*.209],[.174,.057,s*.204],BLACK);
      m.strut([.06,.053,s*.196],[.185,.14,s*.208],.0022,TRIM,5);
    }
    m.line(18,t=>{const p=side(-.195+.377*t,.16,s);p[2]+=s*.001;return p},.0013,TRIM);
    m.line(8,t=>{const p=side(-.165+.018*t,.16+.78*t,s);p[2]+=s*.001;return p},.001,BLACK);
    m.strut([.061,.13,s*.192],[.096,.133,s*.194],.002,BLACK);
    if(!gt)m.surface(8,4,(u,v)=>{const p=cap(-.35+.12*u,s*(.33+.175*v-.065*u));p[1]+=.002;return p},CARBON);
    const light=(u,v)=>{const p=cap(-.49+.077*u+.018*v,s*(.655+.232*u+.065*v));p[1]+=.0035;return p};
    m.surface(12,3,light,BLACK);
    for(const k of [.22,.7])m.line(10,t=>{const p=light(t,k);p[1]+=.002;return p},.0026,LAMP);
  }
  m.box(0,.032,0,.94,.014,.30,CARBON);
  for(const s of [-1,1]){
    m.surface(32,6,(u,v)=>{
      const p=cap(s*.5,u*2-1);
      return [p[0]+s*.007*sin(v*Math.PI),blend(p[1],.024,v),p[2]*(1+.03*sin(v*Math.PI))];
    },PAINT);
  }
  m.box(-.486,.019,0,.062,.009,.363,CARBON);
  m.panel([-.509,.03,-.078],[-.509,.074,-.099],[-.509,.074,.099],[-.509,.03,.078],BLACK);
  for(let j=0;j<5;j++)m.box(-.5095,.04+.006*j,0,.001,.001,.167,TRIM);
  for(const s of [-1,1]){
    m.box(-.506,.05,s*.124,.009,.044,.04,CARBON);
    for(let j=0;j<3;j++)m.box(-.512,.036+.012*j,s*.124,.002,.0025,.034,TRIM);
    m.box(-.512,.078,s*.122,.003,.004,.041,LAMP);
    m.box(.504,.129,s*.108,.01,.036,.147,BLACK);
    m.box(.51,.139,s*.116,.004,.006,.139,RED);
    m.box(.506,.066,s*.12,.008,.038,.112,BLACK);
  }
  m.box(.486,.034,0,.04,.032,.37,CARBON);
  for(let j=-4;j<=4;j++)m.box(.484,.035,j*.042,.073,.047,.004,BLACK,.16);
  m.box(.51,.135,0,.004,.003,.116,RED);
  const left=gt?-.204:-.218,right=gt?.35:.325;
  const roof=x=>curve([[left,.144],[-.139,.181],[-.045,gt?.26:.238],[.03,gt?.282:.257],[.126,gt?.278:.253],[.224,gt?.228:.211],[right,.156]],x);
  function cabin(x,v,s){
    const w=.124+.04*sin((x-left)/(right-left)*Math.PI);
    return [x,blend(hood(x)-.001,roof(x),1-v**6),w*v*s];
  }
  for(const s of [-1,1]){
    m.surface(64,22,(u,v)=>cabin(blend(left,right,u),v,s),GLASS);
    m.surface(24,14,(u,v)=>{const p=cabin(blend(-.027,.154,u),v*.777,s);p[1]+=.002;return p},PAINT);
    m.line(34,u=>cabin(blend(left,right,u),.996,s),.004,TRIM);
    m.line(36,u=>cabin(blend(left,.255,u),.783+.16*(1-u)**6,s),.0046,PAINT);
    m.line(14,t=>cabin(.145+.104*t,.772+.216*t,s),.006,PAINT);
    m.surface(18,6,(u,v)=>{
      const p=cabin(blend(.145+.104*v,right,u),.772+.227*v,s);
      p[2]+=s*.001;p[1]+=.001;return p;
    },PAINT);
    m.line(10,t=>cabin(-.09+.014*t,.807+.175*t,s),.002,TRIM);
    m.strut([-.117,.162,s*.15],[-.113,.187,s*.217],.004,CARBON,6);
    m.oval(-.118,.188,s*.222,.018,.01,.027,PAINT,14,6);
    m.oval(-.108,.187,s*.222,.01,.008,.024,BLACK,12,5);
  }
}
const bodies=new Map();
export function model(kind,angle=12,custom=null,axis=0){
  if(kind==='user'&&custom)return orient(custom,axis);
  const m=new Mesh();
  if(kind==='ball'){
    m.oval(0,.245,0,.198,.198,.198,PAINT,72,48);
  }else if(kind==='foil'){
    const a=angle*rad,section=(u,z,s)=>{
      const x=.73*(u-.5),y=.055*(1-(2*u-1)**2)+s*.576*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      return [x*cos(a)-y*sin(a),.325+x*sin(a)+y*cos(a),z*.39];
    };
    for(const s of [-1,1]){
      m.surface(72,8,(u,v)=>section(u*u,v*2-1,s),PAINT);
      m.surface(72,1,(u,v)=>section(u*u,s,2*v-1),TRIM);
      m.line(50,t=>section((t*.99)**2,s,1),.002,STEEL);
    }
  }else{
    if(!bodies.has(kind)){const body=new Mesh();car(body,kind==='gt');bodies.set(kind,body)}
    const body=bodies.get(kind);
    m.points=body.points.slice();m.faces=body.faces.slice();
    if(kind!=='gt')wing(m,angle);
  }
  return m;
}

// Read only local geometry, never textures or material references.
export function parseModel(buffer,name){
  if(!buffer.byteLength||buffer.byteLength>16*1024*1024)throw Error('Choose an OBJ or STL under 16 MB.');
  const triangles=[],vertices=[];
  function add(a,b,c){
    if(!a||!b||!c||!a.every(Number.isFinite)||!b.every(Number.isFinite)||!c.every(Number.isFinite))throw Error('Invalid model coordinates.');
    if(triangles.length>=60000)throw Error('Simplify to 60,000 triangles or fewer.');
    triangles.push([a,b,c]);
  }
  const data=new DataView(buffer);
  if(/\.stl$/i.test(name)&&buffer.byteLength>=84&&84+data.getUint32(80,true)*50===buffer.byteLength){
    const vertex=k=>[0,4,8].map(j=>data.getFloat32(k+j,true));
    for(let k=96;k<buffer.byteLength;k+=50)add(vertex(k),vertex(k+12),vertex(k+24));
  }else{
    for(const raw of new TextDecoder().decode(buffer).split(/\r?\n/)){
      const line=raw.split('#')[0].trim();
      if(!/^(?:v|vertex|f)\s/i.test(line))continue;
      const [type,...values]=line.split(/\s+/);
      if(type==='f'){
        const indices=values.map(x=>{const j=Number(x.split('/')[0]);return vertices[j<0?vertices.length+j:j-1]});
        for(let i=1;i<indices.length-1;i++)add(indices[0],indices[i],indices[i+1]);
      }else{
        if(values.length<3||vertices.length>250000)throw Error('Invalid or oversized vertex list.');
        vertices.push(values.slice(0,3).map(Number));
        if(type.toLowerCase()==='vertex'&&vertices.length===3){add(...vertices);vertices.length=0}
      }
    }
  }
  if(!triangles.length)throw Error('No surfaces found. Choose an OBJ or STL.');
  return triangles;
}
function orient(faces,axis){
  const map=([x,y,z])=>[[x,y,z],[x,z,-y],[z,y,-x],[-x,y,-z],[-x,z,y],[-z,y,x]][axis];
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity);
  for(const face of faces)for(const v of face){
    const p=map(v);
    for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j])}
  }
  const size=Math.max(hi[0]-lo[0],(hi[1]-lo[1])*1.8,(hi[2]-lo[2])*1.24);
  if(!Number.isFinite(size)||size<1e-12||size>1e15)throw Error('Model dimensions are out of range.');
  const local=v=>{const [x,y,z]=map(v);return [(x-lo[0])/size-(hi[0]-lo[0])/(2*size),(y-lo[1])/size+.004,(z-lo[2])/size-(hi[2]-lo[2])/(2*size)]};
  const m=new Mesh();
  for(const [a,b,c] of faces)m.tri(local(a),local(b),local(c),PAINT);
  return m;
}
