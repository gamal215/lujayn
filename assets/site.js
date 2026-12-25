/* طَلْعة — TAL'A. Small, dependency-free behaviours. */
(function () {
  'use strict';

  /* ---------- mobile drawer ---------- */
  var burger = document.querySelector('[data-burger]');
  var drawer = document.querySelector('[data-drawer]');
  var closeBtn = document.querySelector('[data-drawer-close]');
  function setDrawer(open) {
    if (!drawer) return;
    drawer.setAttribute('data-open', open ? '1' : '0');
    document.body.style.overflow = open ? 'hidden' : '';
    if (open && closeBtn) closeBtn.focus();
    else if (!open && burger) burger.focus();
  }
  if (burger) burger.addEventListener('click', function () { setDrawer(true); });
  if (closeBtn) closeBtn.addEventListener('click', function () { setDrawer(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setDrawer(false); });

  /* ---------- reveal on scroll ---------- */
  var rv = document.querySelectorAll('.rv');
  if (rv.length) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
      rv.forEach(function (el) { io.observe(el); });
    } else {
      rv.forEach(function (el) { el.classList.add('in'); });
    }
  }

  /* ---------- SHA-256 helpers ---------- */
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ('00' + b.toString(16)).slice(-2);
    }).join('');
  }
  function digest(buffer) {
    if (!(window.crypto && window.crypto.subtle)) return Promise.reject(new Error('no-subtle'));
    return window.crypto.subtle.digest('SHA-256', buffer).then(hex);
  }
  window.talaaSha256 = function (file) {
    return file.arrayBuffer().then(digest);
  };

  /* ---------- manifest ---------- */
  var manifestCache = {};
  function loadManifest(url) {
    if (manifestCache[url]) return Promise.resolve(manifestCache[url]);
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('manifest');
      return r.json();
    }).then(function (j) { manifestCache[url] = j; return j; });
  }

  function findHash(manifest, hash) {
    var hits = [];
    (manifest.talent || []).forEach(function (t) {
      (t.images || []).forEach(function (im) {
        if (im.sha256 === hash) hits.push({ kind: 'image', talent: t, item: im });
      });
      if (t.measurements && t.measurements.sha256 === hash) {
        hits.push({ kind: 'measurements', talent: t, item: t.measurements });
      }
      (t.history || []).forEach(function (h) {
        if (h.sha256 === hash) hits.push({ kind: 'history', talent: t, item: h });
      });
    });
    (manifest.documents || []).forEach(function (d) {
      if (d.sha256 === hash) hits.push({ kind: 'document', item: d });
    });
    return hits;
  }

  /* ---------- verify page ---------- */
  var drop = document.querySelector('[data-verify]');
  if (drop) {
    var manifestUrl = drop.getAttribute('data-manifest') || 'manifest.json';
    var out = document.querySelector('[data-verify-out]');
    var fileInput = drop.querySelector('input[type=file]');
    var lang = document.documentElement.lang;
    var L = lang === 'ar' ? {
      none: 'لم نجد هذه البصمة في سجل الوكالة.',
      found: 'موثّق في سجل الوكالة.',
      file: 'الملف', size: 'الحجم', hash: 'بصمة SHA-256', state: 'النتيجة',
      talent: 'الملف', date: 'التاريخ', version: 'الإصدار', kindImage: 'صورة ملف',
      kindMeasure: 'سجل قياسات', kindHistory: 'إصدار سابق (مستبدل)', kindDoc: 'مستند',
      err: 'تعذّر الحساب في هذا المتصفح. جرّب متصفحًا أحدث أو افحص البصمة يدويًا.',
      exact: 'مطابق تمامًا', mismatch: 'غير موجود'
    } : {
      none: 'This fingerprint is not in the agency record.',
      found: 'Recorded in the agency ledger.',
      file: 'File', size: 'Size', hash: 'SHA-256', state: 'Result',
      talent: 'Profile', date: 'Date', version: 'Version', kindImage: 'Portfolio image',
      kindMeasure: 'Measurement record', kindHistory: 'Superseded version', kindDoc: 'Document',
      err: 'This browser cannot compute the hash. Try a newer browser.',
      exact: 'Exact match', mismatch: 'Not found'
    };

    function render(file, hash, hits) {
      var rows = [
        [L.file, file.name],
        [L.size, (file.size / 1024).toFixed(1) + ' KB'],
        [L.hash, '<code class="mono">' + hash + '</code>']
      ];
      if (hits.length) {
        var h = hits[0];
        rows.push([L.state, L.exact]);
        rows.push([L.kind(h.kind), h.item.kind || '']);
        if (h.talent) rows.push([L.talent, h.talent.name + ' · ' + h.talent.ref]);
        var date = (h.item.captured || h.item.measured_at || h.item.date || '');
        if (date) rows.push([L.date, date]);
        if (h.item.version) rows.push([L.version, String(h.item.version)]);
      } else {
        rows.push([L.state, L.mismatch]);
      }
      var html = '<div class="state ' + (hits.length ? 'state--ok' : 'state--bad') + '">' +
        (hits.length ? L.found : L.none) + '</div><div class="vres">';
      rows.forEach(function (r) {
        html += '<div class="vres__line"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>';
      });
      html += '</div>';
      out.innerHTML = html;
      out.setAttribute('data-on', '1');
    }

    L.kind = function (k) {
      return k === 'image' ? L.kindImage : k === 'measurements' ? L.kindMeasure :
        k === 'history' ? L.kindHistory : L.kindDoc;
    };

    function handle(file) {
      if (!file) return;
      window.talaaSha256(file).then(function (hash) {
        return loadManifest(manifestUrl).then(function (m) {
          render(file, hash, findHash(m, hash));
        });
      }).catch(function () {
        out.innerHTML = '<div class="state state--bad">' + L.err + '</div>';
        out.setAttribute('data-on', '1');
      });
    }

    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.setAttribute('data-over', '1'); });
    drop.addEventListener('dragleave', function () { drop.removeAttribute('data-over'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.removeAttribute('data-over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]);
    });
    if (fileInput) fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) handle(fileInput.files[0]);
    });
  }

  /* ---------- intake forms (build a message, no server) ---------- */
  var form = document.querySelector('[data-intake]');
  if (form) {
    var outBox = form.querySelector('[data-intake-out]');
    var pre = form.querySelector('[data-intake-text]');
    var errBox = form.querySelector('[data-intake-err]');
    var mailBtn = form.querySelector('[data-intake-mail]');
    var copyBtn = form.querySelector('[data-intake-copy]');
    var to = form.getAttribute('data-to') || '';
    var subject = form.getAttribute('data-subject') || 'TAL\'A — application';
    var lang2 = document.documentElement.lang;
    var T = lang2 === 'ar' ? {
      fill: 'أكمل الحقول المطلوبة أولًا.',
      consent: 'الموافقة مطلوبة قبل بناء الرسالة.',
      copied: 'تم النسخ.',
      copy: 'نسخ الرسالة'
    } : {
      fill: 'Complete the required fields first.',
      consent: 'Consent is required before the message is built.',
      copied: 'Copied.',
      copy: 'Copy message'
    };

    function build() {
      var fields = form.querySelectorAll('[data-label]');
      var lines = [];
      var missing = false;
      fields.forEach(function (el) {
        var label = el.getAttribute('data-label');
        var val = (el.value || '').trim();
        if (el.hasAttribute('required') && !val) missing = true;
        if (val) lines.push(label + ': ' + val);
      });
      var consent = form.querySelector('[data-consent]');
      if (!consent || !consent.checked) { errBox.textContent = T.consent; errBox.setAttribute('data-on', '1'); return; }
      if (missing) { errBox.textContent = T.fill; errBox.setAttribute('data-on', '1'); return; }
      errBox.removeAttribute('data-on');
      var body = lines.join('\n') + '\n\n—\n' + location.href;
      pre.textContent = body;
      outBox.setAttribute('data-on', '1');
      mailBtn.setAttribute('href', 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body));
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); build(); });
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var text = pre.textContent || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          copyBtn.textContent = T.copied;
          setTimeout(function () { copyBtn.textContent = T.copy; }, 2200);
        });
      }
    });
  }
})();

