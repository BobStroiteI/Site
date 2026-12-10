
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

  global.VBStorage = {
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
      var all = this.getResults().concat(entries);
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
    }
  };
})(window);
