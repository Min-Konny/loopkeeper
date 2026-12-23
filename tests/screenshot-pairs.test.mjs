import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {createRequire} from 'node:module';import {fileURLToPath,pathToFileURL} from 'node:url';
const {validate,summary}=createRequire(import.meta.url)('../scripts/screenshots/validate-artifact.cjs');
const compare=fileURLToPath(new URL('../scripts/screenshots/compare.mjs',import.meta.url));
const png=Buffer.alloc(32);png.writeUInt32BE(0x89504e47,0);png.writeUInt32BE(0x0d0a1a0a,4);png.writeUInt32BE(1280,16);png.writeUInt32BE(720,20);
const settings={screens:['title','home','gather'],states:['fresh','busy'],sizes:[[1280,720],[1920,1080],[390,844]]};
const all=settings.states.flatMap(state=>settings.sizes.flatMap(([width,height])=>['entry',...settings.screens].filter(s=>s!=='title'||state==='fresh').map(screen=>({screen,state,width,height}))));
const name=s=>`${s.screen}-${s.state}-${s.width}x${s.height}`;
const taken=(s,tab='home')=>({...s,file:name(s)+'.png',horizontalOverflow:0,errors:[],...(s.screen==='entry'?{tab}:{})});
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

test('a full capture on both sides gives twenty-one comparisons',()=>{
  const w=workspace();side(w,'before',all.map(s=>taken(s)));side(w,'after',all.map(s=>taken(s)));
  const r=run(w);assert.equal(r.status,0,r.stderr);assert.equal(r.images.length,21);assert.deepEqual(r.counts,counts(21,0,0));
});
test('a shot missing on one side is reported as failed with its side and reason',()=>{
  for(const broken of ['before','after']){
    const w=workspace(),lost=all.at(-1),shots=[...all.slice(0,-1).map(s=>taken(s)),{state:lost.state,width:lost.width,height:lost.height,failed:'Timeout'}];
    side(w,broken,shots);side(w,broken==='before'?'after':'before',all.map(s=>taken(s)));
    const r=run(w);assert.equal(r.status,0,r.stderr);assert.deepEqual(r.counts,counts(20,1,0),broken);
    assert.deepEqual(r.detail.missing,[{name:name(lost),gaps:[{side:broken,reason:'capture failed: Timeout'}]}]);
    assert.match(r.stdout,new RegExp(`${name(lost)} MISSING ${broken}: capture failed: Timeout`));
  }
});
test('a tab that neither side has is a skip, a tab only one side has is not',()=>{
  const skip=s=>s.screen==='gather'&&s.state==='fresh'?{...s,skipped:'no such tab'}:taken(s);
  let w=workspace();side(w,'before',all.map(skip));side(w,'after',all.map(skip));assert.deepEqual(run(w).counts,counts(18,0,3));
  w=workspace();side(w,'before',all.map(skip));side(w,'after',all.map(s=>taken(s)));assert.deepEqual(run(w).counts,counts(18,3,0));
});
test('files left from an earlier run never fill a gap',()=>{
  const w=workspace(),lost=all.at(-1),every=all.map(s=>name(s)+'.png');side(w,'before',all.map(s=>taken(s)));side(w,'after',all.map(s=>taken(s)));assert.equal(run(w).counts.shots,21);
  side(w,'before',all.slice(0,-1).map(s=>taken(s)),{files:every});
  const r=run(w);assert.deepEqual(r.counts,counts(20,1,0));assert.ok(!r.images.includes(name(lost)+'.jpg'));
});
test('missing reports, missing files and repeated records are not complete',()=>{
  let w=workspace();side(w,'before',all.map(s=>taken(s)),{files:all.slice(1).map(s=>name(s)+'.png')});side(w,'after',[...all.map(s=>taken(s)),taken(all[3])]);
  const r=run(w);assert.deepEqual(r.counts,counts(19,2,0));assert.deepEqual(r.detail.missing.map(m=>m.gaps[0].reason),['recorded but the PNG is missing','recorded more than once']);
});
test('no comparison at all, or different settings, stops the run',()=>{
  let w=workspace();side(w,'before',all.map(s=>taken(s)),{report:false});side(w,'after',all.map(s=>taken(s)));let r=run(w);assert.notEqual(r.status,0);assert.match(r.stderr,/No complete comparison/);
  w=workspace();side(w,'before',all.map(s=>taken(s)));side(w,'after',all.map(s=>taken(s)),{meta:{...settings,screens:['title','home']}});r=run(w);assert.notEqual(r.status,0);assert.match(r.stderr,/different settings/);
});
test('capture drops the previous report before it starts',()=>{
  const w=workspace(),out=side(w,'before',all.map(s=>taken(s)));
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/screenshots/capture.mjs',import.meta.url)),'--root',w.root,'--out',out],{encoding:'utf8',env:{...process.env,PLAYWRIGHT_MODULE:path.join(w.root,'absent.mjs')}});
  assert.notEqual(r.status,0);assert.equal(fs.existsSync(path.join(out,'report.json')),false);
});

