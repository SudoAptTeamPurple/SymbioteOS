// GitHub sync for the vault, with the git already on this computer. Nothing leaves without the
// person seeing the files and the address first.
const VAULT_SYNC = (() => {
  const git = (dk, cwd, args) => new Promise(res => {
    let out = '', err = '';
    const p = dk.childProcess.spawn('git', args, { cwd });
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('error', e => res({ code: -1, out: '', err: /ENOENT/.test(e.message) ? 'Git is not installed. In a terminal run: sudo dnf install git' : e.message }));
    p.on('close', code => res({ code, out, err: err.trim() }));
    p.stdin.end()?.catch?.(() => { });
  });
  // A web address without any name or token that was saved in it.
  const webUrl = u => { const m = /^(?:https?:\/\/(?:[^@/]*@)?|(?:ssh:\/\/)?git@)([\w.-]+)(?::\d+)?[/:]([^\s]+?)(?:\.git)?\/?$/.exec(u.trim()); return m ? `https://${m[1]}/${m[2]}` : ''; };
  const NAMES = { M: 'Changed', A: 'New', U: 'New', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Changed' };

  function parse(out) {
    const parts = out.split('\0').filter(Boolean), files = [];
    let head = '';
    for (let i = 0; i < parts.length; i++) {
      const l = parts[i];
      if (l.startsWith('## ')) { head = l.slice(3); continue; }
      const x = l[0], y = l[1], f = { path: l.slice(3), code: x === '?' ? 'U' : y !== ' ' ? y : x, conflict: x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D') };
      if (/[RC]/.test(x + y)) f.from = parts[++i]; // a rename is followed by its old name
      files.push(f);
    }
    const fresh = /^No commits yet on (.+)$/.exec(head);
    return { branch: fresh ? fresh[1].split('...')[0] : head.startsWith('HEAD (no branch)') ? '' : head.split('...')[0], upstream: head.includes('...'), ahead: +(/ahead (\d+)/.exec(head)?.[1] || 0), behind: +(/behind (\d+)/.exec(head)?.[1] || 0), files };
  }

  async function status(dk, vault) {
    const top = await git(dk, vault, ['rev-parse', '--show-toplevel']);
    if (top.code) return { repo: false, error: /not a git repository/i.test(top.err) ? '' : top.err };
    const st = await git(dk, vault, ['status', '--porcelain=v1', '-b', '-uall', '-z', '--', '.']);
    if (st.code) return { repo: false, error: st.err };
    const remote = await git(dk, vault, ['remote', 'get-url', 'origin']);
    return { repo: true, top: top.out.trim(), remote: remote.code ? '' : webUrl(remote.out) || 'another computer', ...parse(st.out) };
  }
  const explain = e => /could not read Username|terminal prompts disabled|Authentication failed|Permission denied \(publickey/i.test(e)
    ? 'GitHub did not accept a sign-in from this computer. In a terminal run: gh auth login, then gh auth setup-git. After that, try again.'
    : /\[rejected\]|fetch first|non-fast-forward/i.test(e) ? 'GitHub has newer changes. Press Get changes first, then send again.'
    : /Not possible to fast-forward|divergent/i.test(e) ? 'This computer and GitHub both have new commits. Open the folder in Symbiote Genome to merge them.'
    : /would be overwritten/i.test(e) ? 'GitHub has a newer version of a note you changed here. Commit your changes first, or open the folder in Symbiote Genome.'
    : /tell me who you are|empty ident/i.test(e) ? 'Git does not know your name yet. In a terminal run: git config --global user.name "Your name", then git config --global user.email "your address".'
    : e.split('\n').slice(-3).join(' ').slice(0, 400) || 'Git stopped without saying why.';
  const must = async p => { const r = await p; if (r.code) throw new Error(explain(r.err || r.out)); return r; };
  return {
    status, parse, webUrl, explain, NAMES,
    commit: async (dk, vault, top, files, message) => {
      const now = files.map(f => top + '/' + f.path);
      await must(git(dk, vault, ['add', '--', ...now]));
      await must(git(dk, vault, ['commit', '-m', message, '--', ...now, ...files.filter(f => f.from).map(f => top + '/' + f.from)]));
    },
    pull: (dk, vault) => must(git(dk, vault, ['pull', '--ff-only'])),
    push: (dk, vault, s) => must(git(dk, vault, s.upstream ? ['push'] : ['push', '-u', 'origin', s.branch])),
    fetch: (dk, vault) => git(dk, vault, ['fetch', '--quiet'])
  };
})();
