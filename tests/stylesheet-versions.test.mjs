import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r\n','\n');
const html=read('index.html');
const sheets=[...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(tag=>tag[0].match(/href="\.\/([^"?]+)(?:\?v=([^"]*))?"/).slice(1));

test('every stylesheet is requested with a version',()=>{
  assert.ok(sheets.length>10);
  for(const [file,version] of sheets)assert.match(version??'',/^\d+\.\d+\.\d+/,file+' has no version');
});
// These URLs end in the first 8 hex digits of the file's SHA-256, so an edit without a new URL fails here.
test('the battle, motion and legacy stylesheets get a new URL whenever their content changes',()=>{
  for(const name of ['battle','motion','legacy']){
    const file=`src/${name}.css`,hash=createHash('sha256').update(read(file)).digest('hex').slice(0,8),found=sheets.filter(s=>s[0]===file);
    assert.equal(found.length,1,file);assert.ok(found[0][1]?.endsWith('-'+hash),`${file}: index.html must use ?v=<release>-${hash}`);
  }
});
