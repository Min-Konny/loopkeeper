import {synchronizeFreeFeatures}from './free-features.js?v=0.6.140';
import {retainReplayCollection} from './replay-achievements.js?v=0.6.140';
import { createGame, parseSave, serializeGame } from './engine.js?v=0.6.140';
export const STORAGE_KEY = 'tomori-rebirth-v1';
const BACKUP_KEY = `${STORAGE_KEY}-backups`;
const ARCHIVE_KEY = `${STORAGE_KEY}-unreadable`;
const RESET_KEY = `${STORAGE_KEY}-before-reset`;

export function readResetBackup(storage) {
  try { return decodeRecord(storage.getItem(RESET_KEY)); } catch { return null; }
}

// Commit storage before the caller replaces its live game. A failed write leaves
// the current primary save intact and never returns a fresh game to the UI.
export function resetStoredGame(storage, current, { now = Date.now() } = {}) {
  const oldPayload = serializeGame(current);
  if (!parseSave(oldPayload)) throw new Error('Invalid current game');
  const fresh = createGame();
  retainReplayCollection(fresh,current);
  for (const key of ['soundVolume', 'musicVolume', 'ambientVolume', 'effectsEnabled', 'pauseWhenHidden']) {
    if (current.settings[key] !== undefined) fresh.settings[key] = current.settings[key];
  }
  const payload = serializeGame(fresh);
  if (!parseSave(payload)) throw new Error('Invalid fresh game');
  const previous = storage.getItem(STORAGE_KEY);
  if (previous && !decodeRecord(previous)) storage.setItem(ARCHIVE_KEY, previous);
  storage.setItem(RESET_KEY, JSON.stringify({ storageVersion: 2, savedAt: now, payload: oldPayload }));
  storage.setItem(STORAGE_KEY, JSON.stringify({ storageVersion: 2, savedAt: now, payload }));
  return fresh;
}

