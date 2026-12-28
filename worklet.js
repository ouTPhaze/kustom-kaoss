// Runs the sound engine (web/engine, compiled to engine.wasm) on the browser's audio thread.
// It only carries bytes: there is no text decoder in here.
class Kaoss extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { wasm, pick } = options.processorOptions;
    this.pick = pick;
    this.x = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports;
    this.at = this.x.audio();
    this.port.onmessage = (e) => this.answer(e.data);
  }

  answer({ id, text, sound, pick }) {
    if (pick) { this.pick = pick; return; }
    if (this.dead) return;
    const { x } = this;
    try {
      if (sound) {
        const to = x.sound_in(sound.length);
        new Int16Array(x.memory.buffer, to, sound.length).set(sound);
      }
      const to = x.text_in(text.length);
      new Uint8Array(x.memory.buffer, to, text.length).set(text);
      const reply = this.text(x.call());
      const n = x.sound_len(), out = n ? new Int16Array(x.memory.buffer, x.sound_out(), n).slice() : undefined;
      this.port.postMessage({ id, text: reply, sound: out }, out ? [out.buffer] : []);
    } catch (e) {
      this.fail(e);
    }
  }
  text(len) {
    return new Uint8Array(this.x.memory.buffer, this.x.text_out(), len).slice();
  }
  fail(e) {
    this.dead = true;
    this.port.postMessage({ crash: String(e) });
  }

  process([input], [output]) {
    if (this.dead) return true;
    const n = output[0].length, { x } = this;
    try {
      let mem = new Float32Array(x.memory.buffer, this.at, n * 2);
      const l = input[Math.min(this.pick[0], input.length - 1)], r = input[Math.min(this.pick[1], input.length - 1)];
      if (l) for (let i = 0; i < n; i++) { mem[2 * i] = l[i]; mem[2 * i + 1] = r[i]; }
      else mem.fill(0);
      x.process(n);
      // Memory that grew has moved.
      if (!mem.length) mem = new Float32Array(x.memory.buffer, this.at, n * 2);
      const a = output[0], b = output[1] ?? output[0];
      for (let i = 0; i < n; i++) { a[i] = mem[2 * i]; b[i] = mem[2 * i + 1]; }
      const news = x.news();
      if (news) this.port.postMessage({ news: this.text(news) });
    } catch (e) {
      this.fail(e);
    }
    return true;
  }
}
registerProcessor('kaoss', Kaoss);
