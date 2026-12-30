/**
 * Reading a JSON store out of localStorage without destroying it.
 *
 * The library stores used to load with a bare try and catch: a
 * value that no longer parsed, or parsed into the wrong shape,
 * read as an empty store, and the persistence effect that runs
 * on mount then removed the key or wrote the empty value back.
 * Whatever was in there, recoverable or not, was gone in the
 * same visit that first failed to read it, with no word said.
 *
 * This reader quarantines the unreadable raw value under a
 * backup key beside the store before returning the fallback.
 * The backup is written once: the earliest unreadable value is
 * the one closest to the real record, so a later visit never
 * replaces it. Clear everything, sign out, and account deletion
 * remove the backups with the stores they belong to, because
 * unreadable is still the reader writing.
 */

export function corruptBackupKey(key) {
  return String(key) + ".corrupt";
}

export function readLocalJsonStore(storage, key, fallback, shapeOk) {
  let raw = null;
  try {
    raw = storage && typeof storage.getItem === "function" ? storage.getItem(key) : null;
  } catch {
    return fallback;
  }
  if (raw == null || raw === "") return fallback;
  try {
    const value = JSON.parse(raw);
    if (typeof shapeOk === "function" && !shapeOk(value)) throw new Error("wrong shape");
    return value;
  } catch {
    try {
      const backupKey = corruptBackupKey(key);
      if (storage.getItem(backupKey) == null) storage.setItem(backupKey, raw);
    } catch { /* quarantine is best effort; the fallback still loads */ }
    return fallback;
  }
}
