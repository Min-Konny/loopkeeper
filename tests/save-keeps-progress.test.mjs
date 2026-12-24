import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine.js';
import * as L from '../src/legacy-engine.js';
import {STORAGE_KEY,decodeRecord,readBackups,writeStoredGame,replaceStoredGame} from '../src/save-storage.js';

// Synthetic storage only: like localStorage, a write over the quota throws and changes nothing.
function storage(quota=Infinity){
  const map=new Map(),used=(skip='')=>[...map].reduce((n,[k,v])=>k===skip?n:n+k.length+v.length,0);
  return {map,used,limit(n){quota=n;},getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k),
    setItem(k,v){v=String(v);if(used(k)+k.length+v.length>quota)throw new DOMException('full','QuotaExceededError');map.set(k,v);}};
}
const minute=60000,start=1.8e12;
const wood=raw=>decodeRecord(raw)?.run.resources.wood;
const at=(s,n)=>{s.run.resources.wood=n;return s;};

test('automatic saving continues when only the backups no longer fit',()=>{
  const s=E.createGame(),probe=storage();writeStoredGame(probe,at(s,1),{now:start});
  for(const room of [1.05,1.8,3,4.5]){
    const st=storage(Math.ceil(probe.used()*room));
    for(let i=1;i<=12;i++){writeStoredGame(st,at(s,i),{now:start+i*61000});assert.equal(wood(st.getItem(STORAGE_KEY)),i,`room ${room}`);}
  }
});
test('older backups make room for a save that has grown',()=>{
  const s=E.createGame(),st=storage();for(let i=1;i<=6;i++)writeStoredGame(st,at(s,i),{now:start+i*61000});
  st.limit(st.used());s.run.log=Array.from({length:30},(_,i)=>({id:i+1,time:0,text:'x'.repeat(60)}));s.run.logSeq=30;
  writeStoredGame(st,at(s,7),{now:start+6*61000+2000});
  assert.equal(wood(st.getItem(STORAGE_KEY)),7);
  const left=readBackups(st);assert.ok(left.length>0&&left.length<5);assert.equal(wood(left[0].record),5);
});
test('a save that cannot fit at all still fails, with the old save and backups intact',()=>{
  const s=E.createGame(),st=storage();for(let i=1;i<=3;i++)writeStoredGame(st,at(s,i),{now:start+i*61000});
  const before=new Map(st.map);st.limit(st.used());
  // Four times the size of everything stored, but still a valid game.
  s.run.log=Array.from({length:40},(_,i)=>({id:i+1,time:0,text:'x'.repeat(1000)}));s.run.logSeq=40;assert.ok(E.parseSave(E.serializeGame(s)));
  assert.throws(()=>writeStoredGame(st,at(s,9),{now:start+9*61000}));
  assert.deepEqual(st.map,before);
});
test('an import never replaces the current run without keeping it as a backup',()=>{
  const s=at(E.createGame(),5),st=storage();writeStoredGame(st,s,{now:start});st.limit(st.used()+50);
  assert.throws(()=>replaceStoredGame(st,s,at(E.createGame(),99),{now:start+minute}));
  assert.equal(wood(st.getItem(STORAGE_KEY)),5);
});
test('backups continue after the computer clock is set back',()=>{
  const s=E.createGame(),st=storage();for(let i=1;i<=3;i++)writeStoredGame(st,at(s,i),{now:start+i*61000});
  const back=start-30*86400000;for(let i=4;i<=9;i++)writeStoredGame(st,at(s,i),{now:back+i*61000});
  assert.equal(wood(readBackups(st)[0].record),8);
  const count=readBackups(st).map(b=>b.savedAt).join();writeStoredGame(st,at(s,10),{now:back+9*61000+2000});
  assert.equal(readBackups(st).map(b=>b.savedAt).join(),count,'still at most one automatic backup a minute');
});
test('a long endless run stays saveable when its damage totals reach the limit',()=>{
  const s=E.parseSave(fs.readFileSync(new URL('./fixtures/campaign/economic-earned-boss.json',import.meta.url),'utf8'));
  s.run.strategy={constructionUntil:0,focus:0,eligible:false,aidUsed:false,...s.run.strategy,playerDamage:1e9-1,facilityDamage:1e9-1};
  assert.ok(E.parseSave(E.serializeGame(s)));
  s.settings.paused=false;for(let i=0;i<1200&&s.run.status==='combat';i++)E.advanceTime(s,.25);
  assert.equal(s.run.status,'cleared');assert.equal(s.run.strategy.playerDamage,1e9);assert.equal(s.run.strategy.facilityDamage,1e9);
  assert.ok(E.parseSave(E.serializeGame(s)));
});
test('a version 1 save can finish its life and start the next one',()=>{
  for(const leave of ['restartRun','abandonRun']){
    const old=L.createGame();old.meta.skills.logging.xp=old.run.skills.logging.xp=500;old.meta.generation=4;
    if(leave==='restartRun'){old.run.status='dead';old.run.hp=0;old.settings.paused=true;}
    const s=E.parseSave(JSON.stringify(old));assert.ok(s);assert.equal(s.version,1);
    assert.equal(E[leave](s).ok,true);assert.equal(s.version,2);
    assert.ok(E.parseSave(E.serializeGame(s)));assert.equal(E.confirmRun(s,{}).ok,true);
    const next=E.parseSave(E.serializeGame(s));assert.ok(next);
    assert.equal(next.meta.generation,5);assert.equal(next.meta.skills.logging.xp,500);assert.equal(next.run.status,'preparing');
  }
});
test('loading a template never adds a second one-off reservation that a reload would drop',()=>{
  const s=E.parseSave(fs.readFileSync(new URL('./fixtures/campaign/martial-earned-boss.json',import.meta.url),'utf8'));
  s.settings.paused=false;for(let i=0;i<1200&&s.run.status==='combat';i++)E.advanceTime(s,.25);assert.equal(E.startEndless(s).ok,true);
  s.run.facilities.barricade=5;for(const id of ['wood','stone','ingot'])s.run.resources[id]=9999;s.run.queue=[];
  assert.equal(E.enqueueGoal(s,'reinforce_barricade',1).ok,true);assert.equal(E.enqueueAction(s,'chop_wood',2).ok,true);
  assert.equal(E.saveTemplate(s,'fence').ok,true);
  const index=s.meta.templates.length-1;assert.equal(E.getTemplatePreview(s,index).items[0].status,'skip');
  assert.equal(E.loadTemplate(s,index).added,1);
  const ids=x=>x.run.queue.map(q=>q.id);assert.deepEqual(ids(s),['reinforce_barricade','chop_wood','chop_wood']);
  assert.deepEqual(ids(E.parseSave(E.serializeGame(s))),ids(s));
});
test('an import that only fits without its backup is refused at every storage size',()=>{
  const s=at(E.createGame(),5),next=at(E.createGame(),99);
  next.run.log=Array.from({length:30},(_,i)=>({id:i+1,time:0,text:'x'.repeat(100)}));next.run.logSeq=30;
  const probe=storage();writeStoredGame(probe,s,{now:start});let refused=0,done=0;
  for(let quota=probe.used();quota<probe.used()*6;quota+=150){
    const st=storage();writeStoredGame(st,s,{now:start});st.limit(quota);
    try{replaceStoredGame(st,s,next,{now:start+5000});done++;}catch{refused++;assert.equal(wood(st.getItem(STORAGE_KEY)),5);continue;}
    assert.ok(readBackups(st).some(b=>wood(b.record)===5),`quota ${quota}`);
  }
  assert.ok(refused&&done);
});
test('continuing from a backup makes room for the unreadable original, or changes nothing',()=>{
  const s=E.createGame(),full=storage();for(let i=1;i<=6;i++)writeStoredGame(full,at(s,i),{now:start+i*61000});
  const broken=full.getItem(STORAGE_KEY).slice(0,-30);
  const st=storage();for(const [k,v] of full.map)st.map.set(k,v);st.map.set(STORAGE_KEY,broken);st.limit(st.used());
  writeStoredGame(st,at(s,5),{now:start+9*61000});
  assert.equal(wood(st.getItem(STORAGE_KEY)),5);assert.equal(st.getItem(STORAGE_KEY+'-unreadable'),broken);assert.ok(readBackups(st).length>0);
  const none=storage();none.map.set(STORAGE_KEY,broken);none.limit(none.used());const before=new Map(none.map);
  assert.throws(()=>writeStoredGame(none,at(s,5),{now:start+9*61000}));assert.deepEqual(none.map,before);
});
