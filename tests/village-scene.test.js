import test from 'node:test';
import assert from 'node:assert/strict';
import { mountVillageScene } from '../src/village-scene.js';

test('village sprite scene waits for assets, stops while hidden/reduced/disabled, and releases callbacks', async () => {
  const names=['document','Image','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'];
  const previous=Object.fromEntries(names.map(name=>[name,globalThis[name]]));
  const frames=new Map(), images=[], listeners=new Map();let frame=0, visibility, draws=0, removed=0, disconnected=0;
  const ctx={clearRect(){},drawImage(){draws++;},save(){},restore(){},translate(){},rotate(){},scale(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},clip(){},fillRect(){},
    getImageData(){return {data:new Uint8ClampedArray(16).fill(255)};},putImageData(){},createRadialGradient(){return {addColorStop(){}};},createLinearGradient(){return {addColorStop(){}};}};
  const doc={hidden:false,createElement(){return {width:0,height:0,setAttribute(){},getContext:()=>ctx,remove(){removed++;}};},addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)};
  const reduced={matches:false,addEventListener(k,f){this.change=f;},removeEventListener(){this.change=null;}};
  const host={isConnected:true,dataset:{},append(){}};
  try {
    Object.assign(globalThis,{document:doc,Image:class {constructor(){this.naturalWidth=8;this.naturalHeight=8;images.push(this);}},matchMedia:()=>reduced,
      IntersectionObserver:class {constructor(fn){visibility=fn;}observe(){}disconnect(){disconnected++;}},requestAnimationFrame:fn=>{frames.set(++frame,fn);return frame;},cancelAnimationFrame:id=>frames.delete(id)});
    const scene=mountVillageScene(host);scene.setActive(true);visibility([{isIntersecting:true}]);
    assert.equal(frames.size,0,'do not animate undecoded sprites');
    for(const img of images)img.onload();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(host.dataset.loaded,'true');assert.ok(draws>20);assert.equal(frames.size,1);
    const [id,fn]=frames.entries().next().value;frames.delete(id);fn(1000);assert.equal(frames.size,1);
    scene.setActive(false);assert.equal(frames.size,0);
    const still=draws;scene.setState({facilities:{watchtower:1,workshop:1},threat:.5});assert.ok(draws>still,'a still scene repaints when the settlement changes');
    const same=draws;scene.setState({facilities:{watchtower:1,workshop:1},threat:.5});assert.equal(draws,same,'unchanged state costs no repaint');assert.equal(host.dataset.threat,'0.50');
    scene.setActive(true);assert.equal(frames.size,1);
    doc.hidden=true;listeners.get('visibilitychange')();assert.equal(frames.size,0);
    doc.hidden=false;listeners.get('visibilitychange')();assert.equal(frames.size,1);
    reduced.matches=true;reduced.change();assert.equal(frames.size,0);
    reduced.matches=false;reduced.change();assert.equal(frames.size,1);
    visibility([{isIntersecting:false}]);assert.equal(frames.size,0);
    visibility([{isIntersecting:true}]);scene.destroy();assert.equal(frames.size,0);
    assert.equal(listeners.size,0);assert.equal(reduced.change,null);assert.equal(disconnected,1);assert.equal(removed,1);
    scene.setActive(true);assert.equal(frames.size,0,'destroyed scenes cannot restart');
  } finally {for(const name of names){if(previous[name]===undefined)delete globalThis[name];else globalThis[name]=previous[name];}}
});

