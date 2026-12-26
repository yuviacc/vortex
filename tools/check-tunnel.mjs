import assert from 'node:assert/strict';
import {model,parseModel} from '../dist/geometry.js';
import {Orbit} from '../dist/orbit.js';
import {drawSolid,buffers,projection,finishes} from '../dist/chamber.js';
import {windField,smokeTrails} from '../dist/air.js';
const camera=new Orbit(),w=400,h=254;
const settings={style:'smoke',palette:'ice',speed:170,swirl:48,strength:90};
const obj='v 0 0 0\nv 4 0 0\nv 4 1 0\nv 0 1 0\nv 0 0 2\nf 1 2 3 4\nf -1 -2 -3';
const encode=t=>new TextEncoder().encode(t).buffer;
const imported=parseModel(encode(obj),'car.obj');
assert.equal(imported.length,3);
assert.throws(()=>parseModel(encode('v 1 2 3\nf 1 2 3'),'incomplete.obj'));
const stl='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid';
const binary=new ArrayBuffer(134),dv=new DataView(binary);
dv.setUint32(80,1,true);dv.setFloat32(108,1,true);dv.setFloat32(124,1,true);
assert.deepEqual(parseModel(binary,'object.stl'),parseModel(encode(stl),'example.stl'));
for(let j=0;j<6;j++)assert(model('user',0,imported,j).points.every(p=>p.every(Number.isFinite)));
for(const kind of ['track','gt','foil','ball','user']){
  const mesh=model(kind,12,imported),tracks=windField(mesh,kind,12);
  const cache=buffers(w,h),view=projection(camera,w,h,w/2,h/2,235,kind);
  assert(tracks.every(a=>a.routePos.every(Number.isFinite)));
  drawSolid(view,mesh,finishes[0],kind,cache);
  assert(cache.depth.some(d=>d<5));
  const snap=(t,opt={})=>smokeTrails(view,cache,tracks,{...settings,...opt},t).slice();
  const a=snap(1);
  assert.deepEqual(snap(1,{speed:0}),cache.pixels);
  assert(!a.every((v,i)=>v===cache.pixels[i]));
  for(const opt of [{style:'line'},{style:'dots'},{speed:350},{palette:'prism'},{swirl:0}]){
    const changed=snap(1,opt);assert(changed.some((v,i)=>a[i]!==v));
  }
  assert(snap(2).some((v,i)=>a[i]!==v));
  assert.deepEqual(a,snap(1));
  if(kind==='track'||kind==='foil'){
    const alt=windField(model(kind,40),kind,40);
    assert(tracks.some((t,i)=>t.routePos.some((v,j)=>v!==alt[i].routePos[j])));
  }
}
console.log('Wind tunnel checks passed. Mesh imports, four built-in models, angle response, speed, palettes, styles and deterministic seeking.');
