import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
// Import specifiers carry a cache version of their own; only text a player can see matters here.
const shown=name=>read(name).replace(/\?v=[\w.-]+/g,'');
const sources=['src/main.js','src/title-screen.js','src/help-copy.js'];

test('the title, sidebar and guide show the shared version, never a typed one',()=>{
  for(const name of sources)assert.equal(shown(name).match(/v?\d+\.\d+\.\d{2,}/),null,name+' has a typed release number');
  assert.match(shown('src/title-screen.js'),/v\$\{VERSION\}/);
  assert.match(shown('src/main.js'),/data-command="updates-menu">[^\n]*<b>v\$\{VERSION\}<\/b>/,'sidebar');
  assert.match(shown('src/main.js'),/HOW TO SURVIVE · v\$\{VERSION\}</,'guide');
  for(const name of ['src/main.js','src/title-screen.js'])assert.match(read(name),/import \{VERSION\} from '\.\/version\.js\?v=/,name);
});
test('the shared version is the newest release in the changelog',async()=>{
  const {VERSION}=await import('../src/version.js');
  assert.equal(VERSION,read('src/changelog.js').match(/"version":"([^"]+)"/)[1]);
});
