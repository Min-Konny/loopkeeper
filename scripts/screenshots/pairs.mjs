// Decides which "before | after" comparisons are complete. A shot counts only when both captures
// recorded it as taken and both PNG files are really there; everything else is listed with a reason.
import fs from 'node:fs';
import path from 'node:path';

const key=shot=>`${shot.screen}-${shot.state}-${shot.width}x${shot.height}`;
// The title does not depend on the save, so capture.mjs takes it for the first state only.
// Entering the game always gives an "entry" shot, whether or not the settings name it.
export function expectedShots({screens:asked,states,sizes}) {
  const shots=[],screens=asked.some(s=>s!=='title')&&!asked.includes('entry')?['entry',...asked]:asked;
  for(const state of states)for(const [width,height] of sizes)for(const screen of screens)
    if(screen!=='title'||state===states[0])shots.push({screen,state,width,height});
  const keys=shots.map(key);
  if(!shots.length||new Set(keys).size!==keys.length)throw Error('The capture settings are empty or repeat a shot');
  return shots.map((shot,i)=>({...shot,name:keys[i]}));
}
const isPng=file=>{try{const head=fs.readFileSync(file).subarray(0,24);return head.length===24&&head.readUInt32BE(0)===0x89504e47;}catch{return false;}};
const tabName=tab=>typeof tab==='string'&&/^[a-z0-9_-]{1,40}$/i.test(tab)?tab:'unknown';
const same=(a,b)=>a.state===b.state&&a.width===b.width&&a.height===b.height;

export function readReport(dir) {
  try{const report=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'));return Array.isArray(report?.shots)?report:null;}catch{return null;}
}
function sideState(dir,report,shot) {
  if(!report)return {problem:'no capture report'};
  const records=report.shots.filter(r=>r&&typeof r==='object'&&same(r,shot)),mine=records.filter(r=>r.screen===shot.screen);
  if(mine.length>1)return {problem:'recorded more than once'};
  if(mine[0]?.skipped)return {skipped:String(mine[0].skipped)};
  if(mine[0]?.file===shot.name+'.png')return isPng(path.join(dir,shot.name+'.png'))?{tab:tabName(mine[0].tab)}:{problem:'recorded but the PNG is missing'};
  // A tab that did not open names its screen. Any other failure stops the rest of that state and size and names none.
  const failed=mine[0]?.failed?mine[0]:records.find(r=>r.failed&&!r.screen);
  return {problem:failed?'capture failed: '+String(failed.failed):'not recorded'};
}
export function pairShots(beforeDir,afterDir) {
  const before=readReport(beforeDir),after=readReport(afterDir),source=after||before;
  if(!source)throw Error('Neither capture left a report');
  const settings=r=>JSON.stringify([r.screens,r.states,r.sizes]);
  if(before&&after&&settings(before)!==settings(after))throw Error('The two captures used different settings');
  const complete=[],skipped=[],missing=[],entryTabs={};
  for(const shot of expectedShots(source)) {
    const a=sideState(beforeDir,before,shot),b=sideState(afterDir,after,shot);
    // Only a shot that neither side has is a skip. A one-sided gap is an incomplete comparison.
    if(a.skipped&&b.skipped)skipped.push({name:shot.name,reason:b.skipped});
    else {
      const gaps=[['before',a],['after',b]].map(([side,s])=>({side,reason:s.problem||(s.skipped&&'skipped: '+s.skipped)})).filter(g=>g.reason);
      if(gaps.length){missing.push({name:shot.name,gaps});continue;}
      complete.push(shot.name);
      if(shot.screen==='entry')entryTabs[shot.name]={before:a.tab,after:b.tab};
    }
  }
  return {expected:complete.length+skipped.length+missing.length,complete,skipped,missing,entryTabs};
}
