
(function (global) {
  'use strict';

  var KEY_SESSION = 'vb_session';
  var KEY_RESULTS = 'vb_results';
  var KEY_LAST = 'vb_last';
  var MAX_RESULTS = 300;

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  var api = {
    getSession: function () {
      return read(KEY_SESSION, null);
    },
    setSession: function (session) {
      write(KEY_SESSION, session);
    },
    getResults: function () {
      var list = read(KEY_RESULTS, []);
      return Array.isArray(list) ? list : [];
    },
    addResults: function (entries) {
      var all = this.getResults();
      entries.forEach(function (n) {
        var exists = all.some(function (r) {
          return r.date === n.date && r.name === n.name && r.score === n.score && r.mode === n.mode;
        });
        if (!exists) all.push(n);
      });
      if (all.length > MAX_RESULTS) {
        all = all.slice(all.length - MAX_RESULTS);
      }
      write(KEY_RESULTS, all);
    },
    clearResults: function () {
      try {
        localStorage.removeItem(KEY_RESULTS);
      } catch (e) { /* ничего */ }
    },
    getLast: function () {
      return read(KEY_LAST, null);
    },
    setLast: function (last) {
      write(KEY_LAST, last);
    },
    go: function (page, payload) {
      location.href = page + '?d=' + encodeURIComponent(JSON.stringify(payload || {}));
    },
    init: function () {
      var m = /[?&]d=([^&]*)/.exec(location.search);
      if (!m) return;
      try {
        var p = JSON.parse(decodeURIComponent(m[1]));
        if (p.session && p.session.name) this.setSession(p.session);
        if (p.last && p.last.entries) {
          this.setLast(p.last);
          this.addResults(p.last.entries);
        }
      } catch (e) {  }
    }
  };

  global.VBStorage = api;
  api.init();
})(window);
