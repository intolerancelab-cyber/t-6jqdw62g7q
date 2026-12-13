(function () {
  'use strict';
  // PRETEND speech-to-text for the demo page only. It makes up words on a timer so every state of the
  // Talk button can be looked at in a real browser without a microphone. Never loaded by a real page.
  var SENTENCES = [
    'I was a rigger on the Seven Borealis for two years.',
    'Before that I did, no sorry, I mean after that I did six months on a cable ship.',
    'My last trip finished in March.'
  ];

  function install(win, kind) {
    var said = 0; // sentences already delivered on this page
    function Fake() {
      this.onstart = this.onresult = this.onerror = this.onend = null;
      this._timers = [];
      this._on = false;
      this._heard = '';
      this._full = '';
    }
    Fake.prototype._later = function (ms, fn) {
      var self = this;
      this._timers.push(win.setTimeout(function () { if (self._on) fn(); }, ms));
    };
    Fake.prototype._clear = function () { this._timers.forEach(function (t) { win.clearTimeout(t); }); this._timers = []; };
    Fake.prototype._result = function (text, final) {
      var r = [{ transcript: text, confidence: 0.9 }];
      r.isFinal = final;
      this._heard = text;
      if (this.onresult) this.onresult({ type: 'result', resultIndex: 0, results: [r] });
    };
    Fake.prototype._end = function () { this._clear(); this._on = false; if (this.onend) this.onend({ type: 'end' }); };
    Fake.prototype._error = function (code) { if (this.onerror) this.onerror({ type: 'error', error: code }); };
    Fake.prototype.start = function () {
      var self = this;
      if (this._on) { throw new Error('InvalidStateError'); }
      this._on = true;
      if (kind === 'stuck') return;
      if (kind === 'denied') { this._later(700, function () { self._error('not-allowed'); self._end(); }); return; }
      this._later(400, function () { if (self.onstart) self.onstart({ type: 'start' }); });
      if (kind === 'silence' || said >= SENTENCES.length) {
        this._later(3400, function () { self._error('no-speech'); self._end(); });
        return;
      }
      if (kind === 'network' && said >= 1) { this._later(1200, function () { self._error('network'); self._end(); }); return; }
      var words = SENTENCES[said].split(' ');
      this._full = words.join(' ');
      words.forEach(function (w, i) {
        self._later(800 + i * 300, function () { self._result(words.slice(0, i + 1).join(' ').replace(/\.$/, ''), false); });
      });
      var done = 800 + words.length * 300;
      this._later(done, function () { said += 1; self._full = ''; self._result(words.join(' '), true); });
      this._later(done + 500, function () { self._end(); });
    };
    Fake.prototype.stop = function () {
      var self = this;
      if (!this._on) return;
      this._clear();
      win.setTimeout(function () {
        if (!self._on) return;
        // Like a real phone: after Stop it still works out the rest of what it heard, a moment later.
        if (self._full) { said += 1; self._result(self._full, true); self._full = ''; }
        else if (self._heard) self._result(self._heard, true);
        self._end();
      }, 600);
    };
    Fake.prototype.abort = function () { if (!this._on) return; this._clear(); this._on = false; };

    var value = kind === 'none' ? undefined : Fake;
    ['SpeechRecognition', 'webkitSpeechRecognition'].forEach(function (name) {
      try { Object.defineProperty(win, name, { value: value, configurable: true, writable: true }); } catch (e) { win[name] = value; }
    });
  }

  window.DemoFakeSpeech = { install: install };
}());
