import qpdf from './qpdf.mjs';

self.onmessage = async ({ data: { id, input, password } }) => {
  try {
    const args = id === 'protect'
      ? ['--encrypt', password, password, '256', '--', '/input.pdf', '/output.pdf']
      : ['--password=' + password, '--decrypt', '/input.pdf', '/output.pdf'];
    let result;
    const instance = await qpdf({
      noInitialRun: true,
      locateFile: name => new URL(name, import.meta.url).href,
      print() {},
      printErr() {},
    });
    instance.FS.writeFile('/input.pdf', input);
    instance.callMain(args);
    result = instance.FS.readFile('/output.pdf');
    if (!result.length) throw new Error('Missing output');
    self.postMessage({ bytes: result }, [result.buffer]);
  } catch {
    self.postMessage({ error: id === 'unlock' ? 'Could not unlock this PDF. Check its password.' : 'Could not protect this PDF. Check that it is a readable, unlocked PDF.' });
  }
};
