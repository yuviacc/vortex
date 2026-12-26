import {Layout} from '../dist/materials.js';
import {capture} from '../dist/capture.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const main=readFileSync(new URL('../dist/main.js',import.meta.url),'utf8');
assert.ok(main.includes("()=>[canvas,volume?null:$('objects')]"));
const field=new Layout(),composite=[];
function surface(){
  const calls=[];
  const ctx=new Proxy({},{get(t,k){return (...args)=>calls.push([k,...args])}});
  return {width:800,height:400,getContext:()=>ctx,calls};
}
const lab=surface(),walls=surface(),markers=surface();
field.add('wall',.15,.3,.03);field.drawWalls(walls);
const previous=walls.calls.slice();walls.calls.length=0;
field.add('vortex',.48,.5,.15);field.add('drain',.8,.6,.16);
field.drawWalls(walls);field.drawMarkers(markers);
assert.deepEqual(previous,walls.calls);
assert.equal(markers.calls.filter(([fn])=>fn==='arc').length,4);
assert(field.bake(96,48).hasSources);
const frame={width:0,height:0,getContext(){return {canvas:this,fillRect(){},drawImage(el){composite.push(el)}}},toBlob(){}};
global.window={addEventListener(){}};
global.document={createElement:()=>frame};
const cap=capture({querySelector(){}},()=>{},()=>[lab,walls]);
for(const hidden of [false,true]){
  composite.length=0;markers.hidden=hidden;cap.still();
  assert.deepEqual(composite,[lab,walls]);assert(!composite.includes(markers));
}
console.log('Capture passed. Both forces active, only the fluid and walls exported, independent of marker visibility.');