/* ---------- director market: filters, reels, offer hand-off ---------- */
(function () {
  'use strict';
  var board = document.querySelector('[data-board]');
  if (board) {
    var cards = Array.prototype.slice.call(board.querySelectorAll('[data-card]'));
    var countEl = document.querySelector('[data-count]');
    var groups = Array.prototype.slice.call(document.querySelectorAll('[data-fgrp]'));
    var state = { type: 'all', city: 'all', lang: 'all', band: 'all' };
    var lang = document.documentElement.lang;
    var T = lang === 'ar'
      ? { n: function (n) { return n + ' ملف'; }, zero: 'لا يوجد ملف مطابق. وسّع الفلتر.' }
      : { n: function (n) { return n + (n === 1 ? ' profile' : ' profiles'); }, zero: 'No match. Widen the filter.' };

    function bandOf(h) { return h < 175 ? 's' : h < 185 ? 'm' : 'l'; }
    function match(c) {
      if (state.type !== 'all' && c.dataset.type !== state.type) return false;
      if (state.city !== 'all' && c.dataset.city !== state.city) return false;
      if (state.lang !== 'all' && (c.dataset.langs || '').split(' ').indexOf(state.lang) < 0) return false;
      if (state.band !== 'all' && bandOf(parseInt(c.dataset.h, 10)) !== state.band) return false;
      return true;
    }
    function render() {
      var n = 0;
      cards.forEach(function (c) {
        var ok = match(c);
        c.classList.toggle('is-hidden', !ok);
        if (ok) n++;
      });
      if (countEl) countEl.innerHTML = n ? T.n(n) : T.zero;
    }
    groups.forEach(function (g) {
      g.addEventListener('click', function (e) {
        var b = e.target.closest('[data-v]');
        if (!b) return;
        var key = g.getAttribute('data-fgrp');
        state[key] = b.getAttribute('data-v');
        Array.prototype.forEach.call(g.querySelectorAll('[data-v]'), function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        render();
      });
    });
    render();
  }

  /* reels */
  var dlg = document.querySelector('[data-dlg]');
  if (dlg) {
    board && board.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-reel]');
      if (!btn) return;
      var card = btn.closest('[data-card]');
      var isAr = document.documentElement.lang === 'ar';
      dlg.querySelector('[data-dlg-title]').textContent = card.dataset.name;
      dlg.querySelector('[data-dlg-ref]').textContent = card.dataset.ref + ' · ' + card.dataset.reel;
      dlg.querySelector('[data-dlg-note]').textContent = isAr
        ? 'الريل هنا موضع مؤقت. لا يُرفع فيديو قبل توقيع العقد، ولا يُعرض ريل موهبة بلا إذنها.'
        : 'The reel slot is a placeholder. No video is uploaded before a contract is signed, and no reel is shown without the talent\'s consent.';
      dlg.querySelector('[data-dlg-img]').src = btn.getAttribute('data-poster');
      dlg.querySelector('[data-dlg-link]').setAttribute('href', btn.getAttribute('data-profile'));
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-dlg-close]')) dlg.close();
    });
  }
})();

