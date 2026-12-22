import {mountTitleArtwork} from './title-artwork.js?v=0.6.140';
import {getUILocale,subscribeLocale} from './i18n.js?v=0.6.140';
import {copySpan,languageControlMarkup,mountLocaleControls} from './locale-controls.js?v=0.6.140';
import {titleText as t,readUILocale} from './title-copy.js?v=0.6.140';
import {inspectTitleSave,titlePreferences,saveTitlePreferences,startTitleChallenge,withTitleWriter} from './title-state.js?v=0.6.140';
import {createGame} from './engine.js?v=0.6.140';
import {replayAchievementsMarkup} from './replay-achievements-ui.js?v=0.6.140';
import {VERSION} from './version.js?v=0.6.140';
// Decorative vectors keep a consistent silhouette across the four locales.
const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">${path}</svg>`;
const ICONS={
  continue:icon('<path d="M6 3h12M6 21h12M8 3v4c0 3 4 4 4 5s-4 2-4 5v4M16 3v4c0 3-4 4-4 5s4 2 4 5v4M10 19l2-2 2 2"/>'),
  new:icon('<path d="M4 3l5 1 6 8m-3 4 4-4m-1 3 5 5m0-17-5 1-6 8m3 4-4-4m1 3-5 5M3 18l3 3m12-3 3 3"/>'),
  settings:icon('<path d="m10 3-.7 2.2-2 .9-2-.9-1.5 2.5 1.5 1.6v2.4l-1.5 1.6 1.5 2.5 2-.9 2 .9.7 2.2h3l.7-2.2 2-.9 2 .9 1.5-2.5-1.5-1.6V9.3l1.5-1.6-1.5-2.5-2 .9-2-.9L13 3z" transform="translate(.5 1)"/><circle cx="12" cy="11.5" r="2.6"/>'),
  achievements:icon('<path d="M8 3h8v5a4 4 0 0 1-8 0zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 1v5m-4 3h8m-9 0v-2h10v2"/>'),
};
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let storage;try{storage=localStorage;}catch{storage={getItem(){throw Error('Storage unavailable');}};}
const locale=readUILocale(storage);
mountLocaleControls(document,storage);
let slot=inspectTitleSave(storage),busy=false,opener,artwork;
const pressTimers=new WeakMap();
const root=document.createElement('section');root.id='title-screen';root.setAttribute('role','main');root.lang=locale;
const dialog=document.createElement('dialog');dialog.id='title-dialog';dialog.setAttribute('aria-labelledby','title-dialog-heading');
document.body.classList.add('title-mode');document.getElementById('app').hidden=true;
document.getElementById('boot-state')?.remove();document.body.prepend(root);document.body.append(dialog);
function render(){
  root.lang=getUILocale();
  slot=inspectTitleSave(storage);
  const valid=!!slot.game,unavailable=slot.kind==='unavailable';
  const hint=t(slot.kind==='backup'?'title.backupHint':slot.kind==='corrupt'?'title.corruptHint':unavailable?'title.storageError':valid?'title.resumeHint':'title.emptyHint');
  artwork?.destroy();
  root.innerHTML=`<div class="title-stage"><img class="title-background" src="./assets/title/forest-title.png" alt="" fetchpriority="high"><canvas class="title-motion" aria-hidden="true"></canvas><div class="title-shade"></div><section class="title-menu" aria-label="${t('title.menu')}"><div class="title-emblem" aria-hidden="true">${ICONS.continue}</div><h1>LoopKeeper</h1><p class="title-subtitle">IDLE DEFENSE</p><div class="title-rule"></div><nav>${['continue','new','settings','achievements'].map(action=>`<button type="button" data-title-action="${action}" ${action==='continue'&&!valid||action==='new'&&unavailable?'disabled':''} class="${(valid?action==='continue':action==='new')?'title-primary':''}"><span class="title-icon" aria-hidden="true">${ICONS[action]}</span><span class="title-label">${t('title.'+action)}</span></button>`).join('')}</nav><div class="title-save"><span class="title-save-mark" aria-hidden="true"></span><div><strong>${valid?escape(t('title.record',{generation:slot.game.meta.generation,wave:slot.game.meta.bestWave})):t('title.new')}</strong><p>${escape(hint)}</p></div></div><p id="title-status" role="status" aria-live="polite"></p></section><footer class="title-footer"><span>${t('title.tagline')}</span><span>v${VERSION}</span></footer></div>`;
  artwork=mountTitleArtwork(root,()=>titlePreferences(storage,slot));
}
function message(text){root.querySelector('#title-status').textContent=text;}
function showDialog(heading,body){opener=document.activeElement;dialog.innerHTML=`<div class="title-dialog-header"><h2 id="title-dialog-heading">${copySpan(heading)}</h2><button type="button" data-title-close aria-label="${t('title.close')}" data-ui-aria="title.close">×</button></div>${body}`;dialog.showModal();}
dialog.addEventListener('close',()=>{const target=opener?.isConnected?opener:root.querySelector('[data-title-action="'+(opener?.dataset.titleAction||'settings')+'"]');target?.focus({preventScroll:true});});
dialog.addEventListener('click',e=>{if(e.target.closest('[data-title-close]'))dialog.close();});
dialog.addEventListener('change',e=>{if(e.target.id==='title-reset-ack')dialog.querySelector('[data-title-reset]').disabled=!e.target.checked;});
async function openGame(){
  if(busy)return;busy=true;root.querySelectorAll('button').forEach(b=>b.disabled=true);message(t('title.loading'));
  try{
    const loading=document.createElement('section');loading.className='boot-screen';loading.setAttribute('role','status');loading.textContent=t('title.loading');document.getElementById('app').replaceChildren(loading);
    document.getElementById('app').hidden=false;root.hidden=true;document.body.classList.remove('title-mode');
    await import('./main.js?v=0.6.140-ux226');artwork?.destroy();dialog.close();
  }catch(error){console.error('Game startup failed',error);document.getElementById('app').hidden=true;root.hidden=false;document.body.classList.add('title-mode');render();message(t('title.loadError'));const retry=document.createElement('button');retry.textContent=t('title.retry');retry.onclick=()=>location.reload();root.querySelector('.title-menu').append(retry);}
  // A partially imported game must be reloaded, rather than initialized twice.
}
async function newChallenge(){
  if(busy)return;busy=true;
  try{await withTitleWriter(navigator.locks,()=>startTitleChallenge(storage,slot.raw));dialog.close();busy=false;await openGame();}
  catch(error){busy=false;console.error('New challenge failed',error);message(t(error.message==='Writer busy'?'title.busy':'title.error'));dialog.close();render();message(t(error.message==='Writer busy'?'title.busy':'title.error'));}
}
root.addEventListener('click',e=>{
  const button=e.target.closest('[data-title-action]');
  const action=button?.dataset.titleAction;if(!action||busy||button.disabled)return;
  // Native button activation covers mouse, touch, Enter and Space; leave navigation synchronous.
  button.classList.add('title-pressed');
  clearTimeout(pressTimers.get(button));
  pressTimers.set(button,setTimeout(()=>button.classList.remove('title-pressed'),180));
  // Refresh without replacing focused controls, so a changed save cannot be reset
  // under an obsolete confirmation. The mutation itself compares the raw record.
  slot=inspectTitleSave(storage);
  if(action==='continue'){if(slot.game)openGame();return;}
  if(action==='new'){
    if(slot.kind==='unavailable'){message(t('title.storageError'));return;}
    if(slot.kind==='empty'){newChallenge();return;}
    showDialog('title.resetHeading',`<p>${t(slot.game?'title.resetBody':'title.corruptReset')}</p><label class="title-check"><input type="checkbox" id="title-reset-ack">${copySpan('title.resetAck')}</label><div class="title-dialog-actions"><button data-title-close>${copySpan('title.cancel')}</button><button data-title-reset disabled>${copySpan('title.resetConfirm')}</button></div>`);
  }
  if(action==='achievements'){
    showDialog('title.achievements',slot.kind==='corrupt'||slot.kind==='unavailable'?`<p>${t('title.achievementUnavailable')}</p>`:replayAchievementsMarkup(slot.game||createGame()));
    dialog.insertAdjacentHTML('beforeend',`<div class="title-dialog-actions"><button type="button" data-title-close>${copySpan('title.close')}</button></div>`);
    const details=dialog.querySelector('details');if(details)details.open=true;
  }
  if(action==='settings'){
    if(!['valid','empty'].includes(slot.kind)){showDialog('title.settings',`${languageControlMarkup()}<p>${copySpan('title.settingsUnavailable')}</p>`);return;}
    const prefs=titlePreferences(storage,slot);
    showDialog('title.settings',`${languageControlMarkup()}<p>${copySpan('title.settingsHint')}</p><form id="title-settings-form">${['sound','music','ambient'].map(key=>`<label class="title-range">${copySpan('settings.'+key)}<input name="${key}Volume" type="range" min="0" max="1" step="0.05" value="${prefs[key+'Volume']}"></label>`).join('')}${[['effectsEnabled','effects'],['pauseWhenHidden','hiddenPause']].map(([key,label])=>`<label class="title-check"><input name="${key}" type="checkbox" ${prefs[key]?'checked':''}>${copySpan('settings.'+label)}</label>`).join('')}<div class="title-dialog-actions"><button type="button" data-title-close>${copySpan('title.cancel')}</button><button type="submit">${copySpan('title.save')}</button></div></form>`);
  }
});
dialog.addEventListener('click',e=>{if(e.target.closest('[data-title-reset]')&&dialog.querySelector('#title-reset-ack')?.checked)newChallenge();});
dialog.addEventListener('submit',async e=>{
  if(e.target.id!=='title-settings-form')return;e.preventDefault();if(busy)return;busy=true;
  const form=new FormData(e.target),prefs={};for(const key of ['soundVolume','musicVolume','ambientVolume'])prefs[key]=Number(form.get(key));for(const key of ['effectsEnabled','pauseWhenHidden'])prefs[key]=form.has(key);
  try{await withTitleWriter(navigator.locks,()=>saveTitlePreferences(storage,prefs,slot.raw));dialog.close();render();message(t('title.saved'));}
  catch(error){dialog.close();message(t(error.message==='Writer busy'?'title.busy':'title.error'));}
  finally{busy=false;}
});
render();

subscribeLocale(()=>{if(!root.hidden&&!busy){const action=document.activeElement?.dataset.titleAction;render();if(action)root.querySelector('[data-title-action="'+action+'"]')?.focus({preventScroll:true});}});
