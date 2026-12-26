// Each vertex describes a patch between two tracer rings. Instances integrate
// different points on that patch. Bin by projected size so tiny folds are cheap.
const sampleVS=`#version 300 es
precision highp float;
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
layout(location=2) in vec4 ink;
layout(location=3) in vec2 count;
uniform vec2 size;
out vec4 pigment;
out vec2 center;
void main(){
  float j=float(gl_InstanceID);
  if(j>=count.x*count.y){
    gl_Position=vec4(2.,2.,0.,1.); gl_PointSize=1.; return;
  }
  vec2 st=(vec2(mod(j,count.x),floor(j/count.x))+.5)/count;
  vec2 q=a.xy+st.x*a.zw+st.y*(b.xy+st.x*b.zw);
  center=vec2(q.x,size.y-q.y);
  gl_Position=vec4(center*2./size-1.,0.,1.);
  gl_PointSize=3.;
  pigment=ink;
}`;
const sampleFS=`#version 300 es
precision highp float;
in vec4 pigment;
in vec2 center;
out vec4 color;
void main(){
  vec2 d=abs(gl_FragCoord.xy-center);
  vec2 k=max(vec2(0.),1.5-d);
  k=mix(k*k*.5,.75-d*d,lessThan(d,vec2(.5)));
  color=pigment*(k.x*k.y);
}`;
const screenVS=`#version 300 es
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(2.*p-1.,0.,1.);
}`;
const screenFS=`#version 300 es
precision highp float;
uniform highp sampler2D field;
uniform vec2 size;
out vec4 color;
void main(){
  vec2 p=gl_FragCoord.xy/size;
  vec2 dx=vec2(1./size.x,0.),dy=vec2(0.,1./size.y);
  vec4 c=texture(field,p);
  vec4 top=texture(field,p+dy);
  vec4 value=(c*4.+texture(field,p-dx)+texture(field,p+dx)+top+texture(field,p-dy))*.125;
  float n=value.a;
  float alpha=n/(n+.52);
  float light=.9+.18*(n-top.a)/(n+.2);
  vec3 shade=mix(value.rgb*light/max(n,.00001),vec3(1.),.91*alpha*alpha);
  color=vec4(vec3(1.,4.,16.)/255.+shade*alpha,1.);
}`;

export function gpuMist(target,limit){
  const surface=document.createElement('canvas');
  const gl=surface.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
  if(!gl||!gl.getExtension('EXT_color_buffer_float'))throw Error('Float render targets unavailable');
  let lost=false;
  surface.addEventListener('webglcontextlost',()=>{lost=true});
  function link(vs,fs){
    const p=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const s=gl.createShader(type);
      gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return {use(){gl.useProgram(p);gl.uniform2f(gl.getUniformLocation(p,'size'),surface.width,surface.height)}};
  }
  const integrate=link(sampleVS,sampleFS),shade=link(screenVS,screenFS);
  const ctx=target.getContext('2d',{alpha:false}),field=gl.createTexture(),fb=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,field);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  const patches=new Float32Array(limit*14),list=new Uint16Array(limit);
  const groups=Array.from({length:9},()=>new Uint16Array(limit)),counts=new Uint32Array(9);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,patches.byteLength,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,list.byteLength,gl.DYNAMIC_DRAW);
  for(let j=0;j<4;j++){
    gl.enableVertexAttribArray(j);
    gl.vertexAttribPointer(j,j===3?2:4,gl.FLOAT,false,56,j*16);
  }
  function resize(w,h){
    surface.width=target.width=w;surface.height=target.height=h;
    gl.viewport(0,0,w,h);gl.bindTexture(gl.TEXTURE_2D,field);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,field,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Smoke buffer unavailable');
  }
  function render(rows,p,still){
    if(lost||gl.isContextLost())throw Error('Lost smoke context');
    const data=patches,gain=.012*p.density,step=still?.68:.45,max=still?16:8;
    counts.fill(0);let n=0,idx=0;
    const W=surface.width,H=surface.height;
    for(const q of rows){
      const prev=q.prev,ax=q.px,ay=q.py,bx=prev.px,by=prev.py,weights=q.weight;
      const mass=q.density*gain;
      for(let i=0,k=ax.length-1;i<ax.length;k=i++){
        const x=ax[k],y=ay[k];
        if((x<0&&ax[i]<0&&bx[k]<0&&bx[i]<0)||(x>=W&&ax[i]>=W&&bx[k]>=W&&bx[i]>=W)||
           (y<0&&ay[i]<0&&by[k]<0&&by[i]<0)||(y>=H&&ay[i]>=H&&by[k]>=H&&by[i]>=H))continue;
        const dx=ax[i]-x,dy=ay[i]-y,ex=bx[k]-x,ey=by[k]-y;
        const nx=Math.min(max,1+(Math.max(Math.abs(dx),Math.abs(dy))*step|0));
        const ny=Math.min(max,1+(Math.max(Math.abs(ex),Math.abs(ey))*step|0));
        const alpha=mass*weights[k]/(nx*ny);
        if(alpha<.0004)continue;
        const bucket=32-Math.clz32(nx*ny-1);
        groups[bucket][counts[bucket]++]=idx++;
        data[n++]=x;data[n++]=y;data[n++]=dx;data[n++]=dy;
        data[n++]=ex;data[n++]=ey;data[n++]=bx[i]-ax[i]-ex;data[n++]=by[i]-ay[i]-ey;
        data[n++]=q.R*alpha;data[n++]=q.G*alpha;data[n++]=q.B*alpha;data[n++]=alpha;
        data[n++]=nx;data[n++]=ny;
      }
    }
    let off=0;
    for(let i=0;i<counts.length;i++){
      list.set(groups[i].subarray(0,counts[i]),off);off+=counts[i];
    }
    if(n){
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,n);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,list,0,idx);
    }
    gl.bindTexture(gl.TEXTURE_2D,null);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    integrate.use();off=0;
    for(let i=0;i<counts.length;i++){
      if(counts[i])gl.drawElementsInstanced(gl.POINTS,counts[i],gl.UNSIGNED_SHORT,off,1<<i);
      off+=2*counts[i];
    }
    gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,field);shade.use();gl.drawArrays(gl.TRIANGLES,0,3);
    ctx.drawImage(surface,0,0);
  }
  return {resize,render};
}