/* ---------- small commitment: one photo first, then the form ---------- */
(function () {
  'use strict';
  var box = document.querySelector('[data-first-photo]');
  if (!box) return;
  var isAr = document.documentElement.lang === 'ar';
  var T = isAr ? {
    done: 'تم حساب البصمة على جهازك. هذه بصمة صورتك أنت، وستُحفظ مع ملفك إن قُبلت.',
    err: 'تعذّر حساب البصمة. جرّب صورة أخرى أو متصفحًا أحدث.',
    next: 'الخطوة ٢ من ٤ — بياناتك'
  } : {
    done: 'Fingerprint computed on your device. This is your photo\'s hash; it will be stored with your file if you are accepted.',
    err: 'Could not compute the hash. Try another photo or a newer browser.',
    next: 'Step 2 of 4 — your details'
  };
  var input = box.querySelector('input[type=file]');
  var out = box.querySelector('[data-fp-out]');
  var next = document.querySelector('[data-step2]');
  var stepLabel = box.querySelector('[data-step-label]');
  var hidden = document.querySelector('[data-photo-hash]');

  function accept(file) {
    if (!file) return;
    window.talaaSha256(file).then(function (hash) {
      out.innerHTML = '<p class="ok">' + T.done + '</p><p class="fp">' + hash + '</p>';
      if (hidden) hidden.value = hash;
      if (next) next.hidden = false;
      if (stepLabel) stepLabel.textContent = T.next;
      if (next) next.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () {
      out.innerHTML = '<p class="err" data-on="1" style="display:block">' + T.err + '</p>';
    });
  }
  input.addEventListener('change', function () { accept(input.files[0]); });
  box.addEventListener('dragover', function (e) { e.preventDefault(); box.setAttribute('data-over', '1'); });
  box.addEventListener('dragleave', function () { box.removeAttribute('data-over'); });
  box.addEventListener('drop', function (e) {
    e.preventDefault();
    box.removeAttribute('data-over');
    if (e.dataTransfer.files[0]) accept(e.dataTransfer.files[0]);
  });
})();

/* ---------- prefill the offer form from a profile ---------- */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var ref = params.get('talent');
  if (!ref) return;
  var field = document.querySelector('[data-talent-field]');
  if (field && !field.value) field.value = ref;
})();

