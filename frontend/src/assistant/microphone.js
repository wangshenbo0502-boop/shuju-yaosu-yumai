// Main thread receives 64 ms chunks. No microphone monitoring loopback.
class MonoPCM extends AudioWorkletProcessor {
  buffer = new Int16Array(1024);
  count = 0;
  process(inputs) {
    const data=inputs[0]?.[0];
    if (data) for (const sample of data) {
      this.buffer[this.count++]=Math.round(32767*Math.max(-1,Math.min(1,sample)));
      if (this.count===this.buffer.length) {
        this.port.postMessage(this.buffer,[this.buffer.buffer]);
        this.buffer = new Int16Array(1024);
        this.count = 0;
      }
    }
    return true;
  }
}
registerProcessor('yumai-mono-pcm',MonoPCM);
