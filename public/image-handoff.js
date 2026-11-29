function openHandoff() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('anything2png-image-handoff', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pending');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withPending(action) {
  const database = await openHandoff();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('pending', 'readwrite');
      let output;
      transaction.oncomplete = () => resolve(output);
      transaction.onabort = () => reject(transaction.error);
      action(transaction.objectStore('pending'), value => { output = value; });
    });
  } finally {
    database.close();
  }
}

export async function sendToImageEditor(file) {
  const id = crypto.randomUUID();
  await withPending(store => store.put({ id, file }, 'image'));
  const url = new URL('../', import.meta.url);
  url.searchParams.set('edit', id);
  return url;
}

export function receiveEditorImage(id) {
  return withPending((store, done) => {
    const request = store.get('image');
    request.onsuccess = () => {
      if (request.result?.id !== id) return;
      done(request.result.file);
      store.delete('image');
    };
  });
}
