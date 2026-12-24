import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createGame} from '../src/engine.js?v=0.6.140';
import {reasonText} from '../src/reason-copy.js?v=0.6.140';
import {loadStoredGame,STORAGE_KEY,writeStoredGame} from '../src/save-storage.js?v=0.6.140';
import {editStoredFarm} from '../src/farm-storage.js?v=0.6.140';
import {settleFarmOffline} from '../src/farm-offline.js?v=0.6.140';
import {editStoredGear} from '../src/gear-storage.js?v=0.6.140';
import {useMeal} from '../src/engine.js?v=0.6.140';
import {setUILocale} from '../src/i18n.js?v=0.6.140';

const kana=/[ぁ-んァ-ヶ]/,store={getItem:()=>null,setItem(){}};
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
function inEach(check){try{for(const locale of ['en','ko','zh-CN']){assert.ok(setUILocale(locale,store));check(locale);}}finally{setUILocale('ja',store);}}

test('save, meal, farm and equipment messages reach players in their own language',()=>{
  const s=createGame(),own={isOwner:()=>true},broken=memory();writeStoredGame(broken,s,{now:1e12});writeStoredGame(broken,s,{now:1e12+1e6});broken.setItem(STORAGE_KEY,'{');
  const lost=memory();lost.setItem(STORAGE_KEY,'{');
  const messages=[loadStoredGame(broken).warning,loadStoredGame(lost).warning,useMeal(s,'food').reason,useMeal(s,'herb_soup').reason,editStoredFarm(memory(),s,'offline',own).reason,settleFarmOffline(memory(),s).reason,editStoredGear(memory(),s,{type:'weapon',id:'none'},own).reason];
  inEach(locale=>{for(const message of messages){assert.ok(message);const shown=reasonText(s,message);assert.notEqual(shown,message);assert.doesNotMatch(shown,kana,`${locale}: ${message}`);}});
  for(const message of messages)assert.equal(reasonText(s,message),message);
});
test('messages written straight into a dialog are translated too',()=>{
  const main=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(main,/early-raid-error\]'\)\.textContent=reasonText\(/);assert.match(main,/companion-error\]'\);if\(error\)error\.textContent=reasonText\(/);
  assert.match(main,/escape\(reasonText\(state,loadWarning\)\)/);
});
test('every fixed message in these modules is translated',()=>{
  // Contracts, regions, merchant and presets translate their own reasons before showing them.
  const files=['save-storage','farm-offline','farm-storage','foundation-storage','early-raid-storage','gear-state','gear-training','companion-state','magic-state','enchantments','meals','game-speed','template-overwrite','material-priority-ui','manual-repeat-storage'];
  const s=createGame(),found=[];
  for(const file of files)for(const m of fs.readFileSync(new URL(`../src/${file}.js`,import.meta.url),'utf8').matchAll(/(?:reason:\s*|fail\(\s*|warning: backup \? '[^']*' : )(['"])([^'"]*。)\1/g))found.push(m[2]);
  for(const m of fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8').matchAll(/(?:toast\(\s*|loadWarning\s*=\s*)(['"])([^'"]*。)\1/g))found.push(m[2]);
  assert.ok(found.length>50);
  inEach(locale=>{for(const message of found)assert.doesNotMatch(reasonText(s,message),kana,`${locale}: ${message}`);});
});
