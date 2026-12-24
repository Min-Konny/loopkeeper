import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import {STORAGE_KEY,commitStoredGameEdit,decodeRecord,loadStoredGame,readBackups,replaceStoredGame,storedGameReadable,unreadableRecord,writeStoredGame} from '../src/save-storage.js';

const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const start=1.8e12,hour=3600000,wood=raw=>decodeRecord(raw).run.resources.wood;
const at=(s,n)=>{s.run.resources.wood=n;return s;};
const saved=st=>readBackups(st).map(b=>wood(b.record));
// Saves at 1, 2, ... 6 hours leave five hourly backups: 5, 4, 3, 2, 1.
function hourly(s,st){for(let i=1;i<=6;i++)writeStoredGame(st,at(s,i),{now:start+i*hour});assert.deepEqual(saved(st),[5,4,3,2,1]);return start+6*hour;}

test('many setting changes in a minute use one backup slot',()=>{
  const s=E.createGame(),st=storage(),now=hourly(s,st);
  for(let i=0;i<20;i++)commitStoredGameEdit(st,at(s,10+i),s,{now:now+i*1000});
  assert.deepEqual(saved(st),[29,5,4,3,2],'the newest state and every hour except the oldest remain');
});
test('steady setting changes still keep about one backup a minute',()=>{
  const s=E.createGame(),st=storage(),now=hourly(s,st);
  for(let i=0;i<=12;i++)commitStoredGameEdit(st,at(s,100+i),s,{now:now+i*10000});
  assert.deepEqual(saved(st),[112,111,105,5,4]);
});
test('a setting change never replaces the backup made before an import',()=>{
  const s=at(E.createGame(),7),st=storage();writeStoredGame(st,s,{now:start});
  let live=replaceStoredGame(st,s,at(E.createGame(),50),{now:start+1000});
  for(let i=0;i<3;i++)live=commitStoredGameEdit(st,live,at(live,51+i),{now:start+2000+i*1000});
  assert.ok(saved(st).includes(7));
});
test('a setting change after the clock is set back adds its own backup',()=>{
  const s=E.createGame(),st=storage();writeStoredGame(st,at(s,1),{now:start});
  commitStoredGameEdit(st,at(s,2),s,{now:start});commitStoredGameEdit(st,at(s,3),s,{now:start-hour});
  assert.deepEqual(saved(st).slice(0,2),[3,2]);
});
test('opening from a backup says so, and continuing from it keeps the broken original',()=>{
  const s=E.createGame(),st=storage();writeStoredGame(st,at(s,1),{now:start});writeStoredGame(st,at(s,2),{now:start+hour});
  assert.equal(loadStoredGame(st).backupAt,undefined);
  const broken=st.getItem(STORAGE_KEY).slice(0,-40);st.setItem(STORAGE_KEY,broken);
  const loaded=loadStoredGame(st);assert.equal(loaded.game.run.resources.wood,1);assert.equal(loaded.backupAt,start+hour);assert.ok(loaded.warning);
  writeStoredGame(st,at(loaded.game,3),{now:start+hour+5000});
  const again=loadStoredGame(st);assert.equal(again.game.run.resources.wood,3);assert.equal(again.warning,'');assert.equal(again.backupAt,undefined);
  assert.equal(unreadableRecord(st),broken);
});
test('without a readable backup nothing is offered to continue from',()=>{
  const st=storage();st.setItem(STORAGE_KEY,'{broken');const loaded=loadStoredGame(st);
  assert.equal(loaded.game,null);assert.ok(loaded.warning);assert.equal(loaded.backupAt,undefined);assert.equal(st.getItem(STORAGE_KEY),'{broken');
});
test('starting a life or an early raid keeps its own backup among setting changes',async()=>{
  const {confirmStoredRun}=await import('../src/run-confirmation.js');const own={isOwner:()=>true};
  const s=E.createGame(),st=storage();let live=commitStoredGameEdit(st,at(s,1),at(structuredClone(s),2),{now:start});
  assert.equal(E.abandonRun(live).ok,true);live.run.resources.wood=33;
  const begun=confirmStoredRun(st,live,{...own,now:start+1000});assert.equal(begun.ok,true,begun.reason);live=begun.state;
  for(let i=0;i<3;i++)live=commitStoredGameEdit(st,live,structuredClone(live),{now:start+2000+i*1000});
  assert.deepEqual(saved(st).slice(1),[33,1],'both the last setting change and the finished life stay');
});
test('a setting saved before choosing the backup already continues from it',()=>{
  const s=E.createGame(),st=storage();writeStoredGame(st,at(s,1),{now:start});writeStoredGame(st,at(s,2),{now:start+hour});
  st.setItem(STORAGE_KEY,'{broken');assert.equal(storedGameReadable(st),false);
  const game=loadStoredGame(st).game;commitStoredGameEdit(st,game,structuredClone(game),{now:start+hour+1000});
  assert.equal(storedGameReadable(st),true);assert.equal(unreadableRecord(st),'{broken');
});
