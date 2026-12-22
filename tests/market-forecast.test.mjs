import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createGame,enqueueAction,purchaseUpgrade,tradeResource} from '../src/engine.js?v=0.6.140';
import * as UI from '../src/strategy-ui.js?v=0.6.140';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
// Runs the market button's own branch from main.js, with the real trade and the real forecast.
const branch=read('src/main.js').match(/\n  if \(button\.dataset\.tradeResource\) \{[\s\S]*?\n  \}/)[0];
function press(state,resource,side,count=1){
  const said=[];new Function('button','state','tradeResource','marketSide','marketCount','toast','uiText','tradeReason','saveGame','dropQueueForecast',branch)
    ({dataset:{tradeResource:resource}},state,tradeResource,side,count,m=>said.push(m),k=>k,()=>'refused',()=>{},UI.dropQueueForecast);return said[0];
}
// Paused, raid in 22 seconds, one smelting job queued: it needs three ore.
function smelter(ore) {
  const s=createGame();s.meta.points=5000;s.meta.totalPoints=5000;s.meta.bestWave=10;s.meta.settlement=5;
  assert.ok(purchaseUpgrade(s,'action_queue').ok);s.run.skills.smithing.xp=2000;s.run.skills.smithing.level=5;s.run.facilities.market=1;s.run.wave=3;
  Object.assign(s.run.resources,{ore,wood:20,gold:500});s.run.nextWaveAt=s.run.elapsed+22;
  const queued=enqueueAction(s,'smelt_iron',1,'action');assert.ok(queued.ok,queued.reason);s.settings.paused=true;return s;
}
const summary=s=>{const f=UI.queueForecast(s);return {done:f.rows.filter(r=>r.seconds!==null).length,reason:f.rows[0].reason};};
const untouched=s=>JSON.stringify([s.settings.paused,s.run.elapsed,s.run.nextWaveAt,s.run.queue,s.run.activeAction]);

test('buying the missing ore updates the forecast at once and keeps the game paused',()=>{
  const s=smelter(2);assert.equal(summary(s).done,0);assert.match(summary(s).reason,/鉄鉱石/);const before=untouched(s);
  assert.equal(press(s,'ore','buy'),'market.bought');assert.equal(s.run.resources.ore,3);
  assert.deepEqual(summary(s),{done:1,reason:''});assert.equal(untouched(s),before);
});
test('selling needed ore updates the forecast at once and keeps the game paused',()=>{
  const s=smelter(3);assert.equal(summary(s).done,1);const before=untouched(s);
  assert.equal(press(s,'ore','sell'),'market.sold');assert.equal(s.run.resources.ore,2);
  assert.equal(summary(s).done,0);assert.match(summary(s).reason,/鉄鉱石/);assert.equal(untouched(s),before);
});
test('without a completed trade the forecast is still reused',()=>{
  const s=smelter(3),first=UI.queueForecast(s);assert.equal(UI.queueForecast(s),first);
  s.run.facilities.market=0;const before=JSON.stringify(s);assert.equal(press(s,'ore','sell'),'refused');
  assert.equal(JSON.stringify(s),before);s.run.facilities.market=1;assert.equal(UI.queueForecast(s),first);
});
// main.js needs the new export, so a returning visitor must not pair it with a cached strategy-ui.js.
test('the two changed modules are requested under new URLs',()=>{
  const {imports}=JSON.parse(read('index.html').match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.equal(imports['./src/main.js?v=0.6.140-ux226'],'./src/main.js?v=0.6.140-forecast1');
  assert.equal(imports['./src/strategy-ui.js?v=0.6.140'],'./src/strategy-ui.js?v=0.6.140-forecast1');
  for(const name of ['main','mvp-ui'])assert.match(read(`src/${name}.js`),/from '\.\/strategy-ui\.js\?v=0\.6\.140'/);
});
