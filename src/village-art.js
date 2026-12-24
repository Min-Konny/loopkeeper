import { generatedEnemySource, enemyPortraitKind, enemyVisualKind } from './enemy-art.js?v=0.6.140';
import { pixelBattlePortrait } from './pixel-battle-art.js?v=0.6.140';
import { forestChiefPortrait } from './forest-chief-art.js?v=0.6.140';
import { routeById } from './routes.js?v=0.6.140';

// Match the encounter artwork used by the battle screen, including regional bosses.
export function villageEnemyArt(enemy, routeId = null) {
  const kind = enemyPortraitKind(enemy);
  const forestChief = enemy.id === 'forest_chief' && enemy.isBoss && !routeId;
  const region = routeById(routeId)?.image;
  const fallback = forestChief ? forestChiefPortrait()
    : pixelBattlePortrait(region ? region.split('/').pop().replace('.svg','') : kind);
  const source = generatedEnemySource(kind, {regional:!!routeId, forestChief, routeId, enemyId:enemy.id, isBoss:!!enemy.isBoss});
  return {source:source || fallback, fallback, generated:!!source};
}

/** The same enemy must look the same in the village forecast and in battle. */
export function battleEnemyArt(enemy,routeId=null){
  const art=villageEnemyArt(enemy,routeId),forestChief=enemy.id==='forest_chief'&&enemy.isBoss&&!routeId;
  return {generated:art.generated?art.source:null,fallback:art.fallback,visualKind:forestChief?'wolf':enemyVisualKind(enemyPortraitKind(enemy),routeId,!routeId&&enemy.isBoss?enemy.id:null)};
}
