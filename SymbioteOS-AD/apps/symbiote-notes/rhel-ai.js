// RHEL AI: Red Hat's goose command on this computer (sudo dnf install goose-redhat). No API key.
// It runs without its tools, and in approve mode it refuses any command nobody can approve, so it
// can only answer. The question goes through standard input, not the process list.
// The same file is in symbiote-notes/ and symbiote-code/; keep the two copies equal.
const RHEL_AI = (() => {
  const ARGS = ['GOOSE_MODE=approve', 'GOOSE_DISABLE_SESSION_NAMING=true', 'goose', 'run', '--no-session', '--quiet', '--no-profile', '--instructions', '-'];
  const MISSING = 'RHEL AI is not installed. In a terminal run: sudo dnf install goose-redhat, then open a new terminal once so it sets itself up.';
  const clean = s => s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r(?!\n)/g, '');
  const missing = e => /ENOENT|No such file/i.test(e);

  function status(dk) {
    return new Promise(res => {
      let out = '', err = '';
      const p = dk.childProcess.spawn('goose', ['--version'], { cwd: '/tmp' });
      p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
      p.on('error', e => res({ ok: false, error: missing(e.message) ? MISSING : e.message }));
      p.on('close', code => res(code === 0 ? { ok: true, version: out.trim().split('\n')[0] } : { ok: false, error: err.trim() || MISSING }));
    });
  }

  /** Ask one question. onText gets the answer so far. Resolves with the whole answer. */
  function ask(dk, prompt, { onText, signal } = {}) {
    return new Promise((res, rej) => {
      let out = '', err = '', over = false;
      const finish = (f, v) => { if (over) return; over = true; signal?.removeEventListener('abort', stop); f(v); };
      const p = dk.childProcess.spawn('env', ARGS, { cwd: '/tmp' });
      const stop = () => { p.kill()?.catch?.(() => { }); finish(rej, Object.assign(new Error('Stopped.'), { name: 'AbortError' })); };
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop);
      p.stdout.on('data', d => { if (out.length < 400000) out += d; if (!over) onText?.(clean(out).trimStart()); });
      p.stderr.on('data', d => { if (err.length < 20000) err += d; });
      p.on('error', e => finish(rej, new Error(e.message)));
      p.on('close', code => {
        const text = clean(out).trim();
        if (code === 127 || (code && missing(err))) return finish(rej, new Error(MISSING));
        if (code) return finish(rej, new Error((clean(err).trim() || text || `goose stopped with code ${code}`).slice(0, 600)));
        text ? finish(res, text) : finish(rej, new Error(clean(err).trim().slice(0, 600) || 'RHEL AI returned no text.'));
      });
      p.stdin.write(prompt.trim() + '\n').then(() => p.stdin.end()).catch(() => { });
    });
  }
  return { status, ask, ARGS, MISSING };
})();
