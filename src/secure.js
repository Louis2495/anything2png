import { bytes, basename, output } from './common.js';

export async function securePdf(id, file, password) {
  if (!password) throw new Error('Enter a password.');
  if (password.includes('\0')) throw new Error('The password contains an invalid character.');
  const worker = new Worker(new URL('./qpdf-worker.js', import.meta.url), { type: 'module' });
  const input = await bytes(file);
  try {
    const result = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('PDF encryption timed out.')), 60_000);
      worker.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('The PDF security engine did not load.'));
      };
      worker.onmessage = ({ data }) => {
        clearTimeout(timeout);
        if (data.error) reject(new Error(data.error));
        else resolve(data.bytes);
      };
      worker.postMessage({ id, input, password }, [input.buffer]);
    });
    return output(result, basename(file.name) + (id === 'protect' ? '-protected.pdf' : '-unlocked.pdf'), 'application/pdf');
  } finally {
    worker.terminate();
  }
}
