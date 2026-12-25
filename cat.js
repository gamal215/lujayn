/* kitty.js — the house cat. One file, drop it on any page:
   <script src="cat.js" defer></script>
   Options on the tag: data-size="64" data-color="#050505" data-eye="#FFD600" data-offset="38"
   Black sticker cat, yellow eyes. Follows the pointer with a lag, sits when you stop,
   sleeps if you leave it alone, and runs after anything you drag. No assets, no deps. */
(function () {
  if (window.__kitty) return;
  var tag = document.currentScript || (function () { var s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
  var d = (tag && tag.dataset) || {};
  var SIZE = Math.max(32, Math.min(160, +(d.size || 68)));
  var COL = d.color || '#050505';
  var EYE = d.eye || '#FFD600';
  var OFFSET = +(d.offset || SIZE * 0.56);
  var Z = 2147482000;
  var reduce = false;
  try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  /* desktop only: a cat chasing a finger on a phone is a nuisance, so it never mounts there */
  function enabled() {
    if (d.force === '1') return true;
    try {
      if (!matchMedia('(pointer: fine)').matches) return false;
      if (innerWidth < 768) return false;
    } catch (e) { return false; }
    return true;
  }
  if (!enabled()) { window.__kitty = { el: null, disabled: true, enabled: enabled }; return; }

  var cv = document.createElement('canvas');
  var ctx = cv.getContext('2d');
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var W = SIZE, H = SIZE;
  cv.width = W * DPR; cv.height = H * DPR;
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;left:0;top:0;width:' + W + 'px;height:' + H + 'px;pointer-events:none;z-index:' + Z +
    ';transform:translate3d(-999px,-999px,0);will-change:transform;opacity:0;transition:opacity .4s ease';
  ctx.scale(DPR, DPR);
  function mount() { if (!cv.parentNode) document.body.appendChild(cv); }
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);

  var mx = innerWidth * 0.62, my = innerHeight * 0.62;
  var x = mx - OFFSET, y = my, vx = 0, vy = 0;
  var face = 1, t = 0, lastMove = performance.now(), mode = 'idle';
  var hop = 0, blink = 0, nextBlink = 1500 + Math.random() * 2500, zz = 0;
  var dragEl = null, pointerDown = false, downX = 0, downY = 0;

  function pt(e) {
    if (e.touches && e.touches[0]) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }
  function onMove(e) {
    var p = pt(e); if (!p) return;
    mx = p.x; my = p.y;
    lastMove = performance.now();
    if (pointerDown && dragEl) {
      var dx = p.x - downX, dy = p.y - downY;
      if (dx * dx + dy * dy > 400) { /* pointer drag in progress */ }
    }
  }
  function isDraggable(el) {
    while (el && el !== document.body) {
      if (el.getAttribute && (el.getAttribute('draggable') === 'true' ||
          (el.className && typeof el.className === 'string' && /(^|\s)(drag|draggable|is-dragging)/.test(el.className)))) return el;
      el = el.parentElement;
    }
    return null;
  }
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', function (e) {
    pointerDown = true; var p = pt(e); if (p) { downX = p.x; downY = p.y; mx = p.x; my = p.y; }
    dragEl = isDraggable(e.target);
    lastMove = performance.now();
    hop = 1;
  }, { passive: true });
  addEventListener('pointerup', function () { pointerDown = false; dragEl = null; }, { passive: true });
  addEventListener('pointercancel', function () { pointerDown = false; dragEl = null; }, { passive: true });
  addEventListener('dragstart', function (e) { dragEl = e.target; pointerDown = true; }, true);
  addEventListener('dragend', function () { dragEl = null; pointerDown = false; }, true);
  addEventListener('scroll', function () { lastMove = performance.now(); }, { passive: true });

  function target() {
    if (dragEl && dragEl.getBoundingClientRect) {
      var r = dragEl.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    }
    return { x: mx, y: my };
  }

  function step(now) {
    var dt = Math.min(2.5, (now - (step.last || now)) / 16.67) || 1;
    step.last = now;
    t += dt * 0.09;
    var tp = target();
    var dx = tp.x - x, dy = tp.y - y;
    var dist = Math.hypot(dx, dy);
    var idle = now - lastMove;
    var sleeping = idle > 7000 && !dragEl;

    var want = 0;
    if (dragEl) want = 6.4; else if (dist > 260) want = 4.6; else if (dist > OFFSET + 12) want = 2.5;
    if (reduce) want = Math.min(want, 2.2);
    var damp = sleeping ? 0.06 : 0.16;
    vx += (dx / (dist || 1) * want - vx) * damp * dt;
    vy += (dy / (dist || 1) * want - vy) * damp * dt;
    x += vx * dt; y += vy * dt;
    if (Math.abs(dx) > 6) face = dx > 0 ? 1 : -1;

    mode = dragEl ? 'chase' : (sleeping ? 'sleep' : (want > 4 ? 'run' : (want > 0.6 ? 'walk' : 'sit')));
    if (mode === 'sleep') zz += dt * 0.02; else zz = 0;
    hop = Math.max(0, hop - dt * 0.09);

    if (now > nextBlink) { blink = 1; nextBlink = now + 1800 + Math.random() * 3200; }
    blink = Math.max(0, blink - dt * 0.11);

    cv.style.transform = 'translate3d(' + (x - W * 0.5) + 'px,' + (y - H * 0.72) + 'px,0)';
    cv.style.opacity = '1';
    draw(sleeping);
    requestAnimationFrame(step);
  }

  function draw(sleeping) {
    ctx.clearRect(0, 0, W, H);
    var s = W / 68, cx = W * 0.5, cy = H * 0.66;
    var walk = mode === 'walk' || mode === 'run' || mode === 'chase';
    var speed = mode === 'chase' ? 2.4 : mode === 'run' ? 1.8 : 1.1;
    var bob = walk ? Math.sin(t * 6 * speed) * 1.2 * s : Math.sin(t * 1.4) * 0.5 * s;
    var lift = -hop * 7 * s;
    ctx.save();
    ctx.translate(cx, cy + bob + lift);
    ctx.scale(face, 1);

    /* shadow */
    ctx.fillStyle = 'rgba(0,0,0,.16)';
    ctx.beginPath(); ctx.ellipse(0, 22 * s - lift * 0.5, 20 * s, 4.4 * s, 0, 0, 6.3); ctx.fill();

    /* tail */
    var tw = Math.sin(t * (walk ? 7 : 2.2)) * (walk ? 0.55 : 0.3);
    ctx.strokeStyle = COL; ctx.lineWidth = 5.2 * s; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11 * s, 12 * s);
    ctx.quadraticCurveTo(-24 * s, 10 * s + tw * 6 * s, -21 * s, -4 * s + tw * 9 * s);
    ctx.stroke();

    /* legs */
    ctx.lineWidth = 4.6 * s;
    ctx.beginPath();
    var swing = walk ? Math.sin(t * 6 * speed) * 3.2 * s : 0;
    ctx.moveTo(-6 * s, 12 * s); ctx.lineTo(-7 * s - swing, 20 * s);
    ctx.moveTo(6 * s, 12 * s); ctx.lineTo(7 * s + swing, 20 * s);
    ctx.stroke();

    /* body */
    ctx.fillStyle = COL;
    ctx.beginPath();
    ctx.moveTo(-12 * s, 13 * s);
    ctx.bezierCurveTo(-16 * s, 2 * s, -11 * s, -7 * s, -2 * s, -7 * s);
    ctx.lineTo(8 * s, -7 * s);
    ctx.bezierCurveTo(15 * s, -7 * s, 17 * s, 3 * s, 13 * s, 13 * s);
    ctx.closePath(); ctx.fill();

    /* head */
    var hy = sleeping ? 2 * s : -13 * s;
    ctx.beginPath(); ctx.arc(0, hy, 9.4 * s, 0, 6.3); ctx.fill();
    /* ears */
    ctx.beginPath();
    ctx.moveTo(-8.4 * s, hy - 5.4 * s); ctx.lineTo(-6.6 * s, hy - 14 * s); ctx.lineTo(-1.4 * s, hy - 8.2 * s); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(1.6 * s, hy - 8.4 * s); ctx.lineTo(7.2 * s, hy - 13.6 * s); ctx.lineTo(8.6 * s, hy - 5.2 * s); ctx.closePath(); ctx.fill();

    /* eyes */
    var ex = 3.5 * s, ey = hy - 0.6 * s;
    if (sleeping) {
      ctx.strokeStyle = EYE; ctx.lineWidth = 1.5 * s;
      ctx.beginPath(); ctx.moveTo(-ex - 2 * s, ey); ctx.lineTo(-ex + 2 * s, ey);
      ctx.moveTo(ex - 2 * s, ey); ctx.lineTo(ex + 2 * s, ey); ctx.stroke();
    } else {
      var open = blink > 0.45 ? 0.18 : 1;
      ctx.fillStyle = EYE;
      ctx.beginPath(); ctx.ellipse(-ex, ey, 2.5 * s, 3.2 * s * open, 0, 0, 6.3); ctx.fill();
      ctx.beginPath(); ctx.ellipse(ex, ey, 2.5 * s, 3.2 * s * open, 0, 0, 6.3); ctx.fill();
      if (open > 0.5) {
        ctx.fillStyle = '#08080A';
        var px = Math.max(-1, Math.min(1, (mx - x) / 220)) * 0.9 * s;
        var py = Math.max(-1, Math.min(1, (my - y) / 220)) * 0.9 * s;
        ctx.beginPath(); ctx.ellipse(-ex + px, ey + py, 0.95 * s, 2.1 * s, 0, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.ellipse(ex + px, ey + py, 0.95 * s, 2.1 * s, 0, 0, 6.3); ctx.fill();
      }
    }

    /* whiskers */
    ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 0.7 * s;
    ctx.beginPath();
    ctx.moveTo(4 * s, hy + 3 * s); ctx.lineTo(12 * s, hy + 1.6 * s);
    ctx.moveTo(4 * s, hy + 4.4 * s); ctx.lineTo(12 * s, hy + 4.6 * s);
    ctx.stroke();
    ctx.restore();

    /* z's while asleep */
    if (sleeping) {
      for (var i = 0; i < 3; i++) {
        var p = ((zz + i * 0.33) % 1);
        ctx.globalAlpha = Math.max(0, 0.55 - p * 0.55);
        ctx.fillStyle = EYE;
        ctx.font = '700 ' + (7 + p * 5) * (W / 68) + 'px Tahoma,sans-serif';
        ctx.fillText('z', cx + (10 + p * 14) * (W / 68), cy - (14 + p * 22) * (W / 68));
      }
      ctx.globalAlpha = 1;
    }
  }
  addEventListener('resize', function () { cv.style.display = enabled() ? '' : 'none'; }, { passive: true });
  requestAnimationFrame(step);
  window.__kitty = { el: cv, version: '1.1', enabled: enabled };
})();
