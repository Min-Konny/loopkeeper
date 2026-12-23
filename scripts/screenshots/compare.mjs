#!/usr/bin/env node
// Lays out "before | after" sheets from two capture.mjs output folders, as JPEG files small enough
// to post on a PR. Uses the same browser as capture.mjs, so it adds no image dependency.
//
//   node scripts/screenshots/compare.mjs --before <dir> --after <dir> --out <dir>
//        [--before-label <text>] [--after-label <text>] [--targets <dir>]
//
// --targets is a folder of reference images named by screen (title.png, home.png, gather.png...).
// An entry sheet uses the image of the tab that was open on the "after" side.
// When one exists for a shot's screen, the sheet gets a third column, "target", on the left, so a
// reviewer always judges the result against the goal and not only against the previous version.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {pairShots} from './pairs.mjs';

const args=Object.fromEntries(process.argv.slice(2).join(' ').split(/\s*--/).filter(Boolean).map(a=>{const [k,...v]=a.trim().split(/\s+/);return [k,v.join(' ')||'1'];}));
const before=path.resolve(args.before),after=path.resolve(args.after),out=path.resolve(args.out||'comparison');
const targets=args.targets?path.resolve(args.targets):null;
const targetFor=screen=>{if(!targets)return null;const file=path.join(targets,screen+'.png');return fs.existsSync(file)?file:null;};
// Sheets from an earlier run must not fill a gap in this one.
let earlier=[];try{earlier=JSON.parse(fs.readFileSync(path.join(out,'comparison.json'),'utf8')).sheets.map(s=>s.file);}catch{}
for(const file of earlier)if(/^[a-z0-9-]+\.jpg$/.test(file))fs.rmSync(path.join(out,file),{force:true});
fs.rmSync(path.join(out,'comparison.json'),{force:true});
const pairs=pairShots(before,after),names=pairs.complete.map(name=>name+'.png').sort();
for(const m of pairs.missing)for(const gap of m.gaps)console.log(`${m.name} MISSING ${gap.side}: ${gap.reason}`);
for(const s of pairs.skipped)console.log(`${s.name} skipped: ${s.reason}`);
if(!names.length)throw Error('No complete comparison: every shot is missing or skipped');
const data=file=>'data:image/png;base64,'+fs.readFileSync(file).toString('base64');
const escape=text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const playwright=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await (playwright.chromium||playwright.default.chromium).launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
fs.mkdirSync(out,{recursive:true});
const made=[];
for(const name of names) {
  const a=fs.readFileSync(path.join(before,name)),b=fs.readFileSync(path.join(after,name));
  // Two entry shots compare only when both sides opened the same, known tab.
  const tabs=pairs.entryTabs[name.replace(/\.png$/,'')],differentScreens=Boolean(tabs)&&(tabs.before!==tabs.after||tabs.before==='unknown');
  const same=differentScreens?null:a.equals(b),width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  // Each side is shown at most 960px wide; phones keep their own size.
  const caption=(side,label)=>escape(label||side)+(tabs?` (entry: ${escape(tabs[side])})`:'')+(differentScreens?' DIFFERENT SCREENS':'');
  const target=targetFor(tabs?tabs.after:name.split('-')[0]),columns=target?3:2;
  const shown=Math.min(target?720:960,width),page=await browser.newPage({viewport:{width:shown*columns+16*(columns+1),height:Math.round(height*shown/width)+64}});
  // The target keeps its own aspect ratio at the same width; it is a goal picture, not a screenshot.
  const goal=target?`<figure style="margin:0"><figcaption style="padding:0 0 8px">target</figcaption><img width="${shown}" src="${data(target)}"></figure>`:'';
  await page.setContent(`<body style="margin:0;background:#101816;color:#e9e6d3;font:14px system-ui"><div style="display:flex;gap:16px;padding:16px;align-items:flex-start">${goal}<figure style="margin:0"><figcaption style="padding:0 0 8px">${caption('before',args['before-label'])}</figcaption><img width="${shown}" src="${data(path.join(before,name))}"></figure><figure style="margin:0"><figcaption style="padding:0 0 8px">${caption('after',args['after-label'])}${same?' (identical)':''}</figcaption><img width="${shown}" src="${data(path.join(after,name))}"></figure></div></body>`);
  const file=name.replace(/\.png$/,'.jpg');
  await page.screenshot({path:path.join(out,file),type:'jpeg',quality:82,fullPage:true});await page.close();
  made.push({file,same,target:Boolean(target),...(tabs?{entry:tabs,differentScreens}:{})});console.log(file,differentScreens?`DIFFERENT SCREENS before=${tabs.before} after=${tabs.after}`:same?'identical':'changed',target?'with target':'');
}
await browser.close();
fs.writeFileSync(path.join(out,'comparison.json'),JSON.stringify({before:args['before-label']||'',after:args['after-label']||'',expected:pairs.expected,sheets:made,skipped:pairs.skipped,missing:pairs.missing},null,1));
