/*
 * Offshore Office - the Talk button (practice build, 2026-12-13, round 7).
 *
 * One call:  OffshoreTalk.attachTalk(textBox, { mode: 'speech' })
 *
 * What it is: a big labelled button that fronts the phone's OWN talk-to-type. It starts the
 * browser's built-in speech-to-text. While the person talks, the words so far are shown in a line
 * under the box ("We can hear: ..."). ONLY finished phrases are written into the box, each exactly once,
 * and never cut: a phrase that does not fit under the box's length limit is offered whole instead.
 * Where speech-to-text is missing, refused or broken, the button shows the keyboard hint.
 *
 * What it never does: it never records, keeps or sends sound; it makes no call to any server;
 * it never sends, saves or submits the box; it never removes or replaces text in the box;
 * it never puts unfinished words into the box unless the person taps "Add it"; it never writes into a
 * box that is gone, hidden, locked, or changed by the person since the talk began - those words are
 * offered instead. The only thing it stores is one flag saying the "How to talk" message has been seen.
 *
 * Listening without a Stop button to see. It stops when it can tell its own control is not shown:
 *   DETECTED      taken off the page; not drawn (display none, on it or on anything around it); made invisible
 *                 with visibility or with opacity 0 (on it or on anything around it); the page hidden or left;
 *                 the page-wide switch off.
 *   NOT DETECTED  scrolled off the screen; moved off the screen; covered by another element.
 * So a host that hides or covers a Talk control calls its stop() first (INTERFACES.md).
 * (The browser's own "is it shown?" is used only as a "no": a "yes" is checked again against the styles.)
 * Never twice: a phrase that waits on the card is dropped, with nothing shown, when its words are already the END
 * of the box's text, or already inside text the keyboard put into the box during that talk (capitals and
 * punctuation ignored). Its price: to have the same words twice, the person says them again.
 * The cursor: tapping Talk while another field has the cursor brings the cursor into this box (Talk is the
 * person's choice of where to talk). At no other time does it take the cursor out of another field.
 *
 * Host switch (mode):  'off'      nothing is drawn
 *                      'keyboard' the button only points at the keyboard microphone (DEFAULT)
 *                      'speech'   the button uses built-in speech-to-text, keyboard as the way on
 * Anything else is treated as 'keyboard': the microphone opens only when the host says exactly 'speech'.
 *
 * Other host options: lang, mount, continuous (false = one phrase per go), picksOutDetails (true adds
 * the "we will pick out the details" promise to the message), introText (the host's own message).
 *
 * No dependencies. Needs talk.css beside it (pages here forbid styles written by scripts).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) { module.exports = api; }
  if (root && root.document) { root.OffshoreTalk = api.create(root); }
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var INTRO_KEY = 'offshore-talk:intro-seen:v1';
  // The founder's exact text (decision T5, 2026-12-12). Plain universal English: no slang, no idiom.
  var INTRO = 'Just talk to us, in your own words. The more you tell us, the better. If you say something wrong, '
    + 'do not start again. Just correct yourself and keep going. You can fix the words afterwards.';
  var INTRO_DETAILS = 'We will pick out the details we need.'; // only when the host says this is true on its page
  // True on every phone: it does not claim the keyboard has a microphone.
  var HINT = 'Tap the box. If your keyboard has a microphone, tap it and talk. If not, type your words.';
  var MESSAGES = {
    starting: 'Getting ready... if your phone asks, tap Allow.',
    listening: 'Listening... tap Stop when you finish.',
    finishing: 'Stopped. Getting the rest of your words...',
    stopped: 'Stopped. Read your words in the box and fix anything that is wrong.',
    added: 'Added. Read your words in the box and fix anything that is wrong.',
    choose: 'We stopped listening. Do you want these words too?',
    left: 'Not added. Tap Talk to say more.',
    // "did not get": true whether the person was silent or was speaking and no words came back.
    quiet: 'We did not get any more words, so we stopped listening. Tap Talk to say more.',
    hidden: 'We stopped listening when you left this page. Tap Talk to say more.',
    changedText: 'You changed the text, so we stopped adding words. Tap Talk to say more.',
    tapped: 'You tapped the box, so we stopped listening. Tap Talk to say more.', // only ever after a real tap on the box
    away: 'You moved to another box, so we stopped listening. Tap Talk to say more.',
    full: 'There is not enough room in the box, so we stopped listening.',
    locked: 'You cannot add words to this box now.',
    gone: 'This box is no longer on the page, so these words were not added.',
    fallback: HINT,
    nothing: 'We did not get any words. ' + HINT,
    failedWithWords: 'We stopped listening. Your words are in the box. ' + HINT,
    // The person said no when the phone asked (order E4: no settings paths; true on both kinds of phone).
    denied: 'The microphone is turned off for this page. You can still tap the box, then tap the microphone on your keyboard and talk.',
    // The one line for an end that has nothing else to say (so no end leaves the line blank).
    ended: 'We stopped listening. Tap Talk to say more.'
  };
  var LABEL = { talk: 'Talk', stop: 'Stop', wait: 'Please wait', add: 'Add it', noAdd: 'Do not add it', putBack: 'Put it back', close: 'Close' };
  // Every other piece of text a person can be shown. (INTERFACES.md holds a table made from these four lists.)
  var TEXT = {
    hear: 'We can hear: ',           // in front of the words so far, while it listens
    also: 'We also heard: ',         // in front of the words that wait for "Add it" or "Do not add it"
    noRoom: 'There is not enough room in the box. ', // in front of that, when the words do not fit under the box's limit
    noRoomNote: 'Delete some text in the box. Then you can add these words.',
    tooLongNote: 'These words are too long for this box. You can type a shorter version in the box.', // they would not fit an empty box
    notAdded: 'Not added: ',         // in front of the words of a row the person turned down, for a short time, with "Put it back"
    how: 'How to talk',
    introOk: 'OK, start talking',
    introClose: 'Close',
    notNow: 'Not now',
    alsoLabel: 'Words we also heard'
  };

  var TAP_GAP_MS = 500;      // a second tap sooner than this is a double tap and is ignored
  var FINISH_MS = 10000;     // after Stop, how long the rest of the words may still arrive (a generous, unmeasured choice)
  var WAIT_MS = 30000;       // "Getting ready" or "Listening" with no sign of life for this long gives up (unmeasured choice)
  var UNDO_MS = 10000;       // how long "Put it back" stays after "Do not add it"
  var SETTLE_MS = 100;       // after OUR write: a change to the box within this time, with no key, paste or pointer from the person, is the page's own
  var TICK_MS = 500;         // while a talk is live: how often we look that the box is still there, open, and still the field in use
  var MAX_EMPTY = 3;         // goes in a row with no words before we stop listening
  var MAX_START_FAILS = 3;   // refused restarts in a row before we stop trying
  var RETRY_MS = 300;        // wait before trying a refused restart again
  var LOOP_WINDOW_MS = 3000; // restart-loop guard: more than LOOP_MAX restarts inside this many milliseconds stops it
  var LOOP_MAX = 6;
  var ERROR_END_MS = 1000;   // if the platform reports quiet/cancel but never says "ended", move on after this
  var RANK = { off: 0, keyboard: 1, speech: 2 };

  function normMode(m) { return m === 'off' ? 'off' : (m === 'speech' ? 'speech' : 'keyboard'); }
  function tidy(t) { return String(t).replace(/\s+/g, ' ').replace(/^ | $/g, ''); }
  function join(a, b) { return a && b ? a + ' ' + b : (a || b || ''); }
  function inert() {
    return { element: null, stop: function () {}, destroy: function () {}, state: function () { return 'off'; },
      waiting: function () { return []; }, restoreWaiting: function () { return 0; } };
  }
  function fold(t) { return tidy(t).toLowerCase(); }
  // For comparing words only: small letters, no punctuation, single spaces, a space at each end (so only whole words match).
  function plain(t) { return ' ' + tidy(String(t).toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ')) + ' '; }
  function hasWords(hay, words) { var w = plain(words); return w.length > 2 && plain(hay).indexOf(w) !== -1; }
  function endsWithWords(hay, words) { var h = plain(hay), w = plain(words); return w.length > 2 && h.length >= w.length && h.slice(h.length - w.length) === w; }
  // What "now" holds that "base" did not: the middle that is left when the same start and the same end are taken away.
  function gained(base, nowText) {
    var a = 0, b = 0, max = Math.min(base.length, nowText.length);
    while (a < max && base.charAt(a) === nowText.charAt(a)) a += 1;
    while (b < max - a && base.charAt(base.length - 1 - b) === nowText.charAt(nowText.length - 1 - b)) b += 1;
    return nowText.slice(a, nowText.length - b);
  }
  // left + new words + right, with a space where one is needed. It never cuts: a phrase goes in whole or not at all.
  // "at" is where the new words start in the result.
  function compose(left, mid, right) {
    var l = left, x = mid;
    if (l && x && !/\s$/.test(l)) l += ' ';
    if (x && right && !/^[\s.,;:!?)]/.test(right)) x += ' ';
    return { value: l + x + right, at: l.length };
  }

  function create(win) {
    var doc = win.document;
    var active = null;       // the one control whose phone-listening is running, page-wide
    var queued = null;       // a control waiting for that one to finish before it starts
    var cap = 'speech';      // page-wide ceiling set by configure()
    var seenMemory = false;  // "message seen" when the phone will not let us store it
    var all = [];

    function now() { return win.Date.now(); }
    function findCtor() {
      try { return win.SpeechRecognition || win.webkitSpeechRecognition || null; } catch (e) { return null; }
    }
    function introSeen() {
      if (seenMemory) return true;
      try { return win.localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { return false; }
    }
    function markIntroSeen() {
      seenMemory = true;
      try { win.localStorage.setItem(INTRO_KEY, '1'); } catch (e) { /* kept in memory for this page */ }
    }
    function make(tag, cls, text) {
      var e = doc.createElement(tag);
      e.className = cls;
      if (tag === 'button') e.setAttribute('type', 'button');
      if (text) e.textContent = text;
      return e;
    }

    function stopAll(why) { var q = queued, a = active; if (q) q.end(why); if (a) a.end(why); }
    doc.addEventListener('visibilitychange', function () { if (doc.hidden) stopAll('hidden'); });
    win.addEventListener('pagehide', function () { stopAll('left'); });
    doc.addEventListener('focusin', function (ev) {
      var a = active, q = queued, t = ev && ev.target;
      if (a) a.focusWent(t);
      if (q) q.focusWent(t);
    });

    function attachTalk(box, options) {
      options = options || {};
      if (!box || typeof box.value !== 'string' || typeof box.addEventListener !== 'function') return inert();
      if (box.__offshoreTalk) { box.__offshoreTalk.comeBack(options); return box.__offshoreTalk; }
      var mode = normMode(options.mode);
      if (mode === 'off') return inert();

      var lang = options.lang || (doc.documentElement && doc.documentElement.getAttribute('lang')) || 'en-GB';
      var dictation = options.continuous !== false; // one long go ("as in dictation"); restart-on-end stays as the net
      var ownIntro = typeof options.introText === 'string' ? tidy(options.introText) : '';
      var introWords = ownIntro || (options.picksOutDetails === true ? INTRO + ' ' + INTRO_DETAILS : INTRO);
      var state = 'idle';        // idle | starting | listening | finishing
      var rec = null;            // the recogniser of the current go
      var session = null;        // everything about the current talk
      var timers = {};
      var lastTapAt = -TAP_GAP_MS;
      var caretKnown = doc.activeElement === box; // has the person put the cursor in the box?
      var writing = false;       // true only while WE change the box
      var introFirst = false;    // the first-use message is up (it has the main button)
      var message = '';
      var pending = [];          // one item for each phrase that was heard but NOT written: a row on screen, waiting for the person's answer
      var announced = 0;         // how many rows the page was last told are waiting
      var cardNew = false;       // the card appeared and the talk that made it has not ended yet
      var boxless = false;       // the box has gone but words that were heard are still shown here
      var onDone = null;         // another control is waiting for this talk to finish
      var dead = false;

      var rootEl = make('div', 'oo-talk');
      var btn = make('button', 'oo-talk-btn', LABEL.talk);
      var hearing = make('p', 'oo-talk-hearing'); // the words so far: shown here, never in the box
      var hearingLabel = make('span', 'oo-talk-hearing-label'); // "We can hear:" stays in view
      var hearingClip = make('span', 'oo-talk-hearing-clip');   // a frame of fixed height that shows the END of the words
      var hearingText = make('span', 'oo-talk-hearing-text');
      var status = make('p', 'oo-talk-status');
      var also = make('div', 'oo-talk-also');
      var rows = make('div', 'oo-talk-rows');
      var closeBtn = make('button', 'oo-talk-close', LABEL.close); // only when the box has left the page
      var how = make('button', 'oo-talk-how', TEXT.how);
      var intro = make('div', 'oo-talk-intro');
      var introTitle = make('p', 'oo-talk-intro-title', TEXT.how);
      var introText = make('p', 'oo-talk-intro-text', introWords);
      var ok = make('button', 'oo-talk-intro-ok', TEXT.introClose);
      var notNow = make('button', 'oo-talk-intro-no', TEXT.notNow);
      // The line that is read out is in the page, unhidden and empty, before any words go into it.
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      intro.setAttribute('role', 'group');
      intro.setAttribute('aria-label', TEXT.how);
      also.setAttribute('role', 'group');
      also.setAttribute('aria-label', TEXT.alsoLabel);
      intro.hidden = true;
      also.hidden = true;
      hearing.hidden = true;
      hearing.appendChild(hearingLabel); hearing.appendChild(hearingClip); hearingClip.appendChild(hearingText);
      intro.appendChild(introTitle); intro.appendChild(introText); intro.appendChild(ok); intro.appendChild(notNow);
      also.appendChild(rows); also.appendChild(closeBtn);
      rootEl.appendChild(intro); rootEl.appendChild(hearing); rootEl.appendChild(btn); rootEl.appendChild(status); rootEl.appendChild(also);
      rootEl.appendChild(how);
      if (cap === 'off') rootEl.hidden = true; // made while the page-wide switch is off: it appears when switched on

      function previewText(s) {
        var t = '', i;
        for (i = 0; i < s.runs.length; i += 1) t = join(t, s.runs[i].interim);
        return t;
      }
      function render() {
        var on = state === 'starting' || state === 'listening';
        var busy = state === 'finishing'; // the rest of the words are on their way: a tap now would throw them away, so it waits
        rootEl.setAttribute('data-state', on ? state : (busy ? 'finishing' : 'idle'));
        btn.textContent = on ? LABEL.stop : (busy ? LABEL.wait : LABEL.talk);
        if (busy) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
        btn.hidden = introFirst || boxless; // words waiting under the line never hide or lock Talk
        how.hidden = introFirst || boxless;
        // The words so far. They are shown in this line and nowhere else until the phone has finished them.
        // The line is there for the whole talk (so the Stop button does not jump when words arrive).
        var label = session ? TEXT.hear : '';
        var soFar = session ? previewText(session) + '...' : '';
        if (label !== hearingLabel.textContent) hearingLabel.textContent = label;
        if (soFar !== hearingText.textContent) hearingText.textContent = soFar;
        hearing.hidden = !label;
        hearing.setAttribute('data-kind', 'live');
        // The words that wait for the person's answer: one row for each phrase, in the order said, on screen from the
        // moment it is held. A row that does not fit under the box's length limit says so: "Add it" gives way to a
        // note until there is room, or - when the words are longer than the limit by themselves - to one "Close" button.
        // A row the person turned down shows Not added: "its words" and "Put it back" for a short time, then goes.
        var live = 0, i, it, room, tooLong, wantCue = false, moved = false;
        for (i = 0; i < pending.length; i += 1) {
          it = pending[i];
          if (!it.gone) live += 1;
          room = boxless || fits(it.words);
          tooLong = !room && it.words.length > boxMax();
          put(it.text, (it.gone ? TEXT.notAdded : (room ? '' : TEXT.noRoom) + TEXT.also) + '"' + it.words + '"');
          put(it.note, tooLong ? TEXT.tooLongNote : TEXT.noRoomNote);
          put(it.leave, tooLong ? LABEL.close : LABEL.noAdd);
          it.note.hidden = it.gone || boxless || room;
          it.add.hidden = it.gone || boxless || !room;
          it.leave.hidden = it.gone || boxless;
          it.back.hidden = !it.gone;
        }
        closeBtn.hidden = !boxless;
        if (also.hidden && pending.length) { also.hidden = false; wantCue = true; }
        also.hidden = !pending.length;
        var text = state === 'starting' ? MESSAGES.starting
          : (state === 'listening' ? MESSAGES.listening : (busy ? MESSAGES.finishing : message));
        if (text !== status.textContent) {
          status.textContent = text;
          // Keep the line (and so the Stop button above it) on the screen without scrolling by hand.
          if (text && typeof status.scrollIntoView === 'function') {
            try { status.scrollIntoView({ block: 'nearest' }); } catch (e) { /* nothing */ }
            moved = true;
          }
        }
        // The card's own move comes LAST, also after the lines that follow while its talk ends: where the read-out line and
        // the row cannot both be on the screen (very large text), the row and its button win. Once that talk has ended the
        // card no longer moves the page (a later talk needs its Stop button on the screen more than the old card).
        // (Found by looking at the page at double size: the other order left the row's button below the screen.)
        if (wantCue) cardNew = true;
        if (cardNew && (wantCue || moved)) cue();
        if (state === 'idle') cardNew = false;
        // Tell the page when the number of waiting rows changes. The event carries the count and never the words.
        if (live !== announced) {
          announced = live;
          try {
            var E = win.CustomEvent || win.Event;
            rootEl.dispatchEvent(new E('talk:waiting', { bubbles: true, detail: { count: live } }));
          } catch (e2) { /* nothing */ }
        }
      }
      function say(text) { message = text; }
      function put(el, text) { if (text !== el.textContent) el.textContent = text; }
      // The card has just appeared: bring its first row and that row's button onto the screen, so the person sees there
      // is something to answer. Not while they are typing: the page must not move under their fingers.
      function cue() {
        var a = doc.activeElement, it = pending[0];
        if (!it || a === box || otherField(a)) return;
        try { it.row.scrollIntoView({ block: 'nearest' }); } catch (e) { /* nothing */ }
        try { it.leave.scrollIntoView({ block: 'nearest' }); } catch (e3) { /* nothing */ }
      }
      function liveWords() {
        var out = [], i;
        for (i = 0; i < pending.length; i += 1) { if (!pending[i].gone) out.push(pending[i].words); }
        return out;
      }
      // Is this row from this talk still on offer? (A row the person has answered, or that was dropped, is not.)
      function offeredBy(s) {
        var i;
        for (i = 0; i < pending.length; i += 1) { if (pending[i].talk === s && !pending[i].gone) return true; }
        return false;
      }
      // NEVER TWICE, the one rule: a row from a talk is dropped, with nothing shown, when its words are already in the box -
      // at the END of the box's text, or inside the text that came into the box from elsewhere during that talk (typing, a
      // paste, the keyboard's own microphone, which hears the same speech). Capitals and punctuation are ignored. A row the
      // page handed over with restoreWaiting() is the page's own list and is left alone; so is a row the person turned down.
      function echoed(it) {
        var s = it.talk;
        if (!s || it.gone || boxless) return false;
        if (endsWithWords(box.value, it.words)) return true;
        return s.base !== null && hasWords(gained(s.base, box.value), it.words);
      }
      // The box was changed by someone else while rows wait: rows of a talk that saw such a change are looked at again.
      function sweep() {
        var list = pending.slice(), i, any = false;
        for (i = 0; i < list.length; i += 1) {
          if (list[i].talk && list[i].talk.base !== null && echoed(list[i])) { removeItem(list[i]); any = true; }
        }
        // The line must not go on asking about words that are no longer on show.
        if (any && !session && message === MESSAGES.choose && !liveWords().length) say(MESSAGES.changedText);
      }
      // One row of the card. "s" is the talk that heard the words (none for a row the page handed over).
      function addItem(words, s) {
        var it = { words: words, gone: false, timer: null, until: 0, talk: s || null };
        it.row = make('div', 'oo-talk-row');
        it.text = make('p', 'oo-talk-also-text');
        it.note = make('p', 'oo-talk-also-note');
        it.add = make('button', 'oo-talk-add', LABEL.add);
        it.leave = make('button', 'oo-talk-leave', LABEL.noAdd);
        it.back = make('button', 'oo-talk-back', LABEL.putBack);
        it.row.appendChild(it.text); it.row.appendChild(it.note); it.row.appendChild(it.add); it.row.appendChild(it.leave); it.row.appendChild(it.back);
        it.add.addEventListener('click', function () { addRow(it); });
        it.leave.addEventListener('click', function () { dropRow(it); });
        it.back.addEventListener('click', function () { backRow(it); });
        rows.appendChild(it.row);
        pending.push(it);
        return it;
      }
      function removeItem(it) {
        var i = pending.indexOf(it);
        if (it.timer != null) { win.clearTimeout(it.timer); it.timer = null; }
        if (i !== -1) pending.splice(i, 1);
        if (it.row.parentNode) it.row.parentNode.removeChild(it.row);
      }
      // gone: not on the page. locked: disabled (also by a fieldset) or read-only. unseen: on the page but not drawn.
      // The control itself: on the page and drawn? (A host can take away or hide the control and leave the box.)
      // Detected: off the page; not drawn; visibility hidden or opacity 0 on it or on anything around it.
      // NOT detected: off the screen, or covered by something else (the host calls stop() before it does that).
      function ctlState() {
        var el, cs, first = true;
        if (rootEl.isConnected === false) return 'gone';
        try {
          // The browser's own answer (both spellings of the two options are given: old and new browsers) is taken only as
          // a "no". Some browsers have the method without the options and say "yes" to an invisible control, so a "yes"
          // is always checked again below, against the styles.
          if (typeof rootEl.checkVisibility === 'function'
            && !rootEl.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return 'unseen';
        } catch (e0) { /* the checks below still run */ }
        try { if (typeof rootEl.getClientRects === 'function' && rootEl.getClientRects().length === 0) return 'unseen'; } catch (e) { /* nothing */ }
        try {
          if (typeof win.getComputedStyle === 'function') {
            for (el = rootEl; el && el.tagName; el = el.parentNode) {
              cs = win.getComputedStyle(el);
              if (cs && first && (cs.visibility === 'hidden' || cs.visibility === 'collapse')) return 'unseen'; // inherited, so the control's own value is enough
              if (cs && parseFloat(cs.opacity) === 0) return 'unseen';
              first = false;
            }
          }
        } catch (e2) { /* nothing */ }
        return 'ok';
      }
      function boxState() {
        if (box.isConnected === false) return 'gone';
        if (box.disabled || box.readOnly) return 'locked';
        try { if (typeof box.matches === 'function' && box.matches(':disabled')) return 'locked'; } catch (e) { /* nothing */ }
        try { if (typeof box.getClientRects === 'function' && box.getClientRects().length === 0) return 'unseen'; } catch (e2) { /* nothing */ }
        return 'ok';
      }
      function clearTimer(name) { if (timers[name] != null) { win.clearTimeout(timers[name]); timers[name] = null; } }
      function clearTimers() { clearTimer('finish'); clearTimer('retry'); clearTimer('errorEnd'); clearTimer('watch'); clearTimer('tick'); clearTimer('settle'); }
      function detach(r) { if (r) { try { r.onstart = r.onresult = r.onerror = r.onend = null; } catch (e) { /* nothing */ } } }
      function letGo(r) { detach(r); if (r) { try { r.abort(); } catch (e) { /* nothing */ } } }
      function tell(type) { try { box.dispatchEvent(new win.Event(type, { bubbles: true })); } catch (e) { /* nothing */ } }
      function boxMax() { return typeof box.maxLength === 'number' && box.maxLength > 0 ? box.maxLength : 0; }
      // Would these words, added whole at the end of the box, stay under its length limit?
      function fits(words) { var m = boxMax(); return !m || compose(box.value, words, '').value.length <= m; }
      function readSel(s) {
        s.selA = typeof box.selectionStart === 'number' ? box.selectionStart : null;
        s.selB = typeof box.selectionEnd === 'number' ? box.selectionEnd : null;
      }
      function selMoved(s) {
        return s.selA !== null && typeof box.selectionStart === 'number'
          && (box.selectionStart !== s.selA || box.selectionEnd !== s.selB);
      }
      // Another field the person can write in (not our box, not one of our own buttons).
      function otherField(el) {
        if (!el || el === box || rootEl.contains(el)) return false;
        var tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
      }

      // The way on: the hint, and an ATTEMPT to put the cursor in the box (the hint is true either way).
      // The cursor is never taken out of another field the person has moved to.
      function keyboardWayOn(text) {
        say(text);
        if (boxState() !== 'ok') return;
        if (otherField(doc.activeElement)) return;
        var known = caretKnown;
        try {
          box.focus();
          if (!known && typeof box.setSelectionRange === 'function') box.setSelectionRange(box.value.length, box.value.length);
        } catch (e) { /* the sentence still shows */ }
      }

      // The ONE place that changes the box, and it tells the page with a real typed-text event.
      function setBox(v, toEnd) {
        box.value = v;
        if (toEnd) { try { box.scrollTop = box.scrollHeight; } catch (e) { /* nothing */ } }
        writing = true;
        try {
          var E = win.InputEvent || win.Event;
          box.dispatchEvent(new E('input', { bubbles: true, inputType: 'insertText' }));
        } catch (e) { /* nothing */ }
        writing = false;
      }

      // Words that were heard and not written go on show at once, in the order they were said, and wait there for
      // the person's answer.
      function pend(s, phrase) { var it = addItem(phrase, s); if (echoed(it)) removeItem(it); render(); }

      // E6: the page's code may rewrite the box a moment AFTER our write (it formats on a timer or after its own redraw).
      // A change to the box within SETTLE_MS of our write, with no key, paste, cut, drop, pointer or typed input from the
      // person in that time, is read as the PAGE's change - exactly as a rewrite made while it was being told of our write.
      // G1: the settle time runs from our write until its timer fires. A real clock fires a timer when it is due OR LATER
      // (often a few ms late), so the timer itself is the end of the settle time: the clock is never read for it.
      function inSettle(s) { return timers.settle != null && s.wroteAt !== null && s.actedAt < s.wroteAt; }
      // The box holds "got" where we left something else, and that is the page's doing. If our last phrase is still there in
      // the page's form, we go on after the page's version (true). If it is not (thrown out, or cut), the whole phrase is
      // offered once, and so is the rest of this talk; what the page left in the box is the page's own text (false).
      function adopt(s, got, phrase) {
        var low, kept;
        s.lastValue = got;
        // G2: "still there" means the WORDS (capitals and punctuation ignored), not the letters: "no" is not inside "know".
        // A phrase with no letter or digit in it is compared as text.
        kept = plain(phrase).length > 2 ? hasWords(got, phrase) : fold(got).indexOf(fold(phrase)) !== -1;
        if (!kept) {
          s.diverted = true;
          readSel(s);
          pend(s, phrase);
          if (session === s && state !== 'finishing') beginFinish('changed');
          return false;
        }
        low = got.toLowerCase();
        if (tidy(s.after) && low.slice(low.length - s.after.length) === s.after.toLowerCase()) {
          s.before = got.slice(0, got.length - s.after.length);
          s.after = got.slice(got.length - s.after.length);
        } else { s.before = got; s.after = ''; }
        s.wroteAny = true;
        readSel(s);
        return true;
      }
      // atEnd: called by the settle timer itself. The timer firing IS the end of the settle time, however late it fires,
      // so the time is not tested again there - only that the person did nothing since our write.
      function pageSettle(s, atEnd) {
        if (s.diverted || box.value === s.lastValue) return;
        if (atEnd ? s.actedAt < s.wroteAt : inSettle(s)) adopt(s, box.value, s.lastPhrase);
      }
      function armSettle(s, phrase) {
        s.wroteAt = now(); s.lastPhrase = phrase;
        clearTimer('settle');
        timers.settle = win.setTimeout(function () {
          timers.settle = null;
          if (session === s) pageSettle(s, true);
        }, SETTLE_MS);
      }
      function acted() { if (session) session.actedAt = now(); }

      // ONE finished phrase, ONCE, WHOLE. It is written at this talk's place in the box only if the person has not
      // typed, deleted, tapped, moved the cursor or gone to another field since the talk began or since the phrase
      // before, and only if all of it fits under the box's length limit. Otherwise all of it is offered, and so is
      // every later phrase of this talk (so the order they were said in is kept). A phrase is never in the box before
      // this runs, so it cannot be written twice.
      function deliver(s, phrase) {
        pageSettle(s); // a late rewrite by the page, inside the settle time, is taken up first
        if (!s.diverted && (box.value !== s.lastValue || selMoved(s))) {
          s.diverted = true;
          pend(s, phrase);
          if (state !== 'finishing') beginFinish('changed');
          return;
        }
        if (s.diverted) { pend(s, phrase); return; }
        var c = compose(s.before, phrase, s.after), m = boxMax();
        if (m && c.value.length > m) {
          s.diverted = true; // no room: not one word of it is written
          pend(s, phrase);
          if (state !== 'finishing') beginFinish('full');
          return;
        }
        var got;
        s.before = c.value.slice(0, c.at + phrase.length);
        s.after = c.value.slice(c.at + phrase.length);
        s.lastValue = c.value;
        setBox(c.value, !tidy(s.after));
        got = box.value;
        armSettle(s, phrase);
        if (got !== c.value) {
          // The page's own code changed the box while it was being told of our write (it trims, formats, cuts...).
          // That is the PAGE's change, not the person's.
          adopt(s, got, phrase);
          return;
        }
        s.wroteAny = true;
        // Setting the text sends the cursor to the end of the box. When we wrote in the middle and the person's cursor
        // is in this box, put it straight after the new words. (Only then: on some phones moving the cursor of a box
        // that is not in use can open the keyboard - not checked on a phone.)
        if (tidy(s.after) && doc.activeElement === box && typeof box.setSelectionRange === 'function') {
          try { box.setSelectionRange(s.before.length, s.before.length); } catch (e) { /* nothing */ }
        }
        readSel(s);
      }

      // Every way a talk ends comes through here. After it, nothing is listening and nothing more is written.
      function end(reason) {
        var s = session, r = rec, i, f, rest;
        clearTimers();
        rec = null; session = null;
        if (s) {
          // Words the phone was still working on when the talk ended: they were on screen, so they are offered too.
          rest = previewText(s);
          if (rest) { i = addItem(rest, s); if (echoed(i)) removeItem(i); }
          for (i = 0; i < s.runs.length; i += 1) detach(s.runs[i].r);
        }
        letGo(r);
        if (active === self) active = null;
        if (queued === self) queued = null;
        state = 'idle';
        var heard = !!(s && s.wroteAny);
        if (boxState() === 'gone') {
          // The box has left the page. With no words waiting there is nothing to keep and nothing is claimed: the
          // control removes itself. Otherwise the words stay in the control (and in waiting()), with the reason.
          if (!liveWords().length) { render(); f = onDone; onDone = null; self.destroy(); if (f) f(); return; }
          boxless = true;
          closeIntro();
          say(MESSAGES.gone);
        } else {
          if (heard) tell('change');
          if (reason === 'noControl' || ctlState() !== 'ok') say(liveWords().length ? MESSAGES.choose : (heard ? MESSAGES.stopped : MESSAGES.ended)); // nobody could see it: never open the keyboard
          else if (reason === 'locked' || reason === 'unseen') say(MESSAGES.locked);
          else if (reason === 'full') say(MESSAGES.full);
          else if (s && offeredBy(s)) say(MESSAGES.choose);
          else if (reason === 'denied') keyboardWayOn(MESSAGES.denied); // the person said no to the microphone: say so, and the way forward
          else if (reason === 'typed') say(MESSAGES.changedText);
          else if (reason === 'tapped') say(MESSAGES.tapped); // they tapped the box: the cursor is already there
          else if (reason === 'away') say(MESSAGES.away); // the cursor is in another field: leave it there
          else if (reason === 'quiet' && heard) say(MESSAGES.quiet);
          else if (reason === 'stopped') { if (heard) say(MESSAGES.stopped); else keyboardWayOn(MESSAGES.nothing); }
          else if (reason === 'nothing' || reason === 'quiet') keyboardWayOn(MESSAGES.nothing);
          else if (reason === 'failed') keyboardWayOn(heard ? MESSAGES.failedWithWords : MESSAGES.fallback);
          else if (reason === 'hidden' || reason === 'left') { if (heard) say(MESSAGES.hidden); else keyboardWayOn(MESSAGES.fallback); }
          else if (reason === 'taken') say(heard ? MESSAGES.stopped : MESSAGES.fallback); // the cursor belongs to the other box now
          else if (heard) say(MESSAGES.stopped);  // cancelled by the host or by the page-wide switch
          else keyboardWayOn(MESSAGES.fallback);
          if (!message) say(MESSAGES.ended); // ONE rule: no end leaves the line blank
        }
        render();
        f = onDone; onDone = null;
        if (f) f(); // another Talk button was waiting for this talk to finish
      }

      function armWatch() {
        clearTimer('watch');
        timers.watch = win.setTimeout(function () {
          timers.watch = null;
          if (!session) return;
          if (state === 'starting') end('failed');
          else if (state === 'listening') end('quiet');
        }, WAIT_MS);
      }
      // The box must be on the page, drawn and open. Gone: the talk ends now. Hidden or locked: the phone is told to stop
      // at once, nothing more is written, and a phrase it still finishes is offered. Returns false if the talk has ended.
      function boxCheck() {
        var s = session, b = boxState();
        if (b === 'ok') return true;
        if (b === 'gone') { end('gone'); return false; }
        s.diverted = true;
        if (state !== 'finishing') beginFinish(b);
        return session === s;
      }
      // The control must be shown too: with no Stop button to see, nothing may listen. The phone is told to stop at once,
      // nothing more is written, and - as for a locked box - the words it was still working on are waited for (10 seconds
      // at most) and kept on the card. Returns false if the talk has ended or is ending.
      function liveCheck() {
        var s = session;
        if (boxState() === 'gone') { end('gone'); return false; }
        if (ctlState() !== 'ok') {
          s.diverted = true;
          if (state !== 'finishing') beginFinish('noControl');
          return false;
        }
        return boxCheck();
      }
      // While a talk is live, look twice a second: at the control, at the box, and whether the person has gone to
      // another field (tapping Talk brought the cursor into this box, so any other field now is the person's move).
      function armTick() {
        clearTimer('tick');
        timers.tick = win.setTimeout(function () {
          var a;
          timers.tick = null;
          if (!session) return;
          if (!liveCheck()) { if (session) armTick(); return; }
          a = doc.activeElement;
          if ((state === 'starting' || state === 'listening') && otherField(a)) { session.diverted = true; beginFinish('away'); }
          if (session) armTick();
        }, TICK_MS);
      }

      // Stop listening but wait a while for the rest of the words.
      function beginFinish(reason) {
        var s = session, r = rec;
        clearTimer('retry'); clearTimer('errorEnd'); clearTimer('watch');
        if (state === 'starting' || !r) return end(reason);
        state = 'finishing';
        s.endReason = reason;
        render();
        try { r.stop(); } catch (e) { return end(reason); }
        timers.finish = win.setTimeout(function () {
          timers.finish = null;
          if (session === s && state === 'finishing') end(reason);
        }, FINISH_MS);
      }

      // The phone sends its whole list each time; finished results stay in it and do not change (Web Speech API:
      // "Final results must not be overwritten or removed"). A finished result is taken ONCE, by its place in the
      // list: when the phone sends it again it is skipped. Everything not finished is "so far" text for the line.
      // One more guard, for a phone that repeats a finished phrase as a NEW result: the same words straight after
      // themselves, in the same go, with no new unfinished words seen between, are taken as that repeat and skipped.
      // (Its price: a person who says the same phrase twice in a row, on a phone that shows no words in between,
      // gets it once. Accepted and written down in INTERFACES.md.)
      function onResult(r, s, run, ev) {
        if (session !== s) return;
        if (state === 'starting' && rec === r) state = 'listening'; // words are arriving: it is live
        var gone = boxState() === 'gone', blind = ctlState() !== 'ok';
        if (gone || blind) s.diverted = true; // nothing is written; what this result finishes is kept
        else if (!boxCheck()) return;
        var list = ev && ev.results, i, res, alt, t, any = false, soFar = '', said = '', q;
        if (list && typeof list.length === 'number') {
          for (i = 0; i < list.length; i += 1) {
            res = list[i]; alt = res && res[0];
            t = alt && typeof alt.transcript === 'string' ? tidy(alt.transcript) : '';
            if (t) any = true;
            if (res && res.isFinal === true) {
              if (run.taken[i]) continue;
              run.taken[i] = true;
              if (!t || (t === run.last && !run.fresh)) continue;
              run.last = t; run.fresh = false;
              said = join(said, t);
              deliver(s, t);
              if (session !== s) return;
            } else if (!run.taken[i]) soFar = join(soFar, t);
          }
        }
        run.interim = soFar;
        if (soFar) run.fresh = true;
        // A go that ended with unfinished words keeps them on the "so far" line (they are offered when the talk ends). When
        // another go then finishes or shows the same words, the old copy goes: one set of words, not two.
        said = join(said, soFar);
        for (i = 0; said && i < s.runs.length; i += 1) {
          q = s.runs[i];
          if (q !== run && q.r !== rec && q.interim && hasWords(said, q.interim)) q.interim = '';
        }
        if (gone) return end('gone');
        if (blind && state !== 'finishing') { beginFinish('noControl'); if (session !== s) return; }
        if (any) s.heard = true;
        if (rec === r) {
          s.runLive = true;
          if (any) s.runHeard = true;
          if (state === 'listening') armWatch();
        }
        render();
      }

      function wire(r, s, run) {
        r.onstart = function () {
          if (rec !== r || session !== s) return;
          if (!liveCheck()) return;
          s.runLive = true;
          if (state === 'starting' || state === 'listening') armWatch();
          if (state === 'starting') { state = 'listening'; render(); }
        };
        r.onresult = function (ev) { onResult(r, s, run, ev); };
        r.onerror = function (ev) {
          if (rec !== r || session !== s) return;
          var code = ev && ev.error;
          if (state === 'finishing') return end(s.endReason); // no more words will come: do not keep the person waiting
          if (code === 'no-speech' || code === 'aborted') {
            // Quiet, or cancelled by the platform. "ended" normally follows; if it never does, move on.
            if (code === 'aborted') s.cancelled = true;
            clearTimer('errorEnd');
            timers.errorEnd = win.setTimeout(function () { timers.errorEnd = null; runEnded(r, true); }, ERROR_END_MS);
            return;
          }
          if (code === 'not-allowed') return end('denied'); // the person (or the phone's setting) said no to the microphone
          end('failed'); // no microphone, no signal, or anything we do not know: stop and hand over
        };
        r.onend = function () { runEnded(r, false); };
      }

      function startRun() {
        var s = session, C = findCtor(), r = null;
        var run = { r: null, taken: {}, interim: '', last: '', fresh: false };
        s.runLive = false; s.runHeard = false; s.cancelled = false;
        try {
          r = new C();
          r.lang = lang;
          r.continuous = dictation;
          r.interimResults = true;
          r.maxAlternatives = 1;
          run.r = r;
          wire(r, s, run);
          rec = r;
          s.runs.push(run);
          r.start();
          armWatch();
          return true;
        } catch (e) {
          detach(r);
          rec = null;
          if (s.runs[s.runs.length - 1] === run) s.runs.pop();
          return false;
        }
      }

      function tryRestart() {
        if (!session || state !== 'listening') return;
        if (!liveCheck() || state !== 'listening') return;
        if (startRun()) { session.startFails = 0; return; }
        session.startFails += 1;
        if (session.startFails >= MAX_START_FAILS) return end('failed');
        timers.retry = win.setTimeout(function () { timers.retry = null; tryRestart(); }, RETRY_MS);
      }

      // The platform ended this go by itself (it can do that after a phrase or a pause).
      function runEnded(r, forced) {
        if (rec !== r || !session) return;
        clearTimer('errorEnd');
        var s = session;
        if (state === 'finishing') return end(s.endReason);
        if (state !== 'starting' && state !== 'listening') return;
        if (forced) letGo(r);
        else {
          // It may still send its finished words after "ended": keep only that ear open.
          try { r.onstart = r.onerror = r.onend = null; } catch (e) { /* nothing */ }
        }
        rec = null;
        if (doc.hidden) return end('hidden');
        if (s.cancelled || !s.runLive) return end(s.cancelled && !s.wroteAny ? 'nothing' : 'failed');
        if (s.runHeard) s.emptyRuns = 0; else s.emptyRuns += 1;
        if (s.emptyRuns >= MAX_EMPTY) return end('quiet');
        var t = now();
        s.restarts.push(t);
        while (s.restarts.length && t - s.restarts[0] > LOOP_WINDOW_MS) s.restarts.shift();
        if (s.restarts.length > LOOP_MAX) return end('failed'); // restarting in a tight loop is a fault, not quiet
        tryRestart();
      }

      function begin() {
        var allowed = RANK[mode] < RANK[cap] ? mode : cap;
        var C = allowed === 'speech' ? findCtor() : null;
        if (!C) { state = 'idle'; keyboardWayOn(MESSAGES.fallback); render(); return; }
        // Another field has the cursor: tapping Talk for THIS box is the person's choice of where to talk, so the cursor
        // comes here (this runs inside their tap). Their place in this box is kept if they had one; otherwise the end.
        if (otherField(doc.activeElement)) {
          var hadPlace = caretKnown;
          try {
            box.focus();
            if (!hadPlace && typeof box.setSelectionRange === 'function') box.setSelectionRange(box.value.length, box.value.length);
          } catch (e) { /* the half-second look ends the talk if the cursor did not come */ }
        }
        if (queued && queued !== self) queued.end('taken'); // one that was still waiting its turn has heard nothing yet
        var other = active && active !== self ? active : null;
        var v = box.value;
        var pos = v.length;
        if (caretKnown && typeof box.selectionEnd === 'number') pos = Math.max(0, Math.min(v.length, box.selectionEnd));
        var s = {
          before: v.slice(0, pos), after: v.slice(pos), lastValue: v, runs: [],
          selA: null, selB: null, diverted: false, wroteAny: false, endReason: 'stopped',
          base: null,        // the box as this talk last left it, at the moment someone else first changed the text
          wroteAt: null, lastPhrase: '', actedAt: -1, // our last write, and the person's last key, paste or pointer in the box
          heard: false, runHeard: false, runLive: false, cancelled: false,
          emptyRuns: 0, startFails: 0, restarts: []
        };
        session = s;
        readSel(s);
        // Words still waiting under the line from the talk before STAY there: only the person answers them.
        say('');
        state = 'starting';
        armTick();
        armWatch();
        render();
        function go() {
          if (session !== s || state !== 'starting') return;
          if (queued === self) queued = null;
          if (!startRun()) return end('failed');
          active = self;
        }
        // Another Talk button is listening: it finishes first (its words are written or offered on ITS control), then we start.
        if (other) { queued = self; other.handOver(go); } else go();
      }

      // Before any start: a box that is gone takes the control with it (unless it still shows words); a locked or
      // hidden box gets a plain line.
      function boxReady() {
        var b = boxState();
        if (b === 'gone') { end('gone'); return false; }
        if (b !== 'ok') { closeIntro(); say(MESSAGES.locked); render(); return false; }
        return true;
      }

      function tapOk() {
        var t = now();
        if (t - lastTapAt < TAP_GAP_MS) return false;
        lastTapAt = t;
        return true;
      }
      function closeIntro() { intro.hidden = true; introFirst = false; }
      function openIntro(first) {
        introFirst = !!first;
        ok.textContent = first ? TEXT.introOk : TEXT.introClose;
        notNow.hidden = !first;
        intro.hidden = false;
        render();
        // Focus goes to the message's button, but the screen shows the START of the message (large text makes it tall).
        try { ok.focus({ preventScroll: true }); } catch (e) { /* nothing */ }
        if (typeof introTitle.scrollIntoView === 'function') {
          try { introTitle.scrollIntoView({ block: 'nearest' }); } catch (e) { /* nothing */ }
        }
      }

      btn.addEventListener('click', function () {
        if (!tapOk()) return;
        if (state === 'starting') return end('cancelled');
        if (state === 'listening') return beginFinish('stopped');
        if (state === 'finishing') return; // "Please wait": the rest of the words land first, then Talk is Talk again
        if (!boxReady()) return;
        if (!introSeen()) return openIntro(true);
        begin();
      });
      ok.addEventListener('click', function () {
        if (!tapOk()) return;
        var first = introFirst;
        closeIntro();
        if (first) { markIntroSeen(); if (boxReady()) begin(); } else render();
        if (dead || (first && state === 'idle')) return; // the way on already tried to put the cursor in the box
        try { (first ? btn : how).focus(); } catch (e) { /* nothing */ }
      });
      notNow.addEventListener('click', function () { if (!tapOk()) return; closeIntro(); render(); });
      how.addEventListener('click', function () {
        if (!tapOk()) return;
        if (!intro.hidden) { closeIntro(); render(); return; }
        openIntro(false);
      });
      // "Add it" on one row: that phrase, whole, at the END of the box.
      function addRow(it) {
        if (!tapOk() || it.gone || boxless || pending.indexOf(it) === -1) return;
        var b = boxState();
        if (b === 'gone') return end('gone');
        if (b !== 'ok') { say(MESSAGES.locked); render(); return; } // the words stay on offer
        var v = box.value, s = session, words = it.words, got;
        if (!fits(words)) { render(); return; } // no room: nothing is written, nothing is dropped, the row says why
        var ours = !!s && !s.diverted && v === s.lastValue && !selMoved(s); // a talk is running and the box is as IT left it
        var c = compose(v, words, ''); // always at the END of the box, never at a cursor from another moment
        removeItem(it);
        setBox(c.value, true);
        tell('change');
        got = box.value; // (the page may have put it in its own form)
        if (ours) {
          // The running talk keeps its place; if it was writing at the end, it goes on after the added words.
          if (tidy(s.after)) s.after = got.slice(s.before.length); else { s.before = got; s.after = ''; }
          s.lastValue = got;
          readSel(s);
        }
        say(MESSAGES.added);
        render();
        try { btn.focus(); } catch (e) { /* nothing */ }
      }
      // A row the person turned down: it says so, with its words, and can be put back until its time is up.
      function turnDown(it, ms) {
        it.gone = true;
        it.until = now() + ms;
        it.timer = win.setTimeout(function () { it.timer = null; removeItem(it); render(); }, ms);
      }
      // "Do not add it" (or "Close" on words that can never fit).
      function dropRow(it) {
        if (!tapOk() || it.gone || boxless || pending.indexOf(it) === -1) return;
        turnDown(it, UNDO_MS);
        say(MESSAGES.left);
        render();
        try { it.back.focus(); } catch (e) { /* nothing */ }
      }
      function backRow(it) {
        if (!tapOk() || !it.gone || pending.indexOf(it) === -1) return;
        if (it.timer != null) { win.clearTimeout(it.timer); it.timer = null; }
        it.gone = false;
        say(MESSAGES.choose);
        render();
        try { (it.add.hidden ? it.leave : it.add).focus(); } catch (e) { /* nothing */ }
      }
      closeBtn.addEventListener('click', function () {
        if (!tapOk()) return;
        if (boxless) self.destroy(); // "Close": the box has gone and the person has read the words
      });
      function onFocus() { caretKnown = true; }
      // Any change to the text that we did not make: typing, deleting, pasting - and the keyboard's own microphone,
      // which also writes here. Two sources of words must not mix, so from now on this talk's phrases are offered.
      function onInput(ev) {
        if (writing) return;
        // The page's own script-made event for its own late rewrite of our write: the look at the end of the settle time deals with it.
        if (session && ev && ev.isTrusted === false && inSettle(session)) return;
        if (session) {
          session.actedAt = now();
          if (session.base === null) session.base = session.lastValue; // the text before anyone else's words came in
          session.diverted = true;
          if (state !== 'finishing') beginFinish('typed'); // told to STOP, not cut off: what it still finishes is looked at
        }
        if (pending.length) { sweep(); render(); } // a row may now be in the box already; room may have changed ("Add it" comes back when words fit)
      }
      function onBoxTap() {
        caretKnown = true;
        if (!session) return;
        session.diverted = true; // the cursor may be somewhere new: never write at the old spot
        if (state === 'starting' || state === 'listening') beginFinish('tapped');
      }
      box.addEventListener('focus', onFocus);
      box.addEventListener('input', onInput);
      box.addEventListener('click', onBoxTap);
      var ACTS = ['keydown', 'paste', 'cut', 'drop', 'pointerdown'];
      ACTS.forEach(function (t) { box.addEventListener(t, acted); });

      var self = {
        element: rootEl,
        end: function (why) { if (session) end(why); },
        // The person has gone to another field they can write in: stop listening, leave the cursor there.
        focusWent: function (el) {
          if (session && (state === 'starting' || state === 'listening') && otherField(el)) { session.diverted = true; beginFinish('away'); }
        },
        // Another Talk button wants to start: this talk finishes first (its words are not thrown away), then it calls back.
        handOver: function (cb) {
          if (!session) return cb();
          onDone = cb;
          if (state !== 'finishing') beginFinish('taken');
        },
        stop: function () { if (session) end('cancelled'); },
        state: function () { return state; },
        // The rows of the card, in the order they were said (also when the control is off the page). A row on offer is its
        // words (a string). A row the person turned down, still inside its "Put it back" time, is
        // { words, declined: true, msLeft } - so a redraw does not take "Put it back" away.
        waiting: function () {
          var out = [], i, it;
          for (i = 0; i < pending.length; i += 1) {
            it = pending[i];
            out.push(it.gone ? { words: it.words, declined: true, msLeft: Math.max(0, it.until - now()) } : it.words);
          }
          return out;
        },
        // After a redraw with new nodes: the page hands what it read from the old control's waiting() to the new one.
        // Each entry becomes a row again (a turned-down one with the time it had left). Returns how many were taken.
        restoreWaiting: function (list) {
          var i, e, w, ms, it, took = 0;
          if (dead || !list || typeof list === 'string' || typeof list.length !== 'number') return 0;
          for (i = 0; i < list.length; i += 1) {
            e = list[i];
            if (typeof e === 'string') { w = tidy(e); if (w) { addItem(w); took += 1; } continue; }
            if (!e || e.declined !== true || typeof e.words !== 'string' || !tidy(e.words)) continue;
            ms = typeof e.msLeft === 'number' && e.msLeft >= 0 && e.msLeft < UNDO_MS ? e.msLeft : UNDO_MS;
            it = addItem(tidy(e.words));
            turnDown(it, ms);
            took += 1;
          }
          if (took) { if (!session && liveWords().length) say(MESSAGES.choose); render(); }
          return took;
        },
        // attachTalk() was called again for this box: if a redraw threw the control's node away, put it back (with its card).
        comeBack: function (o) {
          if (dead || rootEl.isConnected !== false || box.isConnected === false) return;
          place(o);
          render();
        },
        destroy: function () {
          if (dead) return;
          dead = true;
          if (session) end('cancelled');
          if (active === self) active = null;
          if (queued === self) queued = null;
          while (pending.length) removeItem(pending[0]);
          box.removeEventListener('focus', onFocus);
          box.removeEventListener('input', onInput);
          box.removeEventListener('click', onBoxTap);
          ACTS.forEach(function (t) { box.removeEventListener(t, acted); });
          if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
          try { delete box.__offshoreTalk; } catch (e) { box.__offshoreTalk = null; }
          all = all.filter(function (x) { return x !== self; });
        }
      };

      function place(o) {
        var mount = o && o.mount && typeof o.mount.appendChild === 'function' ? o.mount : null;
        var anchor = box.parentNode && box.parentNode.tagName === 'LABEL' ? box.parentNode : box;
        if (mount) mount.appendChild(rootEl);
        else if (anchor.parentNode) anchor.parentNode.insertBefore(rootEl, anchor.nextSibling);
      }
      render();
      place(options);
      box.__offshoreTalk = self;
      all.push(self);
      return self;
    }

    // Page-wide switch. { mode: 'off' } hides every control and stops listening; 'keyboard' caps them all.
    function configure(o) {
      cap = normMode(o && o.mode);
      all.forEach(function (c) { c.element.hidden = cap === 'off'; });
      if (cap !== 'speech') stopAll('cancelled');
    }

    return { attachTalk: attachTalk, configure: configure, MESSAGES: MESSAGES, LABEL: LABEL, TEXT: TEXT, INTRO: INTRO, INTRO_DETAILS: INTRO_DETAILS };
  }

  return { create: create, MESSAGES: MESSAGES, LABEL: LABEL, TEXT: TEXT, INTRO: INTRO, INTRO_DETAILS: INTRO_DETAILS };
}));
