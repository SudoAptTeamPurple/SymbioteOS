// Voices. Two engines, both on this computer:
//  - Piper: natural neural voices, run as one long-lived `piper` process from ~/.local/share/symbiote-reader
//    (fetched once, on request, from the Piper project's GitHub release and its voice library).
//  - System: the browser's speechSynthesis, local voices only (online "Google"/"Microsoft … Online" voices are hidden
//    because they send the text away).
const PIPER_REL = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_';
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const PIPER_VOICES = [
  { id: 'en_US-lessac-medium', label: 'Lessac', note: 'US English, clear and even', mb: 63 },
  { id: 'en_US-amy-medium', label: 'Amy', note: 'US English, warm', mb: 63 },
  { id: 'en_US-ryan-high', label: 'Ryan', note: 'US English, deep, best quality', mb: 116 },
  { id: 'en_US-hfc_female-medium', label: 'Hazel', note: 'US English, bright', mb: 63 },
  { id: 'en_US-hfc_male-medium', label: 'Hal', note: 'US English, relaxed', mb: 63 },
  { id: 'en_GB-alba-medium', label: 'Alba', note: 'Scottish English', mb: 63 },
  { id: 'en_GB-northern_english_male-medium', label: 'Northern', note: 'Northern English', mb: 63 },
];
const voiceUrl = id => { const [lang, name, q] = id.split('-'); return HF + lang.split('_')[0] + '/' + lang + '/' + name + '/' + q + '/' + id + '.onnx'; };

