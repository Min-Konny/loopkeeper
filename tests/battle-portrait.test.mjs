import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js?v=0.6.140';
import fs from 'node:fs';
import {battleEnemyArt,villageEnemyArt} from '../src/village-art.js?v=0.6.140-battle1';
import {ROUTES} from '../src/routes.js?v=0.6.140';

test('the enemy in battle is the one the village forecast showed, on every wave',()=>{
  const g=E.createGame();
  for(let wave=0;wave<36;wave++){
    g.run.wave=wave;const enemy=E.getNextEnemy(g),battle=battleEnemyArt(enemy),forecast=villageEnemyArt(enemy);
    assert.equal(battle.generated,forecast.source,`wave ${enemy.wave} ${enemy.name}`);assert.equal(battle.fallback,forecast.fallback,`wave ${enemy.wave}`);
    if(enemy.trait==='flying')assert.equal(battle.visualKind,'winged');
    if(enemy.trait==='armor'&&!enemy.isBoss)assert.equal(battle.visualKind,'knight');
    if(enemy.trait==='combo'&&!enemy.isBoss)assert.equal(battle.visualKind,'raider');
  }
});
test('regional battles keep the artwork of their region',()=>{
  for(const route of ROUTES){
    const enemy={id:'x',wave:20,trait:'armor',isBoss:true};
    const battle=battleEnemyArt(enemy,route.id);assert.equal(battle.generated||battle.fallback,villageEnemyArt(enemy,route.id).source,route.id);
  }
});
test('the battle screen has no portrait order of its own',()=>{
  const source=fs.readFileSync(new URL('../src/battle-ui.js',import.meta.url),'utf8');
  assert.match(source,/battleEnemyArt\(enemy,run\.routes\?\.active\?\.id\)/);assert.doesNotMatch(source,/\["wolf", "raider"/);
});
