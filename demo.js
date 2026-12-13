(function () {
  'use strict';
  // Demo wiring only. The real pages need just the attachTalk line.
  // The address must ASK for a voice. With no voice= in it (or one this page does not know) the page uses the safe
  // keyboard-only way: the real microphone is never the default. Capital letters in the address are accepted.
  var m = /[?&]voice=([A-Za-z]+)/.exec(window.location.search || '');
  var voice = m ? m[1].toLowerCase() : 'safe';
  var line = document.getElementById('voice-line');
  var mode = 'speech';
  var names = {
    real: 'Using this browser\'s own speech-to-text. Your phone\'s browser turns your voice into words; on some phones the sound goes to the company that makes your phone\'s browser to do that.',
    realNone: 'This browser has no speech-to-text, so Talk shows the keyboard hint. No sound is used.',
    speech: 'Pretend voice: made-up words arrive by themselves, with pauses. The microphone is not used.',
    denied: 'Pretend voice: the phone says no to the microphone.',
    silence: 'Pretend voice: nothing is heard.',
    network: 'Pretend voice: one sentence, then the signal is lost.',
    stuck: 'Pretend voice: the phone never answers (it gives up after 30 seconds).',
    none: 'Pretending this phone has no speech-to-text.',
    keyboard: 'Host switch set to keyboard microphone only.',
    safe: 'No voice was chosen in the address, so Talk shows the keyboard hint only. The microphone is not used. Pick a voice under Practice settings.',
    off: 'Host switch set to off: no Talk button is drawn.'
  };
  if (!names[voice] || voice === 'realnone') voice = 'safe';
  if (voice === 'safe') mode = 'keyboard';
  else if (voice === 'keyboard' || voice === 'off') mode = voice;
  else if (voice !== 'real') window.DemoFakeSpeech.install(window, voice);
  var hasSpeech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  line.textContent = names[voice === 'real' && !hasSpeech ? 'realNone' : voice];

  var handles = {};
  ['job', 'more', 'short', 'locked'].forEach(function (id) {
    handles[id] = window.OffshoreTalk.attachTalk(document.getElementById(id), { mode: mode });
  });

  // Practice: what a real page does when it draws a section again with NEW nodes (INTERFACES.md, "If your page redraws"):
  // read the waiting words, destroy the old control, build the new box, attach, hand the words back.
  // A practice control, not a product rule: the redraw button is switched off while a talk is running (the page's own
  // redraw rule is in INTERFACES.md). The page looks four times a second.
  var redraw = document.getElementById('redraw');
  function talkIsLive() { return handles.job.state() !== 'idle'; }
  window.setInterval(function () { redraw.disabled = talkIsLive(); }, 250);
  redraw.addEventListener('click', function () {
    if (talkIsLive()) return;
    var old = document.getElementById('job');
    var kept = handles.job.waiting();          // 1. read what is waiting
    var text = old.value;
    handles.job.destroy();                     // 2. the old control goes
    var box = document.createElement('textarea');
    box.id = 'job'; box.className = 'field-input'; box.rows = 5; box.value = text;
    old.parentNode.replaceChild(box, old);
    handles.job = window.OffshoreTalk.attachTalk(box, { mode: mode });
    var took = handles.job.restoreWaiting(kept); // 3. hand the words to the new control
    document.getElementById('redraw-line').textContent = 'This section was drawn again. Waiting phrases carried over: ' + took + '.';
  });

  document.getElementById('forget').addEventListener('click', function () {
    try { window.localStorage.removeItem('offshore-talk:intro-seen:v1'); } catch (e) { /* nothing */ }
    window.location.reload();
  });
}());
