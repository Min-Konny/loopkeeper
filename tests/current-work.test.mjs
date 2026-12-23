import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ACTIONS,RECIPES,createGame,startAction} from '../src/engine.js?v=0.6.140';
import {text as translate} from '../src/i18n.js?v=0.6.140';
const main=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const defs=[...ACTIONS,...RECIPES];
const activity=async()=>(await import('../src/skill-activity.js')).skillActivity;
const chopping=paused=>{const s=createGame();assert.ok(startAction(s,'chop_wood').ok);s.settings.paused=paused;return s;};
const skillOf=id=>defs.find(d=>d.id===id).skill;

// The real sidebar template and the real current-work panel from main.js.
async function render(s,selectedSkill) {
  const skillActivity=await activity(),out={};
  const list=main.match(/  (?:const activity=[^\n]*\n  )?setHTML\(\s*"#skill-list",[\s\S]*?\.join\(""\),\s*\);/)[0];
  const names=['state','ACTIONS','RECIPES','SKILLS','skillVisible','skillLevel','selectedSkill','escape','uiText','entityText','skillIcons','icon','progress','setHTML','skillActivity'];
  new Function(...names,list)(s,ACTIONS,RECIPES,[{id:skillOf('chop_wood')},{id:skillOf('quarry_stone')}],()=>true,()=>({level:3,progress:0}),selectedSkill,x=>x,(k,v)=>translate(k,v,'ja'),(_,x)=>x.id,{},()=>'',()=>0,(k,v)=>out[k]=v,skillActivity);
  return Object.fromEntries(out['#skill-list'].split('</button>').filter(Boolean).map(b=>[b.match(/data-skill="([^"]+)"/)[1],b]));
}
test('browsing another skill keeps the running one named in words, not only by color',async()=>{
  const s=chopping(false),before=JSON.stringify(s),rows=await render(s,skillOf('quarry_stone'));
  assert.match(rows[skillOf('chop_wood')],/>実行中</);assert.match(rows[skillOf('chop_wood')],/aria-label="[^"]*実行中"/);
  assert.match(rows[skillOf('quarry_stone')],/aria-pressed="true"/);assert.doesNotMatch(rows[skillOf('quarry_stone')],/実行中/);
  assert.equal(JSON.stringify(s),before);
});
test('a paused job says so in the skill list and in the current-work panel',async()=>{
  const rows=await render(chopping(true),skillOf('quarry_stone'));
  assert.match(rows[skillOf('chop_wood')],/>時間停止中</);assert.doesNotMatch(rows[skillOf('chop_wood')],/実行中/);
  const cell=main.match(/working \? (`<span data-work-time><\/span>.*?`) : state\.settings\.paused \?/)[1];
  const panel=paused=>new Function('state','uiText','return '+cell)({settings:{paused}},k=>translate(k,undefined,'ja'));
  assert.match(panel(true),/時間停止中/);assert.doesNotMatch(panel(false),/時間停止中/);
});
test('no skill is marked while idle or in combat, and every language has the words',async()=>{
  const skillActivity=await activity(),s=createGame();assert.equal(skillActivity(s,defs),null);
  const fight=chopping(false);fight.run.status='combat';assert.equal(skillActivity(fight,defs),null);
  for(const locale of ['ja','en','zh-CN','ko'])assert.equal(new Set(['queueUi.running','camp.paused'].map(k=>translate(k,undefined,locale)).filter(v=>v&&!v.includes('.'))).size,2,locale);
});

// Opens with main.js's own statement, closes with main.js's own handler.
function openAndClose(kind,paused) {
  const s=chopping(paused),overlayPause=new Map(),dialog={showModal(){},innerHTML:''};
  const open=kind==='guide'?main.match(/case 'gather-display-guide':(.*?)break;/)[1]:main.match(/if\(card && action\)\{(gatherDetailId=id;.*?state\.settings\.paused=true;)/)[1];
  new Function('state','overlayPause','gatherGuideDialog','gatherDetailDialog','renderGatherGuide','id','let gatherDetailId;'+open)(s,overlayPause,dialog,dialog,()=>{},'quarry_stone');
  assert.equal(s.settings.paused,true,'open dialogs hold the clock');
  const close=main.match(/function resumeAfterDialogClose\(event\) \{[\s\S]*?\n\}/)[0];
  new Function('state','overlayPause','queueIssue','hasUpgrade','session','document','getAugmentStatus','getClockStatus','saveGame','render','performance','event','let lastTick;'+close+';resumeAfterDialogClose(event)')
    (s,overlayPause,()=>null,()=>false,{owned:true},{hidden:false,querySelector:()=>null},()=>({offer:[]}),()=>({kind:'work'}),()=>{},()=>{},{now:()=>0},{currentTarget:dialog});
  assert.equal(overlayPause.size,0);return s;
}
for(const kind of ['details','guide'])test(`closing the gathering ${kind} keeps a manual pause and resumes only running work`,()=>{
  const held=openAndClose(kind,true);assert.equal(held.settings.paused,true);assert.equal(held.run.activeAction.id,'chop_wood');
  assert.equal(openAndClose(kind,false).settings.paused,false);
});