// Simulates a checkout: which tabs the navigation has and which one is open after the title.
function captured(w,n,{tabs,first,screens='title,home,gather',stuck=[]}){
  const root=w.dir(n+'-src'),fake=w.dir(n+'-browser.mjs'),out=w.dir(n);fs.mkdirSync(path.join(root,'src'),{recursive:true});
  for(const f of ['engine.js','save-storage.js'])fs.writeFileSync(path.join(root,'src',f),'export {};');fs.writeFileSync(path.join(root,'package.json'),'{"type":"module"}');
  fs.writeFileSync(fake,`import fs from 'node:fs';const tabs=${JSON.stringify(tabs)};const png=Buffer.from('${png.toString('hex')}','hex');
function newPage(){let open=null;const find=s=>{if(s.includes('.selected'))return tabs.filter(t=>t===open);const m=/data-tab="([^"]+)"/.exec(s);return m?tabs.filter(t=>t===m[1]):[];};
return {on(){},goto:async()=>{},waitForSelector:async()=>{},waitForTimeout:async()=>{},click:async()=>{open=${JSON.stringify(first)};},evaluate:async()=>0,
locator:s=>({count:async()=>find(s).length,first:()=>({evaluate:async()=>{if(!${JSON.stringify(stuck)}.includes(find(s)[0]))open=find(s)[0];},getAttribute:async()=>find(s)[0]})}),
screenshot:async({path})=>fs.writeFileSync(path,Buffer.concat([png,Buffer.from('open:'+open)]))};}
export const chromium={launch:async()=>({newContext:async()=>({newPage:async()=>newPage(),close:async()=>{}}),close:async()=>{}})};`);
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/screenshots/capture.mjs',import.meta.url)),'--root',root,'--out',out,'--states','fresh','--sizes','1280x720',...(screens?['--screens',screens]:[])],{encoding:'utf8',env:{...process.env,PLAYWRIGHT_MODULE:fake}});
  assert.equal(r.status,0,r.stderr);const seen=s=>{const f=path.join(out,s+'-fresh-1280x720.png');return fs.existsSync(f)?fs.readFileSync(f,'latin1').split('open:')[1]:null;};
  return {seen,shots:JSON.parse(fs.readFileSync(path.join(out,'report.json'),'utf8')).shots};
}
test('the entry screen is captured before any tab is opened, whatever the order of --screens',()=>{
  for(const screens of ['title,home,gather','gather,home','title,gather,entry']){
    const c=captured(workspace(),'x',{tabs:['home','gather','craft'],first:'craft',screens});
    assert.equal(c.seen('entry'),'craft',screens);assert.deepEqual(c.shots.filter(s=>s.screen==='entry').map(s=>s.tab),['craft'],screens);
    assert.equal(c.seen('gather'),'gather',screens);if(screens.includes('home'))assert.equal(c.seen('home'),'home',screens);
  }
  assert.equal(captured(workspace(),'x',{tabs:['home'],first:'home',screens:'title'}).seen('entry'),null);
});
test('without a home tab the entry screen is still captured and home is not made up',()=>{
  const c=captured(workspace(),'x',{tabs:['gather'],first:'gather'});
  assert.equal(c.seen('entry'),'gather');assert.equal(c.seen('home'),null);assert.match(c.shots.find(s=>s.screen==='home').skipped,/no such tab/);
});
test('entry screens on different tabs are shown but marked as different screens',()=>{
  const w=workspace();captured(w,'before',{tabs:['gather'],first:'gather'});captured(w,'after',{tabs:['home','gather'],first:'home'});
  const r=run(w);assert.equal(r.status,0,r.stderr);assert.deepEqual(r.counts,counts(3,1,0));
  const entry=r.detail.sheets.find(s=>s.file.startsWith('entry-'));assert.equal(entry.same,null);assert.equal(entry.differentScreens,true);assert.deepEqual(entry.entry,{before:'gather',after:'home'});
  assert.match(r.stdout,/entry-fresh-1280x720\.jpg DIFFERENT SCREENS before=gather after=home/);
  assert.deepEqual(r.detail.missing.map(m=>[m.name,m.gaps[0].side]),[['home-fresh-1280x720','before']]);
});
test('equal bytes are not called identical when the entry tabs differ or are unknown',()=>{
  for(const [before,after,same] of [['home','home',true],['gather','home',null],['','',null],['../x','../x',null]]){
    const w=workspace();side(w,'before',all.map(s=>taken(s,before)));side(w,'after',all.map(s=>taken(s,after)));
    const sheets=run(w).detail.sheets;assert.equal(sheets.filter(s=>s.file.startsWith('entry-')).length,6);for(const s of sheets)assert.equal(s.same,s.file.startsWith('entry-')?same:true,s.file);
  }
});
test('a tab that does not open is a failure of that screen only, not a picture of another one',()=>{
  const w=workspace(),tabs=['home','gather'];captured(w,'before',{tabs,first:'home'});
  const c=captured(w,'after',{tabs,first:'home',stuck:['gather']});
  assert.equal(c.seen('gather'),null);assert.equal(c.seen('home'),'home');assert.match(c.shots.find(s=>s.screen==='gather').failed,/did not open \(still on home\)/);
  const r=run(w);assert.equal(r.status,0,r.stderr);assert.deepEqual(r.counts,counts(3,1,0));
  assert.deepEqual(r.detail.missing.map(m=>[m.name,m.gaps.map(g=>g.side)]),[['gather-fresh-1280x720',['after']]]);assert.match(r.detail.missing[0].gaps[0].reason,/did not open/);
});
test('leaving out --screens captures title, entry, home and gather',()=>{
  const c=captured(workspace(),'x',{tabs:['home','gather'],first:'home',screens:null});
  assert.deepEqual(c.shots.map(s=>s.screen),['title','entry','home','gather']);
});
test('an entry tab known on one side only is never called identical',()=>{
  const w=workspace();side(w,'before',all.map(s=>taken(s,'home')));side(w,'after',all.map(s=>taken(s,'')));
  const entries=run(w).detail.sheets.filter(s=>s.file.startsWith('entry-'));assert.equal(entries.length,6);for(const s of entries){assert.equal(s.same,null);assert.equal(s.differentScreens,true);}
});
