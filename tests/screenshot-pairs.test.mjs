import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {createRequire} from 'node:module';import {fileURLToPath,pathToFileURL} from 'node:url';
const {validate,summary}=createRequire(import.meta.url)('../scripts/screenshots/validate-artifact.cjs');
const compare=fileURLToPath(new URL('../scripts/screenshots/compare.mjs',import.meta.url));
const png=Buffer.alloc(32);png.writeUInt32BE(0x89504e47,0);png.writeUInt32BE(0x0d0a1a0a,4);png.writeUInt32BE(1280,16);png.writeUInt32BE(720,20);
const settings={screens:['title','home','gather'],states:['fresh','busy'],sizes:[[1280,720],[1920,1080],[390,844]]};
const all=settings.states.flatMap(state=>settings.sizes.flatMap(([width,height])=>settings.screens.filter(s=>s!=='title'||state==='fresh').map(screen=>({screen,state,width,height}))));
const name=s=>`${s.screen}-${s.state}-${s.width}x${s.height}`;
const taken=s=>({...s,file:name(s)+'.png',horizontalOverflow:0,errors:[]});
// A stand-in browser: it writes a JPEG marker, so these tests need no Playwright install.
function workspace(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pairs-')),fake=path.join(root,'fake.mjs');
  fs.writeFileSync(fake,`import fs from 'node:fs';const page={setContent:async()=>{},waitForTimeout:async()=>{},waitForLoadState:async()=>{},evaluate:async()=>{},close:async()=>{},screenshot:async({path})=>fs.writeFileSync(path,Buffer.from([255,216,255,224,0,0]))};export const chromium={launch:async()=>({newPage:async()=>page,close:async()=>{}})};`);
  return {root,fake,dir:n=>path.join(root,n)};
}
function side(w,n,shots,{files=shots.filter(s=>s.file).map(s=>s.file),meta=settings,report=true}={}){
  const dir=w.dir(n);fs.mkdirSync(dir,{recursive:true});for(const f of files)fs.writeFileSync(path.join(dir,f),png);
  if(report)fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify({...meta,shots}));return dir;
}
// The same three steps as the workflow: compare, copy the candidate report, validate and count.
function run(w){
  const r=spawnSync(process.execPath,[compare,'--before',w.dir('before'),'--after',w.dir('after'),'--out',w.dir('sheets')],{encoding:'utf8',env:{...process.env,PLAYWRIGHT_MODULE:w.fake}});
  if(r.status!==0)return {status:r.status,stderr:r.stderr};
  fs.copyFileSync(path.join(w.dir('after'),'report.json'),path.join(w.dir('sheets'),'report.json'));
  return {status:0,stdout:r.stdout,images:validate(w.dir('sheets')),counts:summary(w.dir('sheets')),detail:JSON.parse(fs.readFileSync(path.join(w.dir('sheets'),'comparison.json'),'utf8'))};
}
const counts=(shots,failed,skipped)=>({shots,failed,skipped,overflow:0,errors:0});

test('a full capture on both sides gives fifteen comparisons',()=>{
  const w=workspace();side(w,'before',all.map(taken));side(w,'after',all.map(taken));
  const r=run(w);assert.equal(r.status,0,r.stderr);assert.equal(r.images.length,15);assert.deepEqual(r.counts,counts(15,0,0));
});
test('a shot missing on one side is reported as failed with its side and reason',()=>{
  for(const broken of ['before','after']){
    const w=workspace(),lost=all.at(-1),shots=[...all.slice(0,-1).map(taken),{state:lost.state,width:lost.width,height:lost.height,failed:'Timeout'}];
    side(w,broken,shots);side(w,broken==='before'?'after':'before',all.map(taken));
    const r=run(w);assert.equal(r.status,0,r.stderr);assert.deepEqual(r.counts,counts(14,1,0),broken);
    assert.deepEqual(r.detail.missing,[{name:name(lost),gaps:[{side:broken,reason:'capture failed: Timeout'}]}]);
    assert.match(r.stdout,new RegExp(`${name(lost)} MISSING ${broken}: capture failed: Timeout`));
  }
});
test('a tab that neither side has is a skip, a tab only one side has is not',()=>{
  const skip=s=>s.screen==='gather'&&s.state==='fresh'?{...s,skipped:'no such tab'}:taken(s);
  let w=workspace();side(w,'before',all.map(skip));side(w,'after',all.map(skip));assert.deepEqual(run(w).counts,counts(12,0,3));
  w=workspace();side(w,'before',all.map(skip));side(w,'after',all.map(taken));assert.deepEqual(run(w).counts,counts(12,3,0));
});
test('files left from an earlier run never fill a gap',()=>{
  const w=workspace(),lost=all.at(-1),every=all.map(s=>name(s)+'.png');side(w,'before',all.map(taken));side(w,'after',all.map(taken));assert.equal(run(w).counts.shots,15);
  side(w,'before',all.slice(0,-1).map(taken),{files:every});
  const r=run(w);assert.deepEqual(r.counts,counts(14,1,0));assert.ok(!r.images.includes(name(lost)+'.jpg'));
});
test('missing reports, missing files and repeated records are not complete',()=>{
  let w=workspace();side(w,'before',all.map(taken),{files:all.slice(1).map(s=>name(s)+'.png')});side(w,'after',[...all.map(taken),taken(all[3])]);
  const r=run(w);assert.deepEqual(r.counts,counts(13,2,0));assert.deepEqual(r.detail.missing.map(m=>m.gaps[0].reason),['recorded but the PNG is missing','recorded more than once']);
});
test('no comparison at all, or different settings, stops the run',()=>{
  let w=workspace();side(w,'before',all.map(taken),{report:false});side(w,'after',all.map(taken));let r=run(w);assert.notEqual(r.status,0);assert.match(r.stderr,/No complete comparison/);
  w=workspace();side(w,'before',all.map(taken));side(w,'after',all.map(taken),{meta:{...settings,screens:['title','home']}});r=run(w);assert.notEqual(r.status,0);assert.match(r.stderr,/different settings/);
});
test('capture drops the previous report before it starts',()=>{
  const w=workspace(),out=side(w,'before',all.map(taken));
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/screenshots/capture.mjs',import.meta.url)),'--root',w.root,'--out',out],{encoding:'utf8',env:{...process.env,PLAYWRIGHT_MODULE:path.join(w.root,'absent.mjs')}});
  assert.notEqual(r.status,0);assert.equal(fs.existsSync(path.join(out,'report.json')),false);
});
