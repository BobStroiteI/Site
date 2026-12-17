(function () {
  'use strict';

  var form = document.getElementById('startForm');
  var name1 = document.getElementById('name1');
  var name2 = document.getElementById('name2');
  var name2Wrap = document.getElementById('name2Wrap');
  var label1 = document.getElementById('label1');
  var errorBox = document.getElementById('formError');
  var diffWrap = document.getElementById('diffWrap');
  var layer = document.getElementById('floatLayer');

  var foot = document.querySelector('.siteFooter p');
  if (foot) foot.textContent += ' · start.js v3 (сложность)';
  window.addEventListener('error', function (ev) {
    if (errorBox) errorBox.textContent = 'Ошибка скрипта: ' + ev.message;
  });

  for (var i = 0; i < 14; i++) {
    var ball = document.createElement('span');
    var size = 24 + Math.random() * 40;
    ball.className = 'floatBall';
    ball.style.left = (Math.random() * 100) + '%';
    ball.style.width = size + 'px';
    ball.style.height = size + 'px';
    ball.style.animationDuration = (9 + Math.random() * 10) + 's';
    ball.style.animationDelay = (-Math.random() * 14) + 's';
    layer.appendChild(ball);
  }

  function clean(value) {
    return value.replace(/\s+/g, ' ').trim().slice(0, 16);
  }

  function isDuel() {
    return form.elements.mode.value === 'duel';
  }

  function syncMode() {
    var duel = isDuel();
    name2Wrap.hidden = !duel;
    if (diffWrap) diffWrap.hidden = duel;
    label1.textContent = duel ? 'Игрок 1 (клавиши WASD)' : 'Имя игрока';
    errorBox.textContent = '';
  }

  var saved = VBStorage.getSession();
  if (saved) {
    name1.value = saved.name || '';
    name2.value = saved.name2 || '';
    if (saved.diff && form.elements.diff) form.elements.diff.value = saved.diff;
    if (saved.level && form.elements.level) form.elements.level.value = String(saved.level);
    if (saved.mode === 'duel') {
      form.elements.mode.value = 'duel';
    }
  }
  syncMode();

  var radios = form.querySelectorAll('input[name="mode"]');
  for (var r = 0; r < radios.length; r++) {
    radios[r].addEventListener('change', syncMode);
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var duel = isDuel();
    var n1 = clean(name1.value);
    var n2 = clean(name2.value);

    if (n1.length < 2) {
      errorBox.textContent = 'Введи имя длиной от 2 символов.';
      name1.focus();
      return;
    }
    if (duel) {
      if (n2.length < 2) {
        errorBox.textContent = 'Введи имя второго игрока длиной от 2 символов.';
        name2.focus();
        return;
      }
      if (n1.toLowerCase() === n2.toLowerCase()) {
        errorBox.textContent = 'Имена игроков должны отличаться.';
        name2.focus();
        return;
      }
    }

    var session = {
      name: n1,
      name2: duel ? n2 : '',
      mode: duel ? 'duel' : 'solo',
      diff: duel ? 'easy' : form.elements.diff.value,
      level: duel ? 1 : (Number(form.elements.level.value) || 1)
    };
    VBStorage.setSession(session);
    VBStorage.go('game.html', { session: session });
  });
})();
