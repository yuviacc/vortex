import assert from 'node:assert/strict';
import {Orbit} from '../dist/orbit.js';
import {createPlume,patchLimit} from '../dist/plume.js';
import {softwareMist} from '../dist/mist.js';

const cam=new Orbit(),h=300;
let w=420;
const exact=(value,target)=>assert.ok(Math.abs(value-target)<1e-7,[value,target].join(' vs '));
cam.layout(w/h,.6,.46,.86);
function aim(view){cam.aim(view);cam.tick(0,true)}
for(const view of ['front','back','left','right','top','bottom','iso','home']){
  aim(view);
  const pos=cam.toWorld(.44,.21),[x,y]=cam.project(...pos);
  exact(x,.44);exact(y,.21);
  cam.magnify(1.4,x,y);cam.tick(0,true);
  const screen=cam.project(...pos);
  exact(x,screen[0]);exact(y,screen[1]);
  cam.pan(.04,-.07);cam.tick(0,true);
  const pan=cam.project(...pos);
  exact(x+.04,pan[0]);exact(y-.07,pan[1]);
  aim('home');
}
cam.magnify(80);cam.turn(1,12);cam.tick(1,true);exact(cam.zoom,3.2);exact(cam.pitch,Math.PI/2);
cam.magnify(.001);cam.tick(0,true);exact(cam.zoom,.55);
aim('home');cam.spin=true;const yaw=cam.yaw;cam.tick(.08);assert(cam.yaw>yaw);
aim('home');assert.equal(cam.spin,false);
const p={ink:[0,0],gravity:0,buoyancy:0,swirl:34,damping:.1,fade:.55,force:6500,density:1,source:'plume'};
const field=createPlume(p,cam);
let image;
const draw=softwareMist({getContext:()=>({
  createImageData:(width,height)=>({data:new Uint8ClampedArray(width*height*4)}),
  putImageData:frame=>{image=Buffer.from(frame.data)}
})});
draw.resize(w,h);
const frame=()=>{
  const rows=field.project(w,h);
  assert(rows.length*48<=patchLimit&&patchLimit<65535);
  for(const q of rows){
    assert.equal(q.prev.id,q.parent);
    assert(q.px.every(Number.isFinite)&&q.py.every(Number.isFinite)&&q.weight.every(Number.isFinite));
  }
  draw.render(rows,p);
  return image;
};
function brightness(data){
  let s=0;
  for(let i=0;i<data.length;i+=4)s+=data[i+2]-16;
  return s;
}
for(const source of ['plume','rings','twin']){
  p.source=source;field.reset();const home=frame();
  assert(brightness(home)>50000);
  aim('top');const overhead=frame();assert(brightness(overhead)>50000);
  assert(!overhead.equals(home));
  aim('home');assert(frame().equals(home),'orbit changed paused smoke');
  p.density=.25;assert(brightness(frame())<brightness(home));p.density=1;
}
p.source='plume';field.reset();
for(let j=0;j<85;j++)field.step(.05,[],true);
p.ink=[1,0];
for(let j=0;j<11;j++)field.step(.025,Array.from({length:14},(_,i)=>[.32+.028*i,.6,.005,-.1,.03,.6]),true);
const filled=field.project(w,h);
assert(filled.filter(q=>!q.jet).length>810);
assert(filled.some(q=>q.jet===1&&q.R>q.B));
frame();
field.reset(true);assert.equal(brightness(frame()),0);
w=138;draw.resize(w,h);cam.layout(w/h,.5,.45,.45);aim('top');
field.step(.02,[[.25,.83,0,0,.026,1]],false);
assert(brightness(frame())>0);
console.log('Smoke tests passed. View alignment, zoom anchor, pan, spin, projection, density, three sources, stroke isolation and clear.');
