window.CampAudio = (function () {
  var ctx = null;
  var muted = localStorage.getItem("ccg-mute") === "1";

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, dur, delay, type, gain) {
    if (muted) return;
    var ac = ensure();
    if (!ac) return;
    var t0 = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, freq, gain) {
    if (muted) return;
    var ac = ensure();
    if (!ac) return;
    var n = Math.floor(ac.sampleRate * dur);
    var buf = ac.createBuffer(1, n, ac.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ac.createBufferSource();
    src.buffer = buf;
    var filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq || 800;
    var g = ac.createGain();
    g.gain.value = gain || 0.08;
    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start();
  }

  return {
    unlock: ensure,
    isMuted: function () { return muted; },
    setMuted: function (v) {
      muted = !!v;
      localStorage.setItem("ccg-mute", muted ? "1" : "0");
    },
    toggle: function () {
      this.setMuted(!muted);
      return muted;
    },
    click: function () { tone(620, 0.08, 0, "square", 0.04); },
    putt: function () { noise(0.08, 420, 0.12); tone(180, 0.08, 0, "sine", 0.05); },
    bounce: function () { tone(240, 0.07, 0, "square", 0.04); },
    hole: function () {
      tone(523, 0.16, 0, "triangle", 0.08);
      tone(659, 0.16, 0.1, "triangle", 0.08);
      tone(784, 0.22, 0.2, "triangle", 0.09);
    },
    ace: function () {
      [523, 659, 784, 1046, 1318].forEach(function (f, i) {
        tone(f, 0.2, i * 0.09, "triangle", 0.09);
      });
    },
    swing: function () { noise(0.16, 1400, 0.1); },
    land: function () { noise(0.12, 280, 0.14); },
    cheer: function () {
      tone(660, 0.12, 0, "triangle", 0.07);
      tone(880, 0.16, 0.08, "triangle", 0.07);
    }
  };
})();