const Piper = {
  dk: null, dir: '', proc: null, model: '', buf: '', err: '', waiters: [], queue: Promise.resolve(),
  init(dk, home) { this.dk = dk; this.dir = home + '/.local/share/symbiote-reader'; },
  get bin() { return (conf.piperBin || this.dir + '/piper/piper'); },
  async installed() { return !!this.dk && this.dk.fs.exists(this.bin); },
  async voices() { // every downloaded voice, ours or one the person dropped in
    if (!this.dk) return [];
    const ents = await this.dk.fs.readdir(this.dir + '/voices').catch(() => []);
    const names = new Set(ents.map(e => e.name));
    return ents.filter(e => e.name.endsWith('.onnx') && names.has(e.name + '.json')).map(e => e.name.slice(0, -5));
  },
  spk: new Map(), // voice id -> { style name: speaker id } for voices with several speakers
  bad: new Map(), // voice id -> true when its config needs the newer Piper (multi-character phonemes, e.g. Cori)
  async compatible(id) {
    if (!this.bad.has(id)) {
      let ok = true;
      try { const c = JSON.parse(await this.dk.fs.readFile(this.dir + '/voices/' + id + '.onnx.json', 'utf8')); ok = !Object.keys(c.phoneme_id_map || {}).some(k => [...k].length !== 1); if ((c.num_speakers || 1) > 1) this.spk.set(id, c.speaker_id_map && Object.keys(c.speaker_id_map).length ? c.speaker_id_map : Object.fromEntries([...Array(c.num_speakers).keys()].map(i => ['Speaker ' + (i + 1), i]))); } catch { }
      this.bad.set(id, !ok);
    }
    return !this.bad.get(id);
  },
  run(script, args, onLine) { // fixed scripts only, values passed as positional arguments
    return new Promise((res, rej) => {
      let p; try { p = this.dk.childProcess.spawn('bash', ['-c', script, 'symbiote-reader', ...args]); } catch (e) { return rej(e); }
      let err = '';
      const feed = d => { err = (err + d).slice(-3000); const m = String(d).match(/(\d{1,3}(?:[.,]\d)?)\s*%/g); if (m && onLine) onLine(parseFloat(m[m.length - 1].replace(',', '.'))); };
      p.stdout.on('data', feed); p.stderr.on('data', feed);
      p.on('error', rej);
      p.on('exit', c => c === 0 ? res() : rej(new Error((err.split(/[\r\n]/).map(s => s.replace(/[#=O-]{3,}.*$/, '').trim()).filter(Boolean).pop() || 'stopped') + ' (code ' + c + ')')));
    });
  },
  GET: 'get(){ if command -v curl >/dev/null 2>&1; then curl -fL --retry 2 --progress-bar -o "$2" "$1"; elif command -v wget >/dev/null 2>&1; then wget -q --show-progress --progress=bar:force -O "$2" "$1"; else echo "Neither curl nor wget is installed. Install one: sudo apt install curl" >&2; exit 4; fi; }; ',
  installEngine(progress) {
    return this.run('set -e; ' + this.GET + 'D="$1"; mkdir -p "$D/voices" "$D/tmp"; cd "$D"; case "$(uname -m)" in x86_64|amd64) A=x86_64;; aarch64|arm64) A=aarch64;; armv7l) A=armv7l;; *) echo "Piper has no build for this CPU ($(uname -m))" >&2; exit 3;; esac; get "$2$A.tar.gz" piper.tgz.part; rm -rf piper; tar -xzf piper.tgz.part; rm -f piper.tgz.part; test -x piper/piper', [this.dir, PIPER_REL], progress);
  },
  installVoice(id, progress) {
    return this.run('set -e; ' + this.GET + 'D="$1"; mkdir -p "$D/voices"; cd "$D/voices"; get "$2.json" "$3.onnx.json.part"; get "$2" "$3.onnx.part"; mv "$3.onnx.json.part" "$3.onnx.json"; mv "$3.onnx.part" "$3.onnx"', [this.dir, voiceUrl(id), id], progress);
  },
  async found() { // voice models the person downloaded by hand into ~/Downloads
    const dl = this.dir.replace(/\/\.local\/share\/symbiote-reader$/, '') + '/Downloads';
    const ents = await this.dk.fs.readdir(dl).catch(() => []), names = new Set(ents.map(e => e.name)), have = await this.voices();
    return ents.filter(e => e.isFile && /\.onnx$/.test(e.name) && !have.includes(e.name.slice(0, -5))).map(e => ({ id: e.name.slice(0, -5), path: dl + '/' + e.name, json: names.has(e.name + '.json') }));
  },
  adoptVoice(f, progress) { // copy (never move) a downloaded model into our voices folder; fetch its small config if it isn't beside it
    return this.run('set -e; ' + this.GET + 'D="$1"; mkdir -p "$D/voices"; cd "$D/voices"; if [ -f "$2.json" ]; then cp "$2.json" "$3.onnx.json.part"; else get "$4" "$3.onnx.json.part"; fi; cp "$2" "$3.onnx.part"; mv "$3.onnx.json.part" "$3.onnx.json"; mv "$3.onnx.part" "$3.onnx"', [this.dir, f.path, f.id, voiceUrl(f.id) + '.json'], progress);
  },
  removeVoice(id) { return Promise.all([this.dk.shell.trashItem(this.dir + '/voices/' + id + '.onnx'), this.dk.shell.trashItem(this.dir + '/voices/' + id + '.onnx.json')]); },
  stop() {
    if (this.proc) { try { this.proc.kill(); } catch { } }
    this.proc = null; this.model = ''; this.buf = '';
    const w = this.waiters; this.waiters = []; w.forEach(x => x.rej(new Error('Voice stopped')));
  },
  start(id) {
    const sp = this.spk.has(id) ? String(conf.speakers?.[id] ?? Object.values(this.spk.get(id))[0]) : '';
    if (this.proc && this.model === id + '#' + sp) return;
    this.stop();
    const model = this.dir + '/voices/' + id + '.onnx';
    const p = this.dk.childProcess.spawn(this.bin, ['-m', model, '--output_dir', this.dir + '/tmp', '--sentence_silence', '0.1', ...(sp ? ['-s', sp] : [])], { cwd: this.bin.replace(/\/[^/]+$/, '') });
    this.proc = p; this.model = id + '#' + sp; this.err = '';
    p.stdout.on('data', d => {
      this.buf += d; let k;
      while ((k = this.buf.indexOf('\n')) >= 0) { const line = this.buf.slice(0, k).trim(); this.buf = this.buf.slice(k + 1); if (line.endsWith('.wav')) this.waiters.shift()?.res(line); }
    });
    p.stderr.on('data', d => { this.err = (this.err + d).slice(-2000); });
    const dead = msg => { if (this.proc !== p) return; this.proc = null; this.model = ''; const w = this.waiters; this.waiters = []; w.forEach(x => x.rej(new Error(msg))); };
    p.on('error', e => dead(/ENOENT/.test(e.message) ? 'Piper isn\'t installed yet.' : e.message));
    p.on('exit', c => dead('Piper stopped' + (c ? ' (code ' + c + ')' : '') + (this.err ? ': ' + this.err.trim().split('\n').pop().replace(/^\[[^\]]*\]\s*/g, '') : '')));
  },
  // one sentence -> a blob URL of its WAV; requests are serialized so stdout lines match in order
  synth(id, text) {
    const job = this.queue.then(async () => {
      this.start(id);
      const path = await new Promise((res, rej) => { this.waiters.push({ res, rej }); this.proc.stdin.write(text.replace(/[\r\n]+/g, ' ') + '\n').catch(rej); });
      const bytes = await this.dk.fs.readFile(path);
      this.dk.fs.rm(path).catch(() => { });
      return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    });
    this.queue = job.catch(() => { }); return job;
  },
  async cleanTmp() { // remove leftovers of an earlier run from our own temp folder
    const ents = await this.dk.fs.readdir(this.dir + '/tmp').catch(() => []);
    for (const e of ents) if (e.isFile && e.name.endsWith('.wav')) this.dk.fs.rm(this.dir + '/tmp/' + e.name).catch(() => { });
  },
};

const SysVoice = {
  ok: 'speechSynthesis' in window,
  list() {
    if (!this.ok) return [];
    return speechSynthesis.getVoices().filter(v => v.localService && !/online|natural|google/i.test(v.name)).sort((a, b) => (b.lang.startsWith('en') - a.lang.startsWith('en')) || a.name.localeCompare(b.name));
  },
  ready() { return new Promise(res => { if (!this.ok) return res([]); const l = this.list(); if (l.length) return res(l); let done = false; const f = () => { if (!done) { done = true; res(this.list()); } }; speechSynthesis.addEventListener('voiceschanged', f, { once: true }); setTimeout(f, 1500); }); },
};

// The player speaks one sentence at a time through whichever engine is chosen.
// speak() resolves when the sentence has been heard to the end, rejects 'cancelled' when stopped.
const Speaker = {
  audio: new Audio(), cache: new Map(), cur: null,
  engine() { return conf.engine === 'piper' && S.piperOk && conf.piperVoice ? 'piper' : 'system'; },
  key: (ch, i) => conf.piperVoice + '#' + (conf.speakers?.[conf.piperVoice] ?? '') + '|' + S.book?.id + '|' + ch + '|' + i,
  prefetch(ch, i) { // keep the next sentences synthesized ahead of time
    if (this.engine() !== 'piper') return;
    for (const [c, j] of nextSentences(ch, i, 3)) {
      const k = this.key(c, j); if (this.cache.has(k)) continue;
      const t = sentenceText(c, j); if (!t) continue;
      const p = Piper.synth(conf.piperVoice, t); p.catch(() => this.cache.delete(k)); this.cache.set(k, p);
    }
    if (this.cache.size > 12) for (const [k, p] of [...this.cache].slice(0, this.cache.size - 12)) { this.cache.delete(k); p.then(u => URL.revokeObjectURL(u), () => { }); }
  },
  flush() { for (const p of this.cache.values()) p.then(u => URL.revokeObjectURL(u), () => { }); this.cache.clear(); },
  speak(ch, i, text, onWord) {
    this.cancel();
    const me = this.cur = {};
    if (this.engine() === 'piper') {
      const k = this.key(ch, i);
      let p = this.cache.get(k); if (!p) { p = Piper.synth(conf.piperVoice, text); this.cache.set(k, p); }
      this.prefetch(ch, i);
      return p.then(url => new Promise((res, rej) => {
        if (this.cur !== me) return rej(new Error('cancelled'));
        const a = this.audio; a.src = url; a.playbackRate = conf.rate; a.preservesPitch = true;
        const words = wordStarts(text); let raf = 0;
        const tick = () => { if (this.cur !== me) return; if (a.duration) onWord(words.at(Math.min(words.length - 1, words.findLastIndex(w => w.f <= a.currentTime / a.duration)))); raf = requestAnimationFrame(tick); };
        me.stop = () => { cancelAnimationFrame(raf); a.pause(); rej(new Error('cancelled')); };
        a.onended = () => { cancelAnimationFrame(raf); this.cache.delete(k); URL.revokeObjectURL(url); if (this.cur === me) res(); };
        a.onerror = () => { cancelAnimationFrame(raf); rej(new Error('The voice audio could not be played.')); };
        a.play().then(() => { raf = requestAnimationFrame(tick); }, e => rej(e));
      }));
    }
    return new Promise((res, rej) => {
      if (!SysVoice.ok) return rej(new Error('No voice is available here. Open Voice settings to install a natural voice.'));
      const u = new SpeechSynthesisUtterance(text);
      const v = SysVoice.list().find(x => x.voiceURI === conf.sysVoice) || SysVoice.list()[0];
      if (!v) return rej(new Error('No local system voice was found. Open Voice settings to install a natural voice.'));
      u.voice = v; u.lang = v.lang; u.rate = conf.rate;
      const words = wordStarts(text);
      u.onboundary = e => { if (e.name === 'word' || e.name === undefined) onWord(words.findLast(w => w.c <= e.charIndex) || words[0]); };
      u.onend = () => { if (this.cur === me) res(); };
      u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') rej(new Error('cancelled')); else rej(new Error('The system voice failed (' + e.error + ').')); };
      me.stop = () => { speechSynthesis.cancel(); rej(new Error('cancelled')); };
      speechSynthesis.speak(u);
    });
  },
  cancel() { const c = this.cur; this.cur = null; c?.stop?.(); if (SysVoice.ok && speechSynthesis.speaking) speechSynthesis.cancel(); },
  setRate(r) { this.audio.playbackRate = r; },
};
// word i starts at char c and (by length) at fraction f of the sentence: good enough to follow Piper's audio
function wordStarts(text) {
  const out = [], re = /\S+/g; let m; while ((m = re.exec(text))) out.push({ i: out.length, c: m.index });
  const L = text.length || 1; out.forEach(w => w.f = w.c / L * .97);
  return out.length ? out : [{ i: 0, c: 0, f: 0 }];
}
