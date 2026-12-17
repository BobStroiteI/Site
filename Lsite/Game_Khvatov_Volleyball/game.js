(function () {
  'use strict';

  var session = VBStorage.getSession();
  if (!session || !session.name) {
    location.replace('index.html');
    return;
  }
  var DUEL = session.mode === 'duel';
  if (DUEL && !session.name2) {
    session.name2 = 'Игрок 2';
  }


  var W = 960, H = 540, FLOOR = 470;
  var COURT_L = 40, COURT_R = 920;
  var NET_X = 480, NET_W = 8, NET_TOP = 320;
  var BALL_R = 16, SLIME_R = 48;
  var G_THROW = 900, G_RALLY = 800, G_SLIME = 1900;
  var VMAX = 1050, MAX_DRAG = 170, K_DRAG = VMAX / MAX_DRAG;
  var MOVE = 380, JUMP = 640, MAX_BALL_SPEED = 900;
  var DUEL_POINTS = 7, DUEL_TIME = 120;
  var HINT_COST = 10;
  var HAND_Y = FLOOR - SLIME_R - BALL_R - 22;
  var TAU = Math.PI * 2;
  var FONT = 'CaptionFont, Arial, sans-serif';


  var DIFFS = {
    easy: {
      name: 'Лёгкая', extraTasks: 0, triesMinus: 0, timeMult: 1.0, balls: 1,
      basket: { x: [520, 660], h: [130, 210] }, zoneMult: 1.0, zoneMove: false,
      notes: { basket: 'Корзина ближе и ниже.', net: 'Зона обычного размера.', defend: 'Один мяч за подачу.' }
    },
    medium: {
      name: 'Средняя', extraTasks: 1, triesMinus: 1, timeMult: 0.85, balls: 2,
      basket: { x: [640, 780], h: [200, 270] }, zoneMult: 0.75, zoneMove: false,
      notes: { basket: 'Корзина дальше и выше.', net: 'Зона уменьшена.', defend: 'Два мяча за подачу, пушка стреляет по очереди.' }
    },
    hard: {
      name: 'Сложная', extraTasks: 2, triesMinus: 2, timeMult: 0.7, balls: 3,
      basket: { x: [700, 820], h: [240, 320] }, zoneMult: 0.6, zoneMove: true,
      notes: { basket: 'Корзина ещё дальше и выше.', net: 'Зона маленькая и движется.', defend: 'Три мяча за подачу, пушка стреляет по очереди.' }
    }
  };
  var diffKey = DIFFS[session.diff] ? session.diff : 'easy';
  var DIFF = DIFFS[diffKey];

  function zoneAt(t, zt) {
    return t.zc0 + t.amp * Math.sin(zt * t.omega + t.phase);
  }

  var LEVELS = [
    {
      kind: 'basket', title: 'Попади в корзину', mult: 1, speed: 1.0, time: 100, maxTries: 3,
      text: 'Подбери угол и силу броска, чтобы мяч упал в кольцо сверху. Слабый бросок даёт недолёт, сильный — перелёт.',
      controls: '↑ / ↓ — угол броска. Удерживай Пробел: растёт сила. Отпусти — бросок. Подсказка: двойной щелчок по полю или H.'
    },
    {
      kind: 'net', title: 'Перекинь через сетку', mult: 2, speed: 1.2, time: 100, maxTries: 3,
      text: 'Перекинь мяч через сетку и приземли его в жёлтую зону. Заденешь сетку или не долетишь — промах, упадёшь за линией — аут.',
      controls: 'Зажми мяч мышью, оттяни назад и вниз, отпусти. Правая кнопка мыши — отмена. Подсказка: двойной щелчок по полю или H.'
    },
    {
      kind: 'defend', title: 'Отбей мяч', mult: 3, speed: 1.4, time: 75, maxTries: 2,
      text: 'Пушка справа подаёт мячи. Отбей мяч так, чтобы он упал на половине пушки внутри линий.',
      controls: 'A / D или ← / → — бег. W, ↑ или Пробел — прыжок. Мяч отскакивает от верхней части игрока.'
    }
  ];

  var canvas = document.getElementById('gameCanvas');
  var ctx = canvas.getContext('2d');
  var popLayer = document.getElementById('popLayer');
  var overlay = document.getElementById('overlay');
  var btnHint = document.getElementById('btnHint');
  var btnPause = document.getElementById('btnPause');
  var btnFinish = document.getElementById('btnFinish');
  var hintText = document.getElementById('hintText');

  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var hudCache = {};
  function setText(id, value) {
    value = String(value);
    if (hudCache[id] !== value) {
      hudCache[id] = value;
      document.getElementById(id).textContent = value;
    }
  }

  /*  состояние  */
  var G = {
    state: 'intro',      
    total: 0,
    passed: 0,
    levelScores: [],
    startedAt: Date.now(),
    saved: false,
    duel: null
  };
  var lv = null;
  var engine = null;
  var keys = {};
  var tAnim = 0;
  var shake = 0;
  var particles = [];
  var banner = { text: '', good: true, t: 0 };
  var clouds = [];
  for (var ci = 0; ci < 6; ci++) {
    clouds.push({ x: rand(0, W), y: rand(30, 220), s: rand(0.6, 1.3), v: rand(6, 18) });
  }
  var bgGrad = ctx.createLinearGradient(0, 0, 0, FLOOR);
  bgGrad.addColorStop(0, '#bfeaff');
  bgGrad.addColorStop(1, '#ffe6fb');

  /*  вспомогательная графика  */
  function say(text, good, sec) {
    banner.text = text;
    banner.good = good !== false;
    banner.t = sec || 1.8;
  }

  function popup(text, x, y, good) {
    var d = document.createElement('div');
    d.className = 'popup ' + (good ? 'good' : 'bad');
    d.textContent = text;
    d.style.left = (x / W * 100) + '%';
    d.style.top = (y / H * 100) + '%';
    popLayer.appendChild(d);
    setTimeout(function () { d.remove(); }, 1300);
  }

  function burst(x, y, n, colors) {
    for (var i = 0; i < n; i++) {
      var a = rand(0, TAU), s = rand(80, 380);
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
        life: rand(0.6, 1.2), size: rand(3, 7),
        color: colors[randInt(0, colors.length - 1)]
      });
    }
  }

  function drawText(str, x, y, size, color, align) {
    ctx.font = 'bold ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.fillStyle = color || '#000';
    ctx.fillText(str, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function arrow(x1, y1, x2, y2, color, width) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    var a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 14 * Math.cos(a - 0.4), y2 - 14 * Math.sin(a - 0.4));
    ctx.lineTo(x2 - 14 * Math.cos(a + 0.4), y2 - 14 * Math.sin(a + 0.4));
    ctx.closePath();
    ctx.fill();
  }

  function drawBackground() {
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, FLOOR);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 60 * c.s, 20 * c.s, 0, 0, TAU);
      ctx.ellipse(c.x + 34 * c.s, c.y - 10 * c.s, 38 * c.s, 18 * c.s, 0, 0, TAU);
      ctx.ellipse(c.x - 34 * c.s, c.y - 6 * c.s, 34 * c.s, 16 * c.s, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#f4d18b';
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#c99a4a';
    ctx.fillRect(0, FLOOR, W, 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(COURT_L - 3, FLOOR, 6, 14);
    ctx.fillRect(COURT_R - 3, FLOOR, 6, 14);
  }

  function drawBall(b) {
    var i;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot || 0);
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, TAU);
    ctx.fillStyle = '#fffbe6';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = '#e0a800';
    ctx.lineWidth = 2.5;
    for (i = 0; i < 3; i++) {
      ctx.rotate(TAU / 3);
      ctx.beginPath();
      ctx.arc(BALL_R * 0.9, 0, BALL_R, Math.PI * 0.62, Math.PI * 1.38);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawTrail(trail) {
    for (var i = 0; i < trail.length; i++) {
      ctx.globalAlpha = (i + 1) / trail.length * 0.3;
      ctx.fillStyle = '#ff7de9';
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, BALL_R * (0.4 + 0.5 * i / trail.length), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSlime(x, cy, color, tx, ty) {
    ctx.beginPath();
    ctx.arc(x, cy, SLIME_R, Math.PI, TAU);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    var ex = x + (tx > x ? 20 : -20), ey = cy - 26;
    ctx.beginPath();
    ctx.arc(ex, ey, 11, 0, TAU);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    var a = Math.atan2(ty - ey, tx - ex);
    ctx.beginPath();
    ctx.arc(ex + Math.cos(a) * 5, ey + Math.sin(a) * 5, 5, 0, TAU);
    ctx.fillStyle = '#000';
    ctx.fill();
  }

  function drawNet(top, wob) {
    var sway = Math.sin(tAnim * 40) * (wob || 0) * 4;
    var y;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(NET_X - 10 + sway, top, 20, FLOOR - top);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    for (y = top + 10; y < FLOOR; y += 12) {
      ctx.beginPath();
      ctx.moveTo(NET_X - 10 + sway, y);
      ctx.lineTo(NET_X + 10 + sway, y);
      ctx.stroke();
    }
    for (var dx = -10; dx <= 10; dx += 10) {
      ctx.beginPath();
      ctx.moveTo(NET_X + dx + sway, top);
      ctx.lineTo(NET_X + dx + sway, FLOOR);
      ctx.stroke();
    }
    ctx.fillStyle = '#444';
    ctx.fillRect(NET_X - 3, top - 6, 6, FLOOR - top + 6);
    ctx.fillStyle = '#fff';
    ctx.fillRect(NET_X - 10 + sway, top - 4, 20, 8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000';
    ctx.strokeRect(NET_X - 10 + sway, top - 4, 20, 8);
  }

  function drawPowerBar(p, marker, label) {
    var x = 40, y = FLOOR + 24, w = 320, h = 20;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    var g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#7be07b');
    g.addColorStop(0.6, '#ffd84d');
    g.addColorStop(1, '#ff5a3c');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * clamp(p, 0, 1), h);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    ctx.strokeRect(x, y, w, h);
    if (marker !== null && marker !== undefined) {
      ctx.fillStyle = '#000';
      ctx.fillRect(x + w * clamp(marker, 0, 1) - 2, y - 6, 4, h + 12);
    }
    drawText(label, x + w + 14, y + 16, 18, '#000', 'left');
  }

  function drawDots(pts) {
    ctx.fillStyle = 'rgba(255,63,164,0.85)';
    for (var i = 0; i < pts.length; i++) {
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], 3, 0, TAU);
      ctx.fill();
    }
  }

  function drawBanner() {
    if (banner.t <= 0) return;
    ctx.save();
    ctx.font = 'bold 28px ' + FONT;
    var w = ctx.measureText(banner.text).width + 44;
    var x = W / 2 - w / 2, y = 28;
    ctx.globalAlpha = clamp(banner.t / 0.4, 0, 1);
    roundRect(x, y, w, 46, 12);
    ctx.fillStyle = banner.good ? '#d9ffd9' : '#ffd9d9';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.fillText(banner.text, W / 2, y + 33);
    ctx.restore();
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = clamp(p.life / 0.6, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  /*  физика  */
  function collideRect(b, rx, ry, rw, rh, e) {
    var cx = clamp(b.x, rx, rx + rw), cy = clamp(b.y, ry, ry + rh);
    var dx = b.x - cx, dy = b.y - cy;
    var d2 = dx * dx + dy * dy;
    if (d2 >= BALL_R * BALL_R) return false;
    var d = Math.sqrt(d2), nx, ny;
    if (d < 0.0001) {
      nx = 0; ny = -1;
      b.y = ry - BALL_R;
    } else {
      nx = dx / d; ny = dy / d;
      b.x = cx + nx * BALL_R;
      b.y = cy + ny * BALL_R;
    }
    var vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
    }
    return true;
  }

  function simulatePath(x, y, vx, vy, g, netTop, stopY) {
    var pts = [], hit = false, h = 1 / 60;
    for (var i = 0; i < 500; i++) {
      vy += g * h;
      x += vx * h;
      y += vy * h;
      if (i % 2 === 0) pts.push([x, y]);
      if (netTop !== null && Math.abs(x - NET_X) < NET_W / 2 + BALL_R && y > netTop - BALL_R - 6) {
        hit = true;
        break;
      }
      if (stopY !== null && stopY !== undefined && vy > 0 && y >= stopY) break;
      if (y >= FLOOR - BALL_R || x > W + 50) break;
    }
    return { pts: pts, hit: hit };
  }

  /*  очки и ход задания  */
  function addScore(n, x, y) {
    lv.score += n;
    if (x !== undefined) {
      popup((n > 0 ? '+' : '') + n, x, y, n > 0);
    }
  }

  function resolveAttempt(r) {
    if (lv.locked) return;
    lv.locked = true;
    lv.tries++;
    var px = clamp(r.x, 60, W - 60), py = clamp(r.y, 80, FLOOR - 20);
    if (r.ok) {
      var f = 1 - 0.25 * (lv.tries - 1);
      addScore(Math.round(r.points * f), px, py);
      lv.successes++;
      say(r.msg, true, 1.6);
      burst(px, py, 36, ['#ffb3fe', '#ffd84d', '#6ecbff', '#7be07b']);
      lv.nextTimer = 1.3;
    } else {
      if (r.points) addScore(r.points, px, py);
      if (r.penalty) addScore(-r.penalty, px, py + (r.points ? 36 : 0));
      say(r.msg, false, 1.8);
      if (lv.tries >= lv.maxTries) {
        lv.nextTimer = 1.4;
      } else {
        lv.retryTimer = 1.2;
      }
    }
  }

  function advanceTask() {
    lv.taskIndex++;
    var left = lv.tasksTotal - lv.taskIndex;
    if (lv.taskIndex >= lv.tasksTotal) {
      endLevel('done');
      return;
    }
    if (lv.successes + left < lv.need) {
      endLevel('hopeless');
      return;
    }
    lv.tries = 0;
    lv.locked = false;
    engine.newTask();
  }

  /*  движок: корзина  */
  function createBasket() {
    var e = {
      ready: false, t: null, ball: null, phase: 'aim',
      angle: 55, charge: 0, dir: 1, charging: false,
      hint: null, hintPower: 0, hintT: 0, wob: 0, trail: [], shooterX: 150
    };

    e.reset = function () {
      e.phase = 'aim';
      e.charge = 0;
      e.dir = 1;
      e.charging = false;
      e.trail = [];
      e.hint = null;
      e.ball = { x: e.shooterX, y: HAND_Y, vx: 0, vy: 0, rot: 0 };
    };

    e.newTask = function () {
      var idx = lv.taskIndex;
      var bk = DIFF.basket;
      e.t = {
        hoopX: rand(bk.x[0], bk.x[1]),
        hoopY: FLOOR - rand(bk.h[0], bk.h[1]),
        hw: clamp(52 - idx * 3, 38, 52)
      };
      e.shooterX = rand(90, 280);
      e.angle = 55;
      e.wob = 0;
      e.ready = true;
      e.reset();
    };

    e.retry = function () { e.reset(); };

    e.cancelAim = function () {
      e.charging = false;
      if (e.phase === 'aim') e.charge = 0;
    };

    e.keydown = function (code) {
      if (code === 'Space' && e.phase === 'aim' && !lv.locked) {
        e.charging = true;
        e.charge = 0;
        e.dir = 1;
      }
    };

    e.keyup = function (code) {
      if (code !== 'Space' || !e.charging) return;
      e.charging = false;
      if (e.phase !== 'aim' || lv.locked) return;
      if (e.charge < 0.06) {
        e.charge = 0;
        return;
      }
      var v = e.charge * VMAX, a = e.angle * Math.PI / 180;
      e.ball.vx = v * Math.cos(a);
      e.ball.vy = -v * Math.sin(a);
      e.phase = 'flight';
      e.hint = null;
    };

    e.useHint = function () {
      if (e.phase !== 'aim' || lv.locked) return false;
      var t = e.t, b = e.ball, th = e.angle * Math.PI / 180;
      var dx = t.hoopX - b.x, dy = b.y - t.hoopY;
      var den = 2 * Math.cos(th) * Math.cos(th) * (dx * Math.tan(th) - dy);
      if (den <= 0) {
        say('При таком угле не попасть. Измени угол.', false, 2);
        return false;
      }
      var v = Math.sqrt(G_THROW * dx * dx / den);
      if (v > VMAX) {
        say('Угол слишком пологий: не хватает силы.', false, 2);
        return false;
      }
      e.hintPower = v / VMAX;
      e.hint = simulatePath(b.x, b.y, v * Math.cos(th), -v * Math.sin(th), G_THROW, null, t.hoopY + 30).pts;
      e.hintT = 3;
      return true;
    };

    function stepBall(sdt) {
      var t = e.t, b = e.ball, n = 2, h = sdt / n;
      for (var i = 0; i < n; i++) {
        var py = b.y;
        b.vy += G_THROW * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.rot += b.vx * h / BALL_R;

        // концы кольца
        var rims = [t.hoopX - t.hw, t.hoopX + t.hw];
        for (var k = 0; k < 2; k++) {
          var dx = b.x - rims[k], dy = b.y - t.hoopY;
          var d = Math.sqrt(dx * dx + dy * dy), m = BALL_R + 4;
          if (d < m && d > 0.001) {
            var nx = dx / d, ny = dy / d;
            b.x = rims[k] + nx * m;
            b.y = t.hoopY + ny * m;
            var vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.55 * vn * nx;
              b.vy -= 1.55 * vn * ny;
              e.wob = 0.5;
            }
          }
        }
        // щит
        if (collideRect(b, t.hoopX + t.hw + 2, t.hoopY - 90, 10, 100, 0.6)) {
          e.wob = 0.5;
        }

        if (e.phase === 'flight') {
          if (py < t.hoopY && b.y >= t.hoopY && b.vy > 0 && Math.abs(b.x - t.hoopX) < t.hw - 4) {
            e.phase = 'done';
            e.wob = 1;
            resolveAttempt({
              ok: true, points: 100 * lv.def.mult,
              msg: 'Попал в корзину!', x: t.hoopX, y: t.hoopY - 20
            });
          } else if (b.y >= FLOOR - BALL_R) {
            b.y = FLOOR - BALL_R;
            e.phase = 'done';
            var msg = b.x > t.hoopX + t.hw ? 'Перелёт' : (b.x < t.hoopX - t.hw ? 'Недолёт' : 'Мимо корзины');
            resolveAttempt({
              ok: false, penalty: 10 * lv.def.mult, msg: msg,
              x: clamp(b.x, 60, W - 60), y: FLOOR - 50
            });
            b.vy = -Math.abs(b.vy) * 0.4;
            b.vx *= 0.7;
          } else if (b.x > W + BALL_R || b.x < -BALL_R) {
            e.phase = 'done';
            resolveAttempt({
              ok: false, penalty: 10 * lv.def.mult, msg: 'Мяч улетел за пределы',
              x: W - 120, y: 200
            });
          }
        } else if (b.y > FLOOR - BALL_R) {
          b.y = FLOOR - BALL_R;
          b.vy *= -0.45;
          b.vx *= 0.8;
          if (Math.abs(b.vy) < 30) b.vy = 0;
        }
      }
    }

    e.update = function (dt) {
      if (!e.ready) return;
      if (e.hintT > 0) {
        e.hintT -= dt;
        if (e.hintT <= 0) e.hint = null;
      }
      if (e.wob > 0) e.wob = Math.max(0, e.wob - dt * 2);
      if (e.phase === 'aim' && !lv.locked) {
        if (keys.ArrowUp) e.angle = Math.min(85, e.angle + 50 * dt);
        if (keys.ArrowDown) e.angle = Math.max(10, e.angle - 50 * dt);
        if (e.charging) {
          e.charge += e.dir * dt / 1.2;
          if (e.charge >= 1) { e.charge = 1; e.dir = -1; }
          if (e.charge <= 0) { e.charge = 0; e.dir = 1; }
        }
      }
      if (e.phase === 'flight' || e.phase === 'done') {
        stepBall(dt * lv.speed);
        if (e.phase === 'flight') {
          e.trail.push({ x: e.ball.x, y: e.ball.y });
          if (e.trail.length > 12) e.trail.shift();
        }
      }
    };

    e.draw = function () {
      var t = e.t, b = e.ball;
      var sway = Math.sin(tAnim * 40) * 4 * e.wob;
      var f, j;

      // стойка и щит
      ctx.fillStyle = '#7a7a8c';
      ctx.fillRect(t.hoopX + t.hw + 5, t.hoopY - 90, 8, FLOOR - (t.hoopY - 90));
      ctx.fillStyle = '#fff';
      ctx.fillRect(t.hoopX + t.hw + 2, t.hoopY - 90, 10, 100);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeRect(t.hoopX + t.hw + 2, t.hoopY - 90, 10, 100);

      drawSlime(e.shooterX, FLOOR, '#ff7de9', t.hoopX, t.hoopY);
      drawTrail(e.trail);
      if (e.hint) drawDots(e.hint);
      drawBall(b);

      // сетка корзины
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      for (j = 0; j <= 6; j++) {
        f = j / 6;
        ctx.beginPath();
        ctx.moveTo(t.hoopX - t.hw + f * 2 * t.hw, t.hoopY);
        ctx.lineTo(t.hoopX - t.hw * 0.6 + f * 1.2 * t.hw + sway, t.hoopY + 46);
        ctx.stroke();
      }
      for (j = 1; j <= 3; j++) {
        f = j / 3;
        ctx.beginPath();
        ctx.moveTo(t.hoopX - t.hw + (t.hw * 0.4) * f + sway * f, t.hoopY + 46 * f);
        ctx.lineTo(t.hoopX + t.hw - (t.hw * 0.4) * f + sway * f, t.hoopY + 46 * f);
        ctx.stroke();
      }
      ctx.strokeStyle = '#ff5a3c';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(t.hoopX - t.hw, t.hoopY);
      ctx.lineTo(t.hoopX + t.hw, t.hoopY);
      ctx.stroke();

      if (e.phase === 'aim') {
        var a = e.angle * Math.PI / 180, len = 50 + e.charge * 60;
        arrow(b.x, b.y, b.x + Math.cos(a) * len, b.y - Math.sin(a) * len, '#ff3fa4', 4);
        drawText('Угол ' + Math.round(e.angle) + '°', b.x - 40, b.y - 36, 20, '#000', 'left');
      }
      drawPowerBar(e.charge, e.hint ? e.hintPower : null, 'Сила ' + Math.round(e.charge * 100) + '%');
    };

    return e;
  }

  /*  движок: через сетку  */
  function createNetShot() {
    var e = {
      ready: false, t: null, ball: null, phase: 'aim', bx: 200,
      drag: false, pos: null, hoverBall: false, zoneHover: false,
      hint: null, hintT: 0, netTouched: false, wob: 0, trail: [], zt: 0
    };

    e.reset = function () {
      e.phase = 'aim';
      e.drag = false;
      e.pos = null;
      e.netTouched = false;
      e.trail = [];
      e.hint = null;
      e.ball = { x: e.bx, y: HAND_Y, vx: 0, vy: 0, rot: 0 };
    };

    e.newTask = function () {
      var idx = lv.taskIndex;
      var zw = Math.max(26, (rand(62, 90) - idx * 5) * DIFF.zoneMult);
      var amp = DIFF.zoneMove ? 70 : 0;
      e.t = {
        netBaseTop: FLOOR - rand(150, 180), netAmp: 38,
        netOmega: rand(1.2, 1.6), netPhase: rand(0, TAU),
        netTop: 0,
        zw: zw, amp: amp, omega: rand(1.0, 1.5), phase: rand(0, TAU),
        zc0: rand(NET_X + 40 + zw + amp, COURT_R - 10 - zw - amp), zc: 0
      };
      e.zt = 0;
      e.t.netTop = e.t.netBaseTop + Math.sin(e.t.netPhase) * e.t.netAmp;
      e.t.zc = zoneAt(e.t, 0);
      e.bx = rand(110, 400);
      e.wob = 0;
      e.ready = true;
      e.reset();
    };

    e.retry = function () { e.reset(); };

    e.cancelAim = function () { e.drag = false; };

    e.mouse = function (type, x, y) {
      var b = e.ball;
      var near = Math.hypot(x - b.x, y - b.y) <= 90;
      if (type === 'move') {
        e.hoverBall = near && e.phase === 'aim' && !lv.locked;
        e.zoneHover = Math.abs(x - e.t.zc) < e.t.zw && y > FLOOR - 70;
        if (e.drag) e.pos = { x: x, y: y };
      } else if (type === 'down') {
        if (e.phase === 'aim' && !lv.locked && near) {
          e.drag = true;
          e.pos = { x: x, y: y };
        }
      } else if (type === 'up') {
        if (!e.drag) return;
        e.drag = false;
        var px = b.x - x, py = b.y - y;
        var len = Math.hypot(px, py);
        if (len < 28) return;
        var l = Math.min(len, MAX_DRAG), v = l * K_DRAG;
        var vx = px / len * v, vy = py / len * v;
        if (vy > -20) {
          say('Тяни мяч назад и вниз, чтобы бросить вверх.', false, 2);
          return;
        }
        b.vx = vx;
        b.vy = vy;
        e.phase = 'flight';
        e.hint = null;
      }
    };

    e.useHint = function () {
      if (e.phase !== 'aim' || lv.locked) return false;
      var b = e.ball, ty = FLOOR - BALL_R;
      var degs = [55, 62, 48, 68, 42, 74];
      for (var i = 0; i < degs.length; i++) {
        var th = degs[i] * Math.PI / 180;
        var tx = e.t.zc, v = 0, valid = true;
        for (var it = 0; it < 4; it++) {
          var dx = tx - b.x, dy = b.y - ty;
          var den = 2 * Math.cos(th) * Math.cos(th) * (dx * Math.tan(th) - dy);
          if (den <= 0) { valid = false; break; }
          v = Math.sqrt(G_THROW * dx * dx / den);
          tx = zoneAt(e.t, e.zt + dx / (v * Math.cos(th)));
        }
        if (!valid || v > VMAX * 0.97) continue;
        var sim = simulatePath(b.x, b.y, v * Math.cos(th), -v * Math.sin(th), G_THROW, e.t.netTop, null);
        if (sim.hit) continue;
        e.hint = { pts: sim.pts, pull: v / K_DRAG, th: th };
        e.hintT = 3.5;
        return true;
      }
      say('Подсказка недоступна для этого задания.', false, 2);
      return false;
    };

    function land() {
      var b = e.ball, t = e.t, r, m = lv.def.mult;
      b.y = FLOOR - BALL_R;
      e.phase = 'done';
      if (b.x < NET_X - NET_W / 2) {
        r = { ok: false, penalty: 10 * m, msg: e.netTouched ? 'Задел сетку, мяч остался у тебя' : 'Мяч не долетел до сетки' };
      } else if (b.x > COURT_R) {
        r = { ok: false, penalty: 10 * m, msg: 'Аут! Мяч упал за линией' };
      } else if (Math.abs(b.x - t.zc) <= t.zw) {
        r = { ok: true, points: 100 * m, msg: 'В зоне! Отличный удар' };
      } else {
        r = { ok: false, points: 20 * m, penalty: 0, msg: 'Через сетку, но мимо зоны' };
      }
      r.x = b.x;
      r.y = FLOOR - 50;
      resolveAttempt(r);
      b.vx = 0;
      b.vy = 0;
    }

    function stepBall(sdt) {
      var t = e.t, b = e.ball, n = 2, h = sdt / n;
      for (var i = 0; i < n; i++) {
        b.vy += G_THROW * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.rot += b.vx * h / BALL_R;
        if (collideRect(b, NET_X - NET_W / 2, t.netTop, NET_W, FLOOR - t.netTop, 0.35)) {
          e.wob = 1;
          shake = Math.max(shake, 6);
          if (e.phase === 'flight') e.netTouched = true;
        }
        if (e.phase !== 'flight') break;
        if (b.y >= FLOOR - BALL_R) {
          land();
          break;
        }
        if (b.x > W + BALL_R || b.x < -BALL_R) {
          e.phase = 'done';
          resolveAttempt({
            ok: false, penalty: 10 * lv.def.mult, msg: 'Аут! Мяч улетел за пределы',
            x: W - 120, y: 200
          });
          break;
        }
      }
    }

    e.update = function (dt) {
      if (!e.ready) return;
      if (e.hintT > 0) {
        e.hintT -= dt;
        if (e.hintT <= 0) e.hint = null;
      }
      e.zt += dt;
      e.t.netTop = e.t.netBaseTop + Math.sin(e.zt * e.t.netOmega + e.t.netPhase) * e.t.netAmp;
      e.t.zc = zoneAt(e.t, e.zt);
      if (e.wob > 0) e.wob = Math.max(0, e.wob - dt * 2);
      if (e.phase === 'flight') {
        stepBall(dt * lv.speed);
        if (e.phase === 'flight') {
          e.trail.push({ x: e.ball.x, y: e.ball.y });
          if (e.trail.length > 12) e.trail.shift();
        }
      }
    };

    e.draw = function () {
      var t = e.t, b = e.ball;
      var pulse = 0.5 + 0.25 * Math.sin(tAnim * 5);
      ctx.fillStyle = 'rgba(255,216,77,' + (e.zoneHover ? 0.95 : pulse + 0.2) + ')';
      ctx.fillRect(t.zc - t.zw, FLOOR - 8, t.zw * 2, 14);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeRect(t.zc - t.zw, FLOOR - 8, t.zw * 2, 14);
      drawText('ЦЕЛЬ', t.zc, FLOOR - 16, 18, '#000', 'center');

      drawNet(t.netTop, e.wob);
      drawSlime(e.bx, FLOOR, '#ff7de9', NET_X, FLOOR - 150);
      drawTrail(e.trail);
      drawBall(b);

      var power = 0;
      if (e.drag && e.pos) {
        var dx = e.pos.x - b.x, dy = e.pos.y - b.y;
        var len = Math.hypot(dx, dy) || 1, l = Math.min(len, MAX_DRAG);
        var hx = b.x + dx / len * l, hy = b.y + dy / len * l;
        power = l / MAX_DRAG;
        ctx.strokeStyle = '#d46ad2';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(e.bx - 34, FLOOR - 40);
        ctx.lineTo(hx, hy);
        ctx.lineTo(e.bx + 34, FLOOR - 40);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hx, hy, 10, 0, TAU);
        ctx.fillStyle = '#ff3fa4';
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.stroke();
        arrow(b.x, b.y, b.x - dx / len * (40 + l * 0.5), b.y - dy / len * (40 + l * 0.5), '#ff3fa4', 4);
      }
      if (e.hint) {
        drawDots(e.hint.pts);
        var gx = b.x - Math.cos(e.hint.th) * e.hint.pull;
        var gy = b.y + Math.sin(e.hint.th) * e.hint.pull;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(gx, gy, 12, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        drawText('тяни сюда', gx, gy + 32, 18, '#000', 'center');
      }
      drawPowerBar(power, e.hint ? e.hint.pull / MAX_DRAG : null, 'Сила ' + Math.round(power * 100) + '%');
    };

    return e;
  }

  /*  движок: отбей мяч и дуэль  */
  function createRally(duel) {
    var e = {
      ready: false, slimes: [], balls: [], phase: 'idle', timer: 0,
      server: 0, points: [0, 0], plans: [], nextIdx: 0, launchTimer: 0,
      waveN: 1, netWob: 0
    };

    function mk(side, color, ctrl) {
      return { side: side, color: color, ctrl: ctrl, x: side === 0 ? 240 : 720, cy: FLOOR, vx: 0, vy: 0 };
    }
    function down(list) {
      for (var i = 0; i < list.length; i++) if (keys[list[i]]) return true;
      return false;
    }

    if (duel) {
      e.slimes = [
        mk(0, '#ff7de9', { left: ['KeyA'], right: ['KeyD'], jump: ['KeyW'] }),
        mk(1, '#6ecbff', { left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ArrowUp'] })
      ];
    } else {
      e.slimes = [
        mk(0, '#ff7de9', { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], jump: ['KeyW', 'ArrowUp', 'Space'] })
      ];
    }

    function makePlan() {
      var idx = lv.taskIndex, x0 = W - 30, y0 = 0;
      for (var k = 0; k < 40; k++) {
        y0 = rand(120, 230);
        var xt = rand(120, 440);
        var T = rand(0.95, 1.35) / (1 + 0.07 * idx);
        var vx = (xt - x0) / T;
        var vy = ((FLOOR - BALL_R) - y0 - 0.5 * G_RALLY * T * T) / T;
        var tn = (x0 - NET_X) / (-vx);
        var yn = y0 + vy * tn + 0.5 * G_RALLY * tn * tn;
        if (yn < NET_TOP - BALL_R - 14) {
          return { x0: x0, y0: y0, vx: vx, vy: vy };
        }
      }
      var T2 = 1.3, xt2 = 250;
      y0 = 150;
      return { x0: x0, y0: y0, vx: (xt2 - x0) / T2, vy: ((FLOOR - BALL_R) - y0 - 0.5 * G_RALLY * T2 * T2) / T2 };
    }

    function newBall(x, y, vx, vy) {
      return {
        x: x, y: y, vx: vx, vy: vy, rot: 0, trail: [], age: 0,
        touched: false, lastTouch: -1, done: false, ok: false, msg: ''
      };
    }

    function allDone() {
      for (var i = 0; i < e.balls.length; i++) {
        if (!e.balls[i].done) return false;
      }
      return true;
    }

    e.startServe = function () {
      e.balls = [];
      e.nextIdx = 0;
      for (var i = 0; i < e.slimes.length; i++) {
        var s = e.slimes[i];
        s.x = s.side === 0 ? 240 : 720;
        s.cy = FLOOR;
        s.vx = 0;
        s.vy = 0;
      }
      if (duel) {
        e.balls = [newBall(e.server === 0 ? 240 : 720, 150, 0, 0)];
        e.timer = 1.3;
      } else {
        e.waveN = DIFF.balls;
        e.plans = [];
        for (var k = 0; k < e.waveN; k++) e.plans.push(makePlan());
        e.timer = 1.1;
      }
      e.phase = 'ready';
    };

    e.newTask = function () {
      e.ready = true;
      if (duel) e.server = Math.random() < 0.5 ? 0 : 1;
      e.startServe();
    };
    e.retry = function () { e.startServe(); };
    e.cancelAim = function () { /* нечего отменять */ };

    function hitSlime(s, b) {
      var dx = b.x - s.x, dy = b.y - s.cy;
      var d = Math.sqrt(dx * dx + dy * dy), m = SLIME_R + BALL_R;
      if (d >= m || d < 0.001 || dy > 8) return;
      var nx = dx / d, ny = dy / d;
      b.x = s.x + nx * m;
      b.y = s.cy + ny * m;
      var rx = b.vx - s.vx, ry = b.vy - s.vy;
      var vn = rx * nx + ry * ny;
      if (vn < 0) {
        rx -= 1.9 * vn * nx;
        ry -= 1.9 * vn * ny;
        b.vx = rx + s.vx;
        b.vy = ry + s.vy;
        burst(b.x, b.y, 6, ['#fff', '#ffd84d']);
      }
      if (Math.abs(nx) < 0.04) b.vx += rand(-30, 30);
      b.touched = true;
      b.lastTouch = s.side;
    }

    function step(h) {
      for (var j = 0; j < e.balls.length; j++) {
        var b = e.balls[j];
        if (b.done) continue;
        b.vy += G_RALLY * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.rot += b.vx * h / BALL_R;
        if (collideRect(b, NET_X - NET_W / 2, NET_TOP, NET_W, FLOOR - NET_TOP, 0.7)) {
          e.netWob = 1;
        }
        for (var i = 0; i < e.slimes.length; i++) hitSlime(e.slimes[i], b);
        var sp = Math.hypot(b.vx, b.vy);
        if (sp > MAX_BALL_SPEED) {
          b.vx *= MAX_BALL_SPEED / sp;
          b.vy *= MAX_BALL_SPEED / sp;
        }
      }
    }

    function land(b, out, timeout) {
      b.done = true;
      b.vx = 0;
      b.vy = 0;
      var x = clamp(b.x, 60, W - 60);
      if (!duel) {
        if (timeout) { b.ok = false; b.msg = 'Слишком долго, подача сгорела'; }
        else if (out) { b.ok = false; b.msg = b.touched ? 'Аут! Мяч упал за линией' : 'Мяч улетел за пределы'; }
        else if (!b.touched) { b.ok = false; b.msg = 'Мяч не отбит'; }
        else if (b.x >= NET_X) { b.ok = true; b.msg = 'Отбито! Мяч на чужой половине'; }
        else { b.ok = false; b.msg = 'Мяч не перелетел сетку'; }
        if (e.waveN > 1) popup(b.ok ? 'Отбит' : 'Мимо', x, FLOOR - 90, b.ok);
        return;
      }
      e.phase = 'over';
      var loser = out ? (b.lastTouch >= 0 ? b.lastTouch : e.server) : (b.x < NET_X ? 0 : 1);
      var winner = 1 - loser;
      var names = [session.name, session.name2];
      e.points[winner]++;
      say(names[winner] + ' забивает!' + (out ? ' (аут)' : ''), true, 1.4);
      burst(x, FLOOR - 40, 30, winner === 0 ? ['#ff7de9', '#fff'] : ['#6ecbff', '#fff']);
      popup('+1', x, FLOOR - 60, true);
      lv.speed = Math.min(1.7, 1 + 0.06 * (e.points[0] + e.points[1]));
      e.server = winner;
      if (e.points[winner] >= DUEL_POINTS) {
        endDuel('score');
        return;
      }
      e.timer = 1.4;
    }

    function resolveWave() {
      e.phase = 'over';
      var n = e.waveN, m = lv.def.mult, okN = 0, first = null, i;
      for (i = 0; i < e.balls.length; i++) {
        if (e.balls[i].ok) okN++;
        else if (!first) first = e.balls[i];
      }
      var lastBall = e.balls[e.balls.length - 1];
      var r;
      if (okN === n) {
        r = { ok: true, points: 100 * m * n, msg: n > 1 ? 'Все мячи отбиты!' : lastBall.msg };
      } else {
        r = {
          ok: false, points: okN * 50 * m, penalty: 10 * m,
          msg: n > 1 ? 'Отбито ' + okN + ' из ' + n + ': ' + first.msg : first.msg
        };
      }
      r.x = clamp(lastBall.x, 60, W - 60);
      r.y = FLOOR - 50;
      resolveAttempt(r);
    }

    function check(b) {
      if (b.done) return;
      if (b.x < -BALL_R * 2 || b.x > W + BALL_R * 2) {
        land(b, true, false);
        return;
      }
      if (b.y >= FLOOR - BALL_R) {
        b.y = FLOOR - BALL_R;
        land(b, b.x < COURT_L || b.x > COURT_R, false);
      }
    }

    e.update = function (dt) {
      if (!e.ready) return;
      var sdt = dt * lv.speed, i, j;
      for (i = 0; i < e.slimes.length; i++) {
        var s = e.slimes[i];
        var dir = (down(s.ctrl.right) ? 1 : 0) - (down(s.ctrl.left) ? 1 : 0);
        s.vx = dir * MOVE;
        var lo = s.side === 0 ? SLIME_R : NET_X + NET_W / 2 + SLIME_R;
        var hi = s.side === 0 ? NET_X - NET_W / 2 - SLIME_R : W - SLIME_R;
        s.x = clamp(s.x + s.vx * sdt, lo, hi);
        if (s.cy >= FLOOR && down(s.ctrl.jump)) s.vy = -JUMP;
        s.vy += G_SLIME * sdt;
        s.cy += s.vy * sdt;
        if (s.cy >= FLOOR) {
          s.cy = FLOOR;
          s.vy = 0;
        }
      }
      if (e.netWob > 0) e.netWob = Math.max(0, e.netWob - dt * 2);

      if (e.phase === 'ready') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.phase = 'live';
          e.launchTimer = 0;
        }
      } else if (e.phase === 'live') {
        // пушка стреляет по очереди
        if (!duel && e.nextIdx < e.waveN) {
          e.launchTimer -= dt;
          if (e.launchTimer <= 0) {
            var p = e.plans[e.nextIdx];
            e.balls.push(newBall(p.x0, p.y0, p.vx, p.vy));
            e.nextIdx++;
            e.launchTimer = rand(1.0, 1.5);
            burst(p.x0 - 30, p.y0, 8, ['#fff', '#ffd84d']);
          }
        }
        var n = 3, h = sdt / n;
        for (i = 0; i < n && e.phase === 'live'; i++) {
          step(h);
          for (j = 0; j < e.balls.length; j++) check(e.balls[j]);
        }
        if (e.phase === 'live') {
          for (j = 0; j < e.balls.length; j++) {
            var b = e.balls[j];
            if (b.done) continue;
            b.age += dt;
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 12) b.trail.shift();
            if (!duel && b.age > 14) land(b, false, true);
          }
          if (!duel && e.nextIdx >= e.waveN && allDone()) resolveWave();
        }
      } else if (e.phase === 'over' && duel) {
        e.timer -= dt;
        if (e.timer <= 0 && G.state === 'play') e.startServe();
      }
    };

    e.draw = function () {
      var i, j;
      drawNet(NET_TOP, e.netWob);
      if (!duel && e.plans.length) {
        var p = e.plans[Math.min(e.nextIdx, e.plans.length - 1)];
        var a = Math.atan2(p.vy, p.vx);
        ctx.fillStyle = '#777';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        ctx.fillRect(W - 38, p.y0, 16, FLOOR - p.y0);
        ctx.save();
        ctx.translate(W - 30, p.y0);
        ctx.rotate(a);
        ctx.fillStyle = '#555';
        ctx.fillRect(0, -12, 56, 24);
        ctx.strokeRect(0, -12, 56, 24);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(W - 30, p.y0, 24, 0, TAU);
        ctx.fillStyle = '#777';
        ctx.fill();
        ctx.stroke();
      }
      var focus = null;
      for (j = 0; j < e.balls.length; j++) {
        if (!e.balls[j].done) { focus = e.balls[j]; break; }
      }
      if (!focus && e.balls.length) focus = e.balls[0];
      for (i = 0; i < e.slimes.length; i++) {
        var s = e.slimes[i];
        drawSlime(s.x, s.cy, s.color,
          focus ? focus.x : (s.side === 0 ? W : 0),
          focus ? focus.y : s.cy - 100);
      }
      for (j = 0; j < e.balls.length; j++) {
        var b = e.balls[j];
        drawTrail(b.trail);
        var bob = (duel && e.phase === 'ready') ? Math.sin(tAnim * 6) * 4 : 0;
        drawBall({ x: b.x, y: b.y + bob, rot: b.rot });
      }
      if (e.phase === 'ready') {
        var label = duel
          ? 'Подача: ' + [session.name, session.name2][e.server]
          : (e.waveN > 1 ? 'Приготовься! Мячей: ' + e.waveN : 'Приготовься!');
        drawText(label, W / 2, 120, 34, '#000', 'center');
      }
    };

    return e;
  }

  /*  HUD  */
  function updateHud() {
    if (!lv) return;
    setText('hudPlayer', DUEL ? session.name + ' и ' + session.name2 : session.name + ' · ' + DIFF.name);
    if (DUEL) {
      setText('hudLevel', 'Дуэль до ' + DUEL_POINTS);
      setText('lblTask', 'Подаёт');
      setText('hudTask', [session.name, session.name2][engine.server]);
      setText('lblTries', 'Играем до');
      setText('hudTries', DUEL_POINTS + ' очков');
      setText('lblScore', 'Счёт');
      setText('hudScore', engine.points[0] + ' : ' + engine.points[1]);
    } else {
      setText('hudLevel', (lv.index + 1) + ' / ' + LEVELS.length + ' ' + lv.def.title);
      setText('lblTask', 'Задание (нужно ' + lv.need + ')');
      setText('hudTask', Math.min(lv.taskIndex + 1, lv.tasksTotal) + ' / ' + lv.tasksTotal);
      setText('lblTries', 'Попытка');
      setText('hudTries', Math.min(lv.tries + 1, lv.maxTries) + ' / ' + lv.maxTries);
      setText('lblScore', 'Очки');
      setText('hudScore', Math.max(0, G.total + lv.score));
    }
    setText('hudTime', Math.ceil(lv.timeLeft) + ' с');
    setText('hudSpeed', '×' + lv.speed.toFixed(2));
    document.getElementById('hudTime').classList.toggle('danger', lv.timeLeft <= 10 && G.state === 'play');
  }

  /*  оверлеи  */
  var overlayShownAt = 0;

  function hideOverlay() {
    overlay.hidden = true;
    overlay.innerHTML = '';
  }

  function showOverlay(opts) {
    overlay.innerHTML = '';
    var box = document.createElement('div');
    box.className = 'overlayBox';
    var h = document.createElement('h2');
    h.textContent = opts.title;
    box.appendChild(h);
    (opts.lines || []).forEach(function (line) {
      var p = document.createElement('p');
      p.textContent = line;
      box.appendChild(p);
    });
    if (opts.table) {
      var tbl = document.createElement('table');
      tbl.className = 'plainTable';
      if (opts.table.head) {
        var trh = document.createElement('tr');
        opts.table.head.forEach(function (c) {
          var th = document.createElement('th');
          th.textContent = c;
          trh.appendChild(th);
        });
        tbl.appendChild(trh);
      }
      opts.table.rows.forEach(function (row) {
        var tr = document.createElement('tr');
        row.forEach(function (c) {
          var td = document.createElement('td');
          td.textContent = c;
          tr.appendChild(td);
        });
        tbl.appendChild(tr);
      });
      box.appendChild(tbl);
    }
    var row = document.createElement('div');
    row.className = 'btnRow';
    var primary = null;
    opts.buttons.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn' + (b.primary ? ' primary' : '');
      btn.textContent = b.text;
      btn.addEventListener('click', function () {
        if (performance.now() - overlayShownAt < 700) return;
        b.onClick();
      });
      row.appendChild(btn);
      if (b.primary) primary = btn;
    });
    box.appendChild(row);
    overlay.appendChild(box);
    overlay.hidden = false;
    overlayShownAt = performance.now();
    if (primary) primary.focus();
  }

  /*  жизненный цикл  */
  function beginPlay() {
    hideOverlay();
    G.state = 'play';
    engine.newTask();
    updateHud();
  }

  function startLevel(i) {
    hideOverlay();
    var def = LEVELS[i];
    var total = randInt(3, 5) + DIFF.extraTasks;
    var tries = Math.max(1, def.maxTries - DIFF.triesMinus);
    var limit = Math.round(def.time * DIFF.timeMult);
    lv = {
      def: def, index: i, tasksTotal: total, need: Math.ceil(total * 0.6),
      taskIndex: 0, successes: 0, score: 0, tries: 0, maxTries: tries,
      timeLeft: limit, speed: def.speed, locked: false, retryTimer: 0, nextTimer: 0
    };
    engine = def.kind === 'basket' ? createBasket() : (def.kind === 'net' ? createNetShot() : createRally(false));
    particles.length = 0;
    banner.t = 0;
    btnHint.hidden = def.kind === 'defend';
    btnHint.textContent = 'Подсказка (−' + (HINT_COST * def.mult) + ')';
    btnFinish.textContent = 'Завершить уровень';
    hintText.textContent = def.controls;
    G.state = 'intro';
    updateHud();
    showOverlay({
      title: 'Уровень ' + (i + 1) + ': ' + def.title,
      lines: [
        def.text,
        'Сложность: ' + DIFF.name + '. ' + DIFF.notes[def.kind],
        'Заданий: ' + total + ', для зачёта нужно выполнить: ' + lv.need + '. Попыток на задание: ' + tries + '.',
        'Время: ' + limit + ' с. Скорость игры ×' + def.speed.toFixed(1) + '. Очки за успех ×' + def.mult + '.',
        def.controls
      ],
      buttons: [{ text: 'Начать уровень', primary: true, onClick: beginPlay }]
    });
  }

  function startDuel() {
    hideOverlay();
    lv = {
      def: { title: 'Дуэль', mult: 1, speed: 1, time: DUEL_TIME },
      index: 0, tasksTotal: 1, need: 0, taskIndex: 0, successes: 0, score: 0, tries: 0, maxTries: 1,
      timeLeft: DUEL_TIME, speed: 1, locked: false, retryTimer: 0, nextTimer: 0
    };
    engine = createRally(true);
    btnHint.hidden = true;
    btnFinish.textContent = 'Завершить матч';
    var ctl = 'Игрок 1 (' + session.name + '): A / D — бег, W — прыжок. Игрок 2 (' + session.name2 + '): ← / → — бег, ↑ — прыжок.';
    hintText.textContent = ctl;
    G.state = 'intro';
    updateHud();
    showOverlay({
      title: 'Дуэль',
      lines: [
        'Мяч, упавший на твоей половине или улетевший в аут после твоего касания, приносит очко сопернику.',
        'Матч идёт до ' + DUEL_POINTS + ' очков или ' + DUEL_TIME + ' секунд. С каждым розыгрышем игра ускоряется.',
        ctl
      ],
      buttons: [{ text: 'Начать матч', primary: true, onClick: beginPlay }]
    });
  }

  function endLevel(reason) {
    if (G.state === 'between') return;
    G.state = 'between';
    lv.locked = true;
    if (engine.cancelAim) engine.cancelAim();
    var passed = lv.successes >= lv.need;
    var bonus = passed ? Math.round(lv.timeLeft) * lv.def.mult : 0;
    var raw = lv.score;
    var levelScore = Math.max(0, raw + bonus);
    lv.score = 0;
    G.levelScores.push(levelScore);
    G.total += levelScore;
    if (passed) G.passed++;
    updateHud();

    var why = {
      done: 'Все задания выполнены.',
      time: 'Время вышло.',
      manual: 'Уровень завершён досрочно.',
      hopeless: 'Оставшихся заданий уже не хватит для зачёта.'
    }[reason];
    var last = lv.index === LEVELS.length - 1;
    var title = passed ? (last ? 'Игра пройдена!' : 'Уровень пройден!') : 'Уровень не пройден';
    var buttons;
    if (passed && !last) {
      buttons = [{ text: 'Следующий уровень', primary: true, onClick: function () { startLevel(lv.index + 1); } }];
    } else if (passed) {
      buttons = [{ text: 'Открыть рейтинг', primary: true, onClick: function () { finishSolo(true); } }];
    } else {
      buttons = [{ text: 'Игра окончена: к рейтингу', primary: true, onClick: function () { finishSolo(false); } }];
    }
    showOverlay({
      title: title,
      lines: [why],
      table: {
        head: null,
        rows: [
          ['Выполнено заданий', lv.successes + ' из ' + lv.tasksTotal + ' (нужно ' + lv.need + ')'],
          ['Очки за задания и штрафы', raw],
          ['Бонус за оставшееся время', bonus],
          ['Очки за уровень', levelScore],
          ['Всего очков', G.total]
        ]
      },
      buttons: buttons
    });
  }

  function endDuel(reason) {
    if (G.state === 'between') return;
    G.state = 'between';
    lv.locked = true;
    var p = engine.points;
    var names = [session.name, session.name2];
    var winner = p[0] > p[1] ? 0 : (p[1] > p[0] ? 1 : -1);
    var scores = [p[0] * 100 + (winner === 0 ? 300 : 0), p[1] * 100 + (winner === 1 ? 300 : 0)];
    G.duel = { winner: winner, p: p.slice(), scores: scores };
    updateHud();
    var why = { score: 'Набрано ' + DUEL_POINTS + ' очков.', time: 'Время вышло.', manual: 'Матч завершён досрочно.' }[reason];
    showOverlay({
      title: winner < 0 ? 'Ничья' : 'Победил ' + names[winner],
      lines: [why],
      table: {
        head: ['Игрок', 'Мячей', 'Очки'],
        rows: [[names[0], p[0], scores[0]], [names[1], p[1], scores[1]]]
      },
      buttons: [{ text: 'Открыть рейтинг', primary: true, onClick: finishDuel }]
    });
  }

  function seconds() {
    return Math.round((Date.now() - G.startedAt) / 1000);
  }

  function finishSolo(win) {
    if (G.saved) return;
    G.saved = true;
    var entry = {
      name: session.name, mode: 'solo', diff: diffKey, score: G.total, levels: G.passed, win: win,
      seconds: seconds(), date: new Date().toISOString(), levelScores: G.levelScores
    };
    VBStorage.go('rating.html', { session: session, last: { mode: 'solo', entries: [entry] } });
  }

  function finishDuel() {
    if (G.saved) return;
    G.saved = true;
    var d = G.duel, names = [session.name, session.name2], date = new Date().toISOString();
    var entries = [0, 1].map(function (i) {
      return {
        name: names[i], mode: 'duel', score: d.scores[i], points: d.p[i], against: d.p[1 - i],
        win: d.winner === i, draw: d.winner < 0, seconds: seconds(), date: date
      };
    });
    VBStorage.go('rating.html', { session: session, last: { mode: 'duel', entries: entries } });
  }

  function timeUp() {
    lv.timeLeft = 0;
    if (DUEL) endDuel('time');
    else endLevel('time');
  }

  function pause() {
    if (G.state !== 'play') return;
    G.state = 'pause';
    if (engine.cancelAim) engine.cancelAim();
    showOverlay({
      title: 'Пауза',
      lines: ['Игра остановлена, время не идёт.'],
      buttons: [{ text: 'Продолжить', primary: true, onClick: resume }]
    });
  }

  function resume() {
    if (G.state !== 'pause') return;
    hideOverlay();
    G.state = 'play';
  }

  function togglePause() {
    if (G.state === 'play') pause();
    else if (G.state === 'pause') resume();
  }

  function useHint() {
    if (G.state !== 'play' || !engine || !engine.useHint || lv.locked) return;
    if (engine.useHint()) {
      var cost = HINT_COST * lv.def.mult;
      addScore(-cost, W / 2, 130);
    }
  }

  function finishManually() {
    if (G.state !== 'play') return;
    pause();
    var text = DUEL
      ? 'Завершить матч досрочно? Результат будет посчитан по текущему счёту.'
      : 'Завершить уровень досрочно? Он засчитается, только если уже выполнено нужное число заданий.';
    if (window.confirm(text)) {
      hideOverlay();
      G.state = 'play';
      if (DUEL) endDuel('manual');
      else endLevel('manual');
    } else {
      resume();
    }
  }

  /*  цикл  */
  function update(dt) {
    var i;
    tAnim += dt;
    for (i = 0; i < clouds.length; i++) {
      clouds[i].x += clouds[i].v * dt;
      if (clouds[i].x > W + 100) clouds[i].x = -100;
    }
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.vy += 600 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (shake > 0) shake = Math.max(0, shake - 30 * dt);
    if (banner.t > 0) banner.t -= dt;

    if (G.state !== 'play') {
      updateHud();
      return;
    }
    lv.timeLeft -= dt;
    if (lv.timeLeft <= 0) {
      timeUp();
      return;
    }
    engine.update(dt);
    if (G.state !== 'play') {
      updateHud();
      return;
    }
    if (lv.retryTimer > 0) {
      lv.retryTimer -= dt;
      if (lv.retryTimer <= 0) {
        lv.locked = false;
        engine.retry();
      }
    }
    if (lv.nextTimer > 0) {
      lv.nextTimer -= dt;
      if (lv.nextTimer <= 0) advanceTask();
    }
    updateHud();
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    drawBackground();
    if (engine && engine.ready) engine.draw();
    drawParticles();
    drawBanner();
    ctx.restore();
  }

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.035, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  /*  события  */
  var GAME_KEYS = {
    Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, KeyW: 1, KeyA: 1, KeyD: 1
  };

  window.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (G.state === 'play' && GAME_KEYS[ev.code]) ev.preventDefault();
    keys[ev.code] = true;
    if (ev.repeat) return;
    if (ev.code === 'KeyP' || ev.code === 'Escape') {
      togglePause();
      return;
    }
    if (G.state !== 'play') return;
    if (ev.code === 'KeyH') {
      useHint();
      return;
    }
    if (engine && engine.keydown) engine.keydown(ev.code);
  });

  window.addEventListener('keyup', function (ev) {
    keys[ev.code] = false;
    if (G.state === 'play' && GAME_KEYS[ev.code]) ev.preventDefault();
    if (G.state === 'play' && engine && engine.keyup) engine.keyup(ev.code);
  });

  window.addEventListener('blur', function () {
    keys = {};
    pause();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pause();
  });

  function canvasPos(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height };
  }

  canvas.addEventListener('mousedown', function (ev) {
    if (G.state !== 'play' || ev.button !== 0 || !engine || !engine.mouse) return;
    var p = canvasPos(ev);
    engine.mouse('down', p.x, p.y);
  });

  window.addEventListener('mousemove', function (ev) {
    if (G.state !== 'play' || !engine || !engine.mouse) return;
    var p = canvasPos(ev);
    engine.mouse('move', p.x, p.y);
    canvas.style.cursor = engine.drag ? 'grabbing' : (engine.hoverBall ? 'grab' : 'default');
  });

  window.addEventListener('mouseup', function (ev) {
    if (G.state !== 'play' || ev.button !== 0 || !engine || !engine.mouse) return;
    var p = canvasPos(ev);
    engine.mouse('up', p.x, p.y);
  });

  canvas.addEventListener('contextmenu', function (ev) {
    ev.preventDefault();
    if (engine && engine.cancelAim) engine.cancelAim();
  });

  canvas.addEventListener('dblclick', function (ev) {
    ev.preventDefault();
    useHint();
  });

  btnHint.addEventListener('click', function () {
    btnHint.blur();
    useHint();
  });
  btnPause.addEventListener('click', function () {
    btnPause.blur();
    togglePause();
  });
  btnFinish.addEventListener('click', function () {
    btnFinish.blur();
    finishManually();
  });


  if (DUEL) startDuel();
  else startLevel(Math.max(0, Math.min(LEVELS.length - 1, (Number(session.level) || 1) - 1)));
  requestAnimationFrame(frame);
})();