// Each case loads its own copy of the module, so kept results never leak between tests.
let copies=0;
async function sceneBench(run) {
  const names=['document','Image','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'];
  const previous=Object.fromEntries(names.map(name=>[name,globalThis[name]]));
  const seen={reads:0,masks:[],drawn:[],failRead:false},version={background:'1',atlas:'1',width:8};let images=[];
  const canvas=()=>{const c={width:0,height:0,setAttribute(){},remove(){},getContext:()=>ctx};
    const ctx=new Proxy({},{get:(_,k)=>k==='getImageData'?()=>{if(seen.failRead)throw Error('read');seen.reads++;return {data:new Uint8ClampedArray(16).fill(255)};}
      :k==='putImageData'?()=>seen.masks.push(c):k==='drawImage'?source=>seen.drawn.push(source):/Gradient$/.test(String(k))?()=>({addColorStop(){}}):()=>{},set:()=>true});return c;};
  class FakeImage {constructor(){images.push(this);}get naturalWidth(){return version.width;}get naturalHeight(){return 8;}
    get currentSrc(){return this.src+'#'+(this.src.includes('background')?version.background:version.atlas);}}
  try {
    Object.assign(globalThis,{document:{hidden:false,createElement:canvas,addEventListener(){},removeEventListener(){}},Image:FakeImage,matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}}),
      IntersectionObserver:class {observe(){}disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
    const {mountVillageScene:mount}=await import('../src/village-scene.js?copy='+(++copies));
    // One visit: mount, let both images load or fail, leave. Returns what that visit alone did.
    const visit=async({fail=''}={})=>{images=[];seen.reads=0;seen.masks=[];seen.drawn=[];const host={isConnected:true,dataset:{},append(){}},scene=mount(host);
      for(const image of images)image.src.includes(fail||' ')?image.onerror(Error('load')):image.onload();
      await new Promise(resolve=>setImmediate(resolve));scene.destroy();return {loaded:host.dataset.loaded,reads:seen.reads,masks:seen.masks,drawn:seen.drawn};};
    await run({visit,version,seen});
  } finally {for(const name of names){if(previous[name]===undefined)delete globalThis[name];else globalThis[name]=previous[name];}}
}
const ATLAS_READS=16,WATER_READS=1;
test('returning to the settlement reuses the image work of the first visit',()=>sceneBench(async({visit})=>{
  const first=await visit();assert.equal(first.loaded,'true');assert.equal(first.reads,ATLAS_READS+WATER_READS);assert.equal(first.masks.length,1);
  for(let i=0;i<10;i++){const again=await visit();assert.equal(again.loaded,'true');assert.equal(again.reads,0,'no pixel is read again');assert.equal(again.masks.length,0);
    assert.ok(again.drawn.includes(first.masks[0]),'the water still uses the prepared mask');}
}));
test('a changed image is prepared again and the other result is kept',()=>sceneBench(async({visit,version})=>{
  const first=await visit();await visit();
  version.background='2';const water=await visit();assert.equal(water.reads,WATER_READS);assert.notEqual(water.masks[0],first.masks[0]);
  assert.ok(water.drawn.includes(water.masks[0]));assert.ok(!water.drawn.includes(first.masks[0]),'the old mask is not drawn');
  version.atlas='2';assert.equal((await visit()).reads,ATLAS_READS);
  version.width=12;assert.equal((await visit()).reads,ATLAS_READS+WATER_READS,'a different size is a different image');
  assert.equal((await visit()).reads,0);
}));
test('a failed load uses no earlier result and the next visit prepares again',async()=>{
  for(const fail of ['background','sprites'])await sceneBench(async({visit})=>{
    const first=await visit();const broken=await visit({fail});assert.equal(broken.loaded,'error');assert.equal(broken.reads,0);assert.ok(!broken.drawn.includes(first.masks[0]),fail);
    const next=await visit();assert.equal(next.loaded,'true');assert.equal(next.reads,ATLAS_READS+WATER_READS,fail);assert.ok(!next.drawn.includes(first.masks[0]),fail);
    assert.equal((await visit()).reads,0,fail);
  });
});
test('work that stops half way is not kept',()=>sceneBench(async({visit,seen})=>{
  seen.failRead=true;assert.equal((await visit()).loaded,'error');
  seen.failRead=false;const next=await visit();assert.equal(next.loaded,'true');assert.equal(next.reads,ATLAS_READS+WATER_READS);assert.equal((await visit()).reads,0);
}));