// Storage format 2 wraps the game payload; raw version-one saves remain readable.
export function decodeRecord(raw) {
  if (typeof raw !== 'string' || raw.length > 110000) return null;
  try {
    const record = JSON.parse(raw);
    if (Object.hasOwn(record, 'storageVersion')) {
      if (record.storageVersion !== 2 || typeof record.payload !== 'string' || !Number.isFinite(record.savedAt)) return null;
      return parseSave(record.payload);
    }
    return parseSave(raw);
  } catch { return null; }
}
export function readBackups(storage) {
  try {
    const raw = storage.getItem(BACKUP_KEY);
    if (!raw || raw.length > 600000) return [];
    const entries = JSON.parse(raw);
    return Array.isArray(entries) ? entries.slice(0, 5).filter(entry => entry && Number.isFinite(entry.savedAt) && decodeRecord(entry.record)) : [];
  } catch { return []; }
}
export function loadStoredGame(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return { game: null, warning: '' };
  const game = decodeRecord(raw);
  if (game) return { game, warning: '' };
  const backup = readBackups(storage)[0];
  return { game: backup ? decodeRecord(backup.record) : null, ...(backup ? { backupAt: backup.savedAt } : {}), warning: backup ? '保存データを読み込めなかったため、バックアップを開きました。保存メニューで確認してください。' : '保存データを読み込めませんでした。元のデータは上書きせず、仮の周回を開きました。' };
}
// Backups are optional when the browser runs out of room: keep as many as fit.
function storeBackups(storage, entries, least) {
  for (let count = Math.min(5, entries.length); count >= least; count--) {
    try {
      if (count) storage.setItem(BACKUP_KEY, JSON.stringify(entries.slice(0, count)));
      else storage.removeItem(BACKUP_KEY);
      return count;
    } catch {}
  }
  return -1;
}
export function writeStoredGame(storage, game, { now = Date.now(), checkpoint = false, keepBackup = checkpoint, settingChange = false } = {}) {
  const payload = serializeGame(game);
  if (!parseSave(payload)) throw new Error('Invalid game');
  const previous = storage.getItem(STORAGE_KEY);
  const originalBackups = storage.getItem(BACKUP_KEY);
  const originalArchive = storage.getItem(ARCHIVE_KEY);
  let backups = readBackups(storage);
  // A clock that was set back must not hold up the next backup until it catches up.
  const age = backups.length ? now - backups[0].savedAt : Infinity;
  if (checkpoint || (previous && decodeRecord(previous) && (age >= 60000 || age < 0))) {
    const snapshot = checkpoint ? JSON.stringify({ storageVersion: 2, savedAt: now, payload }) : previous;
    // Setting changes within a minute share one backup, so they cannot push out older ones.
    // Automatic, import and rebirth backups have no changesSince and are never replaced.
    const since = settingChange && backups[0]?.changesSince, joins = Number.isFinite(since) && now >= since && now - since < 60000;
    const entry = { savedAt: now, ...(settingChange ? { changesSince: joins ? since : now } : {}), record: snapshot };
    const entries = [entry, ...(joins ? backups.slice(1) : backups)].slice(0, 5);
    const kept = storeBackups(storage, entries, 1);
    // An explicit replacement needs its checkpoint; automatic saving does not.
    if (kept > 0) backups = entries.slice(0, kept);
    else if (checkpoint) throw new Error('Backup storage is full');
  }
  const record = JSON.stringify({ storageVersion: 2, savedAt: now, payload });
  const save = () => {
    // Explicit replacement preserves an unreadable original separately.
    if (previous && !decodeRecord(previous)) storage.setItem(ARCHIVE_KEY, previous);
    storage.setItem(STORAGE_KEY, record);
  };
  try { save(); return; }
  catch (error) {
    // The current progress matters more than older copies of it.
    for (let count = backups.length - 1; count >= (keepBackup ? 1 : 0); count--) {
      if (storeBackups(storage, backups.slice(0, count), count) !== count) continue;
      try { save(); return; } catch {}
    }
    try { if (originalArchive === null) storage.removeItem(ARCHIVE_KEY); else storage.setItem(ARCHIVE_KEY, originalArchive); } catch {}
    if (originalBackups !== null) try { storage.setItem(BACKUP_KEY, originalBackups); } catch {}
    throw error;
  }
}
export function storedGameReadable(storage) { try { return !!decodeRecord(storage.getItem(STORAGE_KEY)); } catch { return false; } }
export function unreadableRecord(storage) { try { return storage.getItem(ARCHIVE_KEY); } catch { return null; } }

// Validate both records before writing, and keep the live game unchanged until
// its checkpoint and the replacement have both reached storage.
export function replaceStoredGame(storage, current, replacement, { now = Date.now() } = {}) {
  const next = parseSave(serializeGame(replacement));
  if(next)synchronizeFreeFeatures(next);
  if(next)retainReplayCollection(next,current);
  if (!next || !parseSave(serializeGame(current))) throw new Error('Invalid game');
  next.settings.paused = true;
  writeStoredGame(storage, current, { now, checkpoint: true });
  writeStoredGame(storage, next, { now, keepBackup: true });
  return next;
}

// ownBackup: starting a life or a raid is not a setting change; its backup stays separate.
// Preferences and template edits preserve live work/acceleration. Save parsing
// is used for validation, rather than applying import-time pause/migration rules.
export function commitStoredGameEdit(storage, current, replacement, { now = Date.now(), ownBackup = false } = {}) {
  const next = structuredClone(replacement);
  synchronizeFreeFeatures(next);
  if (!parseSave(serializeGame(next)) || !parseSave(serializeGame(current))) throw new Error('Invalid game');
  writeStoredGame(storage, current, { now, checkpoint: true, settingChange: !ownBackup });
  writeStoredGame(storage, next, { now, keepBackup: true });
  return next;
}
