// Hands the microphone's sound to the page in small pieces. Only the desktop app has this file.
registerProcessor("mic", class extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) this.port.postMessage(input[0].slice(0));
    return true;
  }
});
