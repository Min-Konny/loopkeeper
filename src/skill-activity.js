// Which skill the current work uses, so browsing another skill never hides it. Copy keys only.
export function skillActivity(state, definitions) {
  const skill = state.run.status === 'preparing' && state.run.activeAction && definitions.find(item => item.id === state.run.activeAction.id)?.skill;
  return skill ? {skill, copy: state.settings.paused ? 'camp.paused' : 'queueUi.running'} : null;
}
