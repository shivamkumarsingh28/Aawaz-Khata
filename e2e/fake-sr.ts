export function fakeSpeechInitScript(): string {
  return `(() => {
    var queue = (window.__srQueue = window.__srQueue || []);
    window.__srStarts = 0;
    window.__srSet = function (script) { queue.length = 0; queue.push(script); };
    window.__srPush = function (script) { queue.push(script); };
    function nextScript() { return queue.length ? queue.shift() : { transcript: "", confidence: 0.9, silence: true }; }
    function FakeUtterance(text) { this.text = text || ""; this.lang = "hi-IN"; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; }
    window.SpeechSynthesisUtterance = FakeUtterance;
    window.speechSynthesis = {
      _pending: [],
      speak: function (u) { this._pending.push(u); setTimeout(function () { try { u.onend && u.onend({}); } catch (e) {} }, 15); },
      cancel: function () { this._pending = []; },
      getVoices: function () { return [{ lang: "hi-IN", name: "Fake Hindi" }]; },
      addEventListener: function () {},
      removeEventListener: function () {},
    };
    function FakeRec() {
      this.lang = "hi-IN"; this.interimResults = true; this.continuous = false;
      this.onresult = null; this.onerror = null; this.onend = null; this.onstart = null;
    }
    FakeRec.prototype.start = function () {
      var self = this;
      window.__srStarts++;
      window.__srLastStart = Date.now();
      var s = nextScript();
      setTimeout(function () { try { self.onstart && self.onstart({}); } catch (e) {} }, 5);
      if (s.error) {
        setTimeout(function () { try { self.onerror && self.onerror({ error: s.error }); } catch (e) {} }, 20);
        return;
      }
      if (s.silence || !s.transcript) return;
      var words = String(s.transcript || "").split(" ").filter(Boolean);
      var interim = words.slice(0, Math.max(1, Math.floor(words.length / 2))).join(" ");
      setTimeout(function () {
        try {
          var r1 = { isFinal: false, length: 1, 0: { transcript: interim } };
          self.onresult && self.onresult({ resultIndex: 0, results: [r1] });
        } catch (e) {}
      }, 30);
      setTimeout(function () {
        try {
          var r2 = { isFinal: true, length: 1, 0: { transcript: s.transcript || "", confidence: s.confidence == null ? 0.9 : s.confidence } };
          self.onresult && self.onresult({ resultIndex: 0, results: [r2] });
        } catch (e) {}
        try { self.onend && self.onend({}); } catch (e) {}
      }, 60);
    };
    FakeRec.prototype.stop = function () { try { this.onend && this.onend({}); } catch (e) {} };
    FakeRec.prototype.abort = function () { try { this.onend && this.onend({}); } catch (e) {} };
    if (window.__srDelete) { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }
    else { window.SpeechRecognition = FakeRec; window.webkitSpeechRecognition = FakeRec; }
  })();`;
}
