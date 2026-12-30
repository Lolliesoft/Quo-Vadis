// The web view has no network dependency. Only the native diary owns the database.
(() => {
  const callbacks = new Map();
  let serial = 0;
  globalThis.DiaryNative = {
    request(command) {
      return new Promise(resolve => {
        const id = ++serial;
        // A cold launch can wait indefinitely behind Android authentication.
        const timeout = command.op === "load" ? null : setTimeout(() => {
          callbacks.delete(id);
          resolve({ok: false, error: "No reply from storage. Reopen the diary to check your entries."});
        }, ["sync10", "calendar", "calendarExport", "cloudCopy", "backup", "restore", "print", "autoBackup", "photo", "journalAccess", "privacySettings", "setLock", "androidTool", "writing16", "weather16"].includes(command.op) ? 300000 : 45000);
        callbacks.set(id, result => {
          clearTimeout(timeout);
          resolve(result);
        });
        try {
          // Use MAUI's bundled adapter for both Android and iOS.
          window.HybridWebView.SendRawMessage(id + ":" + JSON.stringify(command));
        } catch {
          this.receive(id, {ok: false, error: "Could not connect to the diary. Reopen the app."});
        }
      });
    },
    receive(id, result) {
      callbacks.get(id)?.(result);
      callbacks.delete(id);
    }
  };
})();
