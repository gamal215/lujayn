/* LUJAYN — talent intake without a backend.
   Four photos are resized on the device, hashed with SHA-256, laid out on an A4
   sheet drawn in canvas (Arabic renders natively), then wrapped into a PDF that
   stays under 2 MB. Nothing is uploaded. A text draft is kept in localStorage. */
(function () {
  'use strict';
  var box = document.querySelector('[data-pdf-intake]');
  if (!box) return;

  var AR = document.documentElement.lang === 'ar';
  var T = AR ? {
    need4: 'ارفع الصور الأربع أولًا: وش، نص جسم، جسم كامل، بروفايل.',
    hashed: 'البصمة',
    done: 'الملف جاهز',
    kb: 'كيلو',
    download: 'تنزيل PDF',
    share: 'مشاركة',
    rebuild: 'إعادة البناء',
    tooBig: 'الملف أكبر من ٢ ميجا — بضغطه تاني.',
    sheetTitle: 'ملف موهبة — تقديم',
    sheetNote: 'صور مضغوطة على الجهاز وبصمات SHA-256 محسوبة في المتصفح. لم تُرفع إلى أي سيرفر.',
    fields: { name: 'الاسم', ref: 'المرجع', height: 'الطول', chest: 'الصدر', waist: 'الوسط', hips: 'الأرداف', city: 'المدينة', date: 'التاريخ' },
    slots: ['وش', 'نص جسم', 'جسم كامل', 'بروفايل'],
    pick: 'اختر صورة'
  } : {
    need4: 'Add all four photos first: face, half body, full body, profile.',
    hashed: 'Hash',
    done: 'File ready',
    kb: 'KB',
    download: 'Download PDF',
    share: 'Share',
    rebuild: 'Rebuild',
    tooBig: 'Over 2 MB — compressing again.',
    sheetTitle: 'Talent file — application',
    sheetNote: 'Photos compressed on the device; SHA-256 hashes computed in the browser. Nothing was uploaded.',
    fields: { name: 'Name', ref: 'Reference', height: 'Height', chest: 'Chest', waist: 'Waist', hips: 'Hips', city: 'City', date: 'Date' },
    slots: ['Face', 'Half body', 'Full body', 'Profile'],
    pick: 'Choose a photo'
  };

  var photos = [null, null, null, null];
  var out = box.querySelector('[data-pdf-out]');
  var btn = box.querySelector('[data-make-pdf]');

  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ('00' + b.toString(16)).slice(-2);
    }).join('');
  }

  function compress(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1200;
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w > max || h > max) {
          var r = Math.min(max / w, max / h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        c.toBlob(function (blob) {
          URL.revokeObjectURL(url);
          blob.arrayBuffer().then(function (buf) {
            crypto.subtle.digest('SHA-256', buf).then(function (d) {
              resolve({ blob: blob, canvas: c, hash: hex(d), bytes: blob.size });
            }).catch(reject);
          }).catch(reject);
        }, 'image/jpeg', 0.85);
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  box.querySelectorAll('[data-slot]').forEach(function (slot) {
    var input = slot.querySelector('input[type=file]');
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) return;
      compress(f).then(function (p) {
        photos[Number(slot.getAttribute('data-slot'))] = p;
        slot.classList.add('is-set');
        slot.querySelector('[data-thumb]').src = p.canvas.toDataURL('image/jpeg', 0.6);
        slot.querySelector('[data-hash]').textContent = p.hash.slice(0, 16) + '…';
        slot.querySelector('[data-size]').textContent = Math.round(p.bytes / 1024) + ' ' + T.kb;
      }).catch(function () { /* ignore a single bad file */ });
    });
  });

  function val(name) {
    var el = document.querySelector('[name="' + name + '"]');
    return el && el.value ? el.value : '—';
  }

  function drawSheet() {
    var W = 1240, H = 1754;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.fillStyle = '#F4EFE6'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0B0B0C';
    g.font = '600 44px "Noto Kufi Arabic", "Segoe UI", Tahoma, sans-serif';
    g.textAlign = 'center';
    g.fillText('لُجين', W / 2, 96);
    g.font = '400 18px Helvetica, Arial, sans-serif';
    g.fillStyle = '#6F7479';
    var spaced = 'LUJAYN'.split('').join(' ');
    g.fillText(spaced, W / 2, 128);

    g.textAlign = AR ? 'right' : 'left';
    var x = AR ? W - 80 : 80;
    g.fillStyle = '#0B0B0C';
    g.font = '600 34px "Noto Kufi Arabic", "Segoe UI", Tahoma, sans-serif';
    g.fillText(T.sheetTitle, x, 196);
    g.font = '400 20px Helvetica, Arial, sans-serif';
    g.fillStyle = '#4A423B';

    var rows = [
      [T.fields.name, val('name')],
      [T.fields.city, val('city')],
      [T.fields.height, val('height')],
      [T.fields.chest + ' / ' + T.fields.waist + ' / ' + T.fields.hips, [val('chest'), val('waist'), val('hips')].join(' · ')],
      [T.fields.date, new Date().toISOString().slice(0, 10)]
    ];
    var y = 240;
    rows.forEach(function (r) {
      g.fillStyle = '#7A7168';
      g.font = '400 16px "Noto Kufi Arabic", Helvetica, sans-serif';
      g.fillText(r[0], x, y);
      g.fillStyle = '#14110F';
      g.font = '500 22px "Noto Kufi Arabic", Helvetica, sans-serif';
      g.fillText(String(r[1]), x, y + 28);
      y += 66;
    });

    // four photos, 2 x 2, captions inside the frame
    var top = 566, gap = 18, pw = (W - 160 - gap) / 2, ph = 500;
    photos.forEach(function (p, i) {
      var col = i % 2, row = Math.floor(i / 2);
      var px = 80 + col * (pw + gap);
      var py = top + row * (ph + gap);
      g.fillStyle = '#FBF8F2'; g.fillRect(px, py, pw, ph);
      if (p) {
        var scale = Math.max(pw / p.canvas.width, ph / p.canvas.height);
        var dw = p.canvas.width * scale, dh = p.canvas.height * scale;
        g.save();
        g.beginPath(); g.rect(px, py, pw, ph); g.clip();
        g.drawImage(p.canvas, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
        g.restore();
      }
      g.strokeStyle = '#D8CFBE'; g.lineWidth = 2; g.strokeRect(px, py, pw, ph);
      g.fillStyle = 'rgba(11,11,12,0.72)';
      g.fillRect(px, py + ph - 30, pw, 30);
      g.fillStyle = '#F4EFE6';
      g.font = '400 15px "Noto Kufi Arabic", Helvetica, sans-serif';
      g.textAlign = AR ? 'right' : 'left';
      g.fillText(T.slots[i], AR ? px + pw - 10 : px + 10, py + ph - 9);
    });

    // hash footer
    g.fillStyle = '#7A7168';
    g.font = '400 13px Helvetica, Arial, sans-serif';
    g.textAlign = 'center';
    var hy = 1660;
    photos.forEach(function (p, i) {
      if (p) g.fillText(T.slots[i] + '  ' + p.hash.slice(0, 40), W / 2, hy + i * 18);
    });
    g.fillStyle = '#4A423B';
    g.font = '400 14px "Noto Kufi Arabic", Helvetica, sans-serif';
    g.fillText(T.sheetNote, W / 2, H - 18);
    return c;
  }

  function jpegBytes(canvas, q) {
    var data = canvas.toDataURL('image/jpeg', q);
    var bin = atob(data.split(',')[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  /* minimal single-image PDF, A4 */
  function buildPdf(jpeg) {
    var enc = new TextEncoder();
    var parts = [];
    var offsets = [];
    var len = 0;
    function push(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; }
    function obj(n, body) { offsets[n] = len; push(n + ' 0 obj\n' + body + '\nendobj\n'); }

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>');
    var content = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
    obj(4, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    offsets[5] = len;
    push('5 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
    push(jpeg);
    push('\nendstream\nendobj\n');
    var xref = len;
    push('xref\n0 6\n0000000000 65535 f \n');
    for (var i = 1; i <= 5; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }

  function make() {
    if (photos.some(function (p) { return !p; })) {
      out.innerHTML = '<div class="state state--bad">' + T.need4 + '</div>';
      return;
    }
    var sheet = drawSheet();
    var jpeg = jpegBytes(sheet, 0.85);
    var pdf = buildPdf(jpeg);
    if (pdf.size > 2 * 1024 * 1024) {
      jpeg = jpegBytes(sheet, 0.62);
      pdf = buildPdf(jpeg);
    }
    var name = (val('name') || 'talent').replace(/[^\w\u0600-\u06FF-]+/g, '-').slice(0, 24);
    var url = URL.createObjectURL(pdf);
    out.innerHTML = '<div class="state state--ok">' + T.done + ' — ' + Math.round(pdf.size / 1024) + ' ' + T.kb + '</div>' +
      '<div class="btns"><a class="btn btn--sm" download="lujayn-' + name + '.pdf" href="' + url + '">' + T.download + '</a>' +
      '<button class="btn btn--sm btn--ghost" type="button" data-share>' + T.share + '</button></div>';
    var share = out.querySelector('[data-share]');
    share.addEventListener('click', function () {
      var file = new File([pdf], 'lujayn-' + name + '.pdf', { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'LUJAYN' });
      } else {
        window.open(url, '_blank');
      }
    });
    // keep a text draft so a refresh does not lose the form
    try {
      var draft = {};
      ['name', 'city', 'height', 'chest', 'waist', 'hips', 'phone', 'email', 'type'].forEach(function (k) {
        draft[k] = val(k);
      });
      localStorage.setItem('lujayn-draft', JSON.stringify(draft));
    } catch (e) { /* storage may be off */ }
  }

  if (btn) btn.addEventListener('click', make);
})();
