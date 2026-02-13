/**
 * StorageQueue — Serialized storage operations to prevent race conditions.
 * All read-modify-write cycles are serialized through a promise chain
 * to guarantee no concurrent mutations on the same storage keys.
 */
const StorageQueue = (() => {
  let _chain = Promise.resolve();

  /**
   * Enqueue an async function to run after all pending operations complete.
   * @param {Function} asyncFn - async function to execute
   * @returns {Promise} resolves with asyncFn's return value
   */
  function enqueue(asyncFn) {
    const result = _chain.then(asyncFn).catch((err) => {
      console.error('[StorageQueue] Operation failed:', err);
      throw err;
    });
    // Continue the chain regardless of success/failure
    _chain = result.catch(() => {});
    return result;
  }

  /**
   * Atomic read-modify-write on chrome.storage.local.
   * @param {string|string[]} keys - storage keys to read
   * @param {Function} mutatorFn - receives data object, returns object to write (or null to skip write)
   * @returns {Promise} resolves with the written data
   */
  function readModifyWrite(keys, mutatorFn) {
    return enqueue(async () => {
      const keyArray = Array.isArray(keys) ? keys : [keys];
      const data = await chrome.storage.local.get(keyArray);
      const toWrite = mutatorFn(data);
      if (toWrite && typeof toWrite === 'object' && Object.keys(toWrite).length > 0) {
        try {
          await chrome.storage.local.set(toWrite);
        } catch (err) {
          console.error('[StorageQueue] Storage write failed:', err);
          throw err;
        }
      }
      return toWrite;
    });
  }

  return { enqueue, readModifyWrite };
})();
