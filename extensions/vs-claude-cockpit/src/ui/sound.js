'use strict';
// Soft WebAudio clicks for task ticks (no audio files). renderShell puts SOUND_JS into every cockpit page: window.VSC_SOUND.
//   VSC_SOUND.enabled   boolean; pages set it from model.sounds (the setting vsClaude.sounds, default on)
//   VSC_SOUND.tick()    a short, soft rising two-note "tick" (a task was ticked)
//   VSC_SOUND.untick()  the same, falling and quieter (a tick was taken back)
// The audio context is only made on the first call, which always comes from a click, so no autoplay rule is hit.
// Quiet on purpose: peak gain 0.05, 70 ms per note, sine waves.

const SOUND_JS = `
(function () {
  var ctx = null;
  function note(freq, at, len, gain) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + len + 0.02);
  }
  function play(a, b, gain) {
    if (!VSC_SOUND.enabled) { return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) { return; }
      ctx = ctx || new AC(); if (ctx.state === 'suspended') { ctx.resume(); }
      var t = ctx.currentTime; note(a, t, 0.07, gain); note(b, t + 0.06, 0.09, gain);
    } catch (e) { /* no audio on this machine: stay silent */ }
  }
  var VSC_SOUND = window.VSC_SOUND = { enabled: true, tick: function () { play(880, 1318, 0.05); }, untick: function () { play(660, 494, 0.03); } };
})();
`;

module.exports = { SOUND_JS };