/* ---------- verify: hash a pasted text record ---------- */
(function () {
  'use strict';
  var btn = document.querySelector('[data-verify-text-btn]');
  if (!btn) return;
  var ta = document.querySelector('[data-verify-text]');
  var out = document.querySelector('[data-verify-out]');
  var box = document.querySelector('[data-verify]');
  var url = box ? box.getAttribute('data-manifest') : 'manifest.json';
  var isAr = document.documentElement.lang === 'ar';
  var T = isAr ? {
    same: 'النص مطابق لسجل في الوكالة.', diff: 'النص غير موجود في السجل. أي مسافة أو حرف مختلف يغيّر البصمة.',
    hash: 'البصمة', date: 'التاريخ', ref: 'المرجع'
  } : { same: 'The text matches a record in the agency ledger.', diff: 'Not in the ledger. One space or character changes the hash.', hash: 'Hash', date: 'Date', ref: 'Reference' };

  btn.addEventListener('click', function () {
    var text = (ta.value || '').trim();
    if (!text) return;
    window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      var hash = Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('00' + b.toString(16)).slice(-2);
      }).join('');
      return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (m) {
        var hit = null;
        (m.talent || []).forEach(function (t) {
          if (t.measurements && t.measurements.sha256 === hash) hit = { ref: t.ref, date: t.measurements.measured_at };
        });
        out.innerHTML = '<div class="state ' + (hit ? 'state--ok' : 'state--bad') + '">' +
          (hit ? T.same : T.diff) + '</div><div class="vres"><div class="vres__line"><span>' + T.hash +
          '</span><code class="mono">' + hash + '</code></div>' +
          (hit ? '<div class="vres__line"><span>' + T.ref + '</span><span>' + hit.ref +
            '</span></div><div class="vres__line"><span>' + T.date + '</span><span>' + hit.date + '</span></div>' : '') +
          '</div>';
        out.setAttribute('data-on', '1');
      });
    }).catch(function () { out.setAttribute('data-on', '1'); });
  });
})();
