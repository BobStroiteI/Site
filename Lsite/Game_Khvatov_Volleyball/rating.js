(function () {
  'use strict';

  var last = VBStorage.getLast();
  var tab = last && last.mode ? last.mode : 'solo';

  var lastPanel = document.getElementById('lastPanel');
  var lastTitle = document.getElementById('lastTitle');
  var lastBody = document.getElementById('lastBody');
  var tableWrap = document.getElementById('tableWrap');
  var tabButtons = document.querySelectorAll('.tab');

  function fmtTime(s) {
    s = s || 0;
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
  }

  function sortedList(mode) {
    return VBStorage.getResults()
      .filter(function (r) { return r.mode === mode; })
      .sort(function (a, b) { return (b.score - a.score) || (a.seconds - b.seconds); });
  }

  function isLast(entry) {
    if (!last || !last.entries) return false;
    return last.entries.some(function (e) {
      return e.date === entry.date && e.name === entry.name && e.score === entry.score;
    });
  }

  function buildTable(head, rows, highlight) {
    var tbl = document.createElement('table');
    tbl.className = 'plainTable';
    var thead = document.createElement('thead');
    var trh = document.createElement('tr');
    head.forEach(function (h) {
      var th = document.createElement('th');
      th.textContent = h;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    rows.forEach(function (row, i) {
      var tr = document.createElement('tr');
      if (highlight && highlight[i]) tr.className = 'me';
      row.forEach(function (c) {
        var td = document.createElement('td');
        td.textContent = c;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    return tbl;
  }

  function diffName(k) {
    return { easy: 'Лёгкая', medium: 'Средняя', hard: 'Сложная' }[k] || '—';
  }

  function resultText(e) {
    if (e.mode === 'solo') return e.win ? 'Игра пройдена' : 'Игра не пройдена';
    return e.draw ? 'Ничья' : (e.win ? 'Победа' : 'Поражение');
  }

  function renderLast() {
    if (!last || !last.entries || !last.entries.length) {
      lastPanel.hidden = true;
      return;
    }
    lastPanel.hidden = false;
    lastBody.innerHTML = '';
    var e0 = last.entries[0];
    if (last.mode === 'solo') {
      lastTitle.textContent = e0.win ? 'Игра пройдена' : 'Игра окончена';
      var place = sortedList('solo').findIndex(isLast) + 1;
      var rows = [
        ['Игрок', e0.name],
        ['Сложность', diffName(e0.diff)],
        ['Пройдено уровней', e0.levels + ' из 3'],
        ['Очки по уровням', (e0.levelScores || []).join(' / ') || '0'],
        ['Всего очков', e0.score],
        ['Время игры', fmtTime(e0.seconds)]
      ];
      if (place > 0) rows.push(['Место в рейтинге', place + ' из ' + sortedList('solo').length]);
      lastBody.appendChild(buildTable(['Показатель', 'Значение'], rows));
    } else {
      var win = last.entries.filter(function (e) { return e.win; })[0];
      lastTitle.textContent = win ? 'Победил ' + win.name : 'Ничья';
      var drows = last.entries.map(function (e) {
        return [e.name, e.points, e.score, resultText(e)];
      });
      lastBody.appendChild(buildTable(['Игрок', 'Мячей', 'Очки', 'Итог'], drows));
    }
  }

  function renderTable() {
    var list = sortedList(tab).slice(0, 10);
    tableWrap.innerHTML = '';
    if (!list.length) {
      var p = document.createElement('p');
      p.className = 'emptyNote';
      p.textContent = 'Пока здесь пусто. Сыграй партию, и результат появится в таблице.';
      tableWrap.appendChild(p);
      return;
    }
    var head, rows;
    if (tab === 'solo') {
      head = ['№', 'Игрок', 'Сложность', 'Очки', 'Уровней', 'Итог', 'Время', 'Дата'];
      rows = list.map(function (e, i) {
        return [i + 1, e.name, diffName(e.diff), e.score, e.levels + ' из 3', resultText(e), fmtTime(e.seconds), fmtDate(e.date)];
      });
    } else {
      head = ['№', 'Игрок', 'Очки', 'Мячей', 'Итог', 'Время', 'Дата'];
      rows = list.map(function (e, i) {
        return [i + 1, e.name, e.score, e.points + ':' + e.against, resultText(e), fmtTime(e.seconds), fmtDate(e.date)];
      });
    }
    var tbl = buildTable(head, rows, list.map(isLast));
    var trs = tbl.querySelectorAll('tbody tr');
    list.forEach(function (e, i) {
      if (e.levelScores) trs[i].title = 'Очки по уровням: ' + e.levelScores.join(' / ');
    });
    tableWrap.appendChild(tbl);
  }

  function syncTabs() {
    for (var i = 0; i < tabButtons.length; i++) {
      tabButtons[i].classList.toggle('active', tabButtons[i].getAttribute('data-mode') === tab);
    }
  }

  for (var i = 0; i < tabButtons.length; i++) {
    tabButtons[i].addEventListener('click', function () {
      tab = this.getAttribute('data-mode');
      syncTabs();
      renderTable();
    });
  }

  document.getElementById('btnAgain').addEventListener('click', function () {
    var s = VBStorage.getSession();
    if (s) VBStorage.go('game.html', { session: s });
    else location.href = 'index.html';
  });
  document.getElementById('btnNew').addEventListener('click', function () {
    location.href = 'index.html';
  });
  document.getElementById('btnClear').addEventListener('click', function () {
    if (window.confirm('Удалить все результаты из рейтинга?')) {
      VBStorage.clearResults();
      renderTable();
      renderLast();
    }
  });

  syncTabs();
  renderLast();
  renderTable();
})();
