import {palette,field,velocity,dims} from './model.js';
import {colors as mixChart} from './materials.js';
const vertex=`#version 300 es
precision highp float;
out vec2 uv;
void main(){
  vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=p;gl_Position=vec4(2.*p-1.,0.,1.);
}`;
const intro=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 result;
uniform sampler2D tex,aux,domain,prior,pigments;
uniform bool obstacles,hasSources;
uniform float strength;
uniform vec2 size;
bool solid(vec2 p){return obstacles && texture(domain,p).r>.5;}
bool blocked(vec2 a,vec2 b){
  if(!obstacles)return false;
  vec2 d=abs(b-a)/size;
  float n=ceil(max(d.x,d.y)*1.25);
  for(int i=1;i<=int(n);i++) if(solid(mix(a,b,float(i)/n)))return true;
  return false;
}
float pressure(vec2 p){return texture(tex,solid(p)?uv:p).x;}
uniform float aspect,dt;
#define L vec2(-size.x,0)
#define R vec2(size.x,0)
#define T vec2(0,-size.y)
#define B vec2(0,size.y)
vec2 cell(vec2 p){return texture(tex,p).xy;}
vec2 wall(vec2 p){
  if(solid(p))return -cell(uv);
  vec2 a=cell(p);
  if(p.x<0.||p.x>1.) a.x*=-1.;
  if(p.y<0.||p.y>1.) a.y*=-1.;
  return a;
}
float curl(vec2 p){return .5*(cell(p+R).y-cell(p+L).y-cell(p+B).x+cell(p+T).x);}
vec2 travel(vec2 v){return dt*v/vec2(aspect,1.);}
`;
const passes={
  copy:`void main(){result=texture(tex,uv);}`,
  spin:`void main(){result=vec4(curl(uv),0.,0.,1.);}`,
  // Advect momentum along a midpoint characteristic. Confinement
  // counteracts some of the numerical loss of small-scale rotation.
  move:`uniform float confinement,decay,gravity,buoyancy;
  uniform int count;
  uniform vec4 jets[24];
  uniform vec2 ink[24];
  float magnitude(vec2 d){return abs(texture(aux,uv+d).r);}
  void main(){
    vec2 back=uv-travel(cell(uv-.5*travel(cell(uv))));
    if(solid(uv)){result=vec4(0.);return;}
    if(blocked(uv,back))back=uv;
    vec2 v=cell(back)*decay;
    float heat=texture(tex,back).a*exp(-1.36*dt);
    v.y+=dt*1.65*(texture(prior,uv).r*gravity-heat*buoyancy);
    if(hasSources)v+=dt*strength*texture(domain,uv).gb;
    vec2 g=vec2(magnitude(B)-magnitude(T),magnitude(L)-magnitude(R));
    v+=dt*confinement*texture(aux,uv).r*g/(length(g)+1e-6);
    float paint=0.;
    for (int i=0;i<24;i++){
      if(i>=count)break;
      vec2 q=(uv-jets[i].xy)*vec2(aspect,1.)/ink[i].x;
      float w=exp(-dot(q,q));
      if(w<.00012||blocked(uv,jets[i].xy))continue;
      v+=jets[i].zw*w;
      paint+=ink[i].y*w;
    }
    result=vec4(v/max(1.,length(v)*.5),paint,min(1.,heat+max(0.,paint)*1.25));
  }`,
  div:`void main(){
    float d=.5*(wall(uv+R).x-wall(uv+L).x+wall(uv+B).y-wall(uv+T).y);
    result=vec4(d,0.,0.,1.);
  }`,
  jacobi:`uniform float keep;
  void main(){
    if(solid(uv)){result=vec4(0.);return;}
    float p=pressure(uv+L)+pressure(uv+R)+pressure(uv+B)+pressure(uv+T);
    result=vec4(.25*(keep*p-texture(aux,uv).x),0.,0.,1.);
  }`,
  project:`void main(){
    if(solid(uv)){result=vec4(0.);return;}
    vec4 v=texture(aux,uv);
    if(hasSources){
      vec4 node=texture(domain,uv);
      if(node.a>.15)v.xy+=min(.22,dt*5.)*strength*node.gb;
      v.z-=dt*strength*.28*node.a;
    }
    v.xy-=.5*vec2(cell(uv+R).x-cell(uv+L).x,cell(uv+B).x-cell(uv+T).x);
    if(uv.x<size.x||uv.x>1.-size.x||solid(uv+L)||solid(uv+R)) v.x=0.;
    if(uv.y<size.y||uv.y>1.-size.y||solid(uv+T)||solid(uv+B)) v.y=0.;
    result=v;
  }`,
  advect:`uniform float fade;
  uniform vec2 inkMix;
  void main(){
    vec3 v=texture(aux,uv).xyz;
    vec2 p=uv-travel(texture(aux,uv-.5*travel(v.xy)).xy);
    if(solid(uv)){result=vec4(0.);return;}
    if(blocked(uv,p))p=uv;
    vec3 old=texture(tex,p).rgb*fade;
    float a=old.x;
    // Slow pigment deposition as a region fills, retaining highlights.
    float rate=1.-clamp((a-.54)*2.1,0.,.96);
    float extra=max(0.,v.z);
    float d=clamp(a+min(v.z,0.)+extra*rate,0.,1.);
    result=vec4(d,(old.yz+extra*inkMix)*(d/(a+extra+1e-9)),1.);
  }`,
  show:`uniform float whirl;
  uniform bool mixed;
  void main(){
    vec2 p=vec2(uv.x,1.-uv.y);
    float a;
    if(whirl>.5){
      float w=texture(tex,p).r/size.y;
      a=.5+.5*w/(abs(w)+1.85);
    } else { a=texture(tex,p).r; }
    float x=(clamp(a,0.,1.)*255.+.5)/256.;
    if(mixed){
      vec2 ry=round(clamp(texture(tex,p).gb/max(.0001,a),0.,1.)*32.);
      result=texture(pigments,vec2(x,(ry.x+ry.y*33.+.5)/1089.));
    }else result=texture(aux,vec2(x,.5));
  }`
};

export function makeGL(canvas,image,params) {
  const settings=params;
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
  if(!gl||!gl.getExtension('EXT_color_buffer_float'))throw new Error('Floating-point render targets unavailable');
  gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);
  function shader(type,source){
    const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const vert=shader(gl.VERTEX_SHADER,vertex);
  const programs={};
  for(const [name,body] of Object.entries(passes)){
    const program=gl.createProgram();
    const frag=shader(gl.FRAGMENT_SHADER,intro+body);
    gl.attachShader(program,vert);gl.attachShader(program,frag);gl.linkProgram(program);gl.deleteShader(frag);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const u={};
    for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
      const uniform=gl.getActiveUniform(program,i);
      u[uniform.name.split('[')[0]]=gl.getUniformLocation(program,uniform.name);
    }
    gl.useProgram(program);
    if(u.tex)gl.uniform1i(u.tex,0);
    if(u.aux)gl.uniform1i(u.aux,1);
    if(u.domain)gl.uniform1i(u.domain,2);
    if(u.prior)gl.uniform1i(u.prior,3);
    if(u.pigments)gl.uniform1i(u.pigments,4);
    programs[name]={program,u};
  }
  gl.deleteShader(vert);
  function buffer(w,h,kind=1,data=null){
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
    for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,kind===1?gl.R16F:kind===4?gl.RGBA16F:gl.RGBA8,w,h,0,kind===1?gl.RED:gl.RGBA,kind===8?gl.UNSIGNED_BYTE:gl.FLOAT,data);
    const fb=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete fluid buffer');
    return {w,h,texture,fb,release(){gl.deleteFramebuffer(fb);gl.deleteTexture(texture)}};
  }
  let w,h,dw,dh,vel,mid,spin,div,p,q,dye,back,colors;
  let delta=0,domain,mask;
  const mixer=buffer(256,1089,8,mixChart());
  function geometry(){
    const next=params.layout.bake(w,h);
    if(next===mask)return;
    mask=next;
    domain?.release();
    domain=buffer(w,h,4,mask.force);
    for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);
  }
  function pass(name,out,x,y,params){
    const {program,u}=programs[name];gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER,out?.fb||null);
    gl.viewport(0,0,out?.w||dw,out?.h||dh);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,x.texture);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,y?.texture||null);
    if(u.domain){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,domain.texture)}
    if(u.prior){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,dye.texture)}
    if(u.pigments){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,mixer.texture)}
    if(u.obstacles)gl.uniform1i(u.obstacles,mask.hasWalls?1:0);
    if(u.hasSources)gl.uniform1i(u.hasSources,mask.hasSources?1:0);
    if(u.strength)gl.uniform1f(u.strength,settings.force/6500);
    if(u.size)gl.uniform2f(u.size,1/w,1/h);
    if(u.aspect)gl.uniform1f(u.aspect,w/h);
    if(u.dt)gl.uniform1f(u.dt,delta);
    if(params)params(u);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  function allocate(reset=false,blank=false){
    const [a,b,c,d]=dims(canvas,params.grid,true);
    if(!reset&&a===w&&b===h&&c===dw&&d===dh)return;
    const old=[vel,mid,spin,div,p,q,dye,back];
    w=a;h=b; dw=c;dh=d;
    if(canvas.width!==dw)canvas.width=dw;
    if(canvas.height!==dh)canvas.height=dh;
    vel=buffer(w,h,4,reset&&!blank?velocity(w,h):null);
    mid=buffer(w,h,4);spin=buffer(w,h);div=buffer(w,h);
    p=buffer(w,h);q=buffer(w,h);
    let data=null;
    if(reset&&!blank){
      const a=field(image,dw,dh);
      data=new Float32Array(dw*dh*4);
      for(let i=0;i<a.length;i++)data[4*i]=a[i];
    }
    dye=buffer(dw,dh,4,data);back=buffer(dw,dh,4);
    geometry();
    if(!reset&&old[0]){pass('copy',vel,old[0]);pass('copy',dye,old[6]);}
    old.forEach(item=>item?.release());
  }
  function recolor(){
    colors?.release();
    colors=buffer(256,1,8,palette(params.mode==='vorticity'&&params.color==='blue'?'vorticity':params.color));
  }
  function render(){
    const v=params.mode==='vorticity';
    if(v) pass('spin',spin,vel);
    pass('show',null,v?spin:dye,colors,u=>{
      gl.uniform1f(u.whirl,v?1:0);
      gl.uniform1i(u.mixed,!v&&params.color==='blue'?1:0);
    });
  }
  const jets=new Float32Array(24*4), ink=new Float32Array(24*2);
  function step(dt,inputs){
    delta=dt;geometry();
    const n=Math.min(inputs.length,24);
    for(let i=0;i<n;i++){
      const a=inputs[i];
      jets[i*4]=a[0];jets[i*4+1]=a[1];jets[i*4+2]=a[2];jets[i*4+3]=a[3];
      ink[i*2]=a[4];ink[i*2+1]=a[5];
    }
    pass('spin',spin,vel);
    pass('move',mid,vel,spin,u=>{
      gl.uniform1f(u.gravity,params.gravity);gl.uniform1f(u.buoyancy,params.buoyancy);
      gl.uniform1f(u.decay,Math.exp(-params.damping*dt*1.6));
      gl.uniform1f(u.confinement,params.swirl*.163);
      gl.uniform1i(u.count,n);
      if(n){gl.uniform4fv(u.jets,jets,0,n*4);gl.uniform2fv(u.ink,ink,0,n*2);}
    });
    pass('div',div,mid);
    for(let i=0;i<params.jacobi;i++){
      pass('jacobi',q,p,div,u=>gl.uniform1f(u.keep,i?1:.78));
      [p,q]=[q,p];
    }
    pass('project',vel,p,mid);
    pass('advect',back,dye,vel,u=>{
      gl.uniform2f(u.inkMix,...params.ink);
      gl.uniform1f(u.fade,Math.exp(-dt*params.fade*.18));
    });
    [dye,back]=[back,dye];
  }
  allocate(true);recolor();render();
  if(gl.getError()!==gl.NO_ERROR)throw new Error('WebGL fluid initialization failed');
  return {step,render,resize:()=>allocate(),reset:(empty=false)=>allocate(true,empty),recolor};
}
