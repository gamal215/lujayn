/* LUJAYN — measurement calculator. Pure client side, no storage, no upload. */
(function () {
  'use strict';
  var root = document.querySelector('[data-calc]');
  if (!root) return;
  var AR = document.documentElement.lang === 'ar';

  var T = AR ? {
    bmi: 'مؤشر الكتلة', whr: 'نسبة الوسط للأرداف', bwh: 'نسبة الصدر والوسط والأرداف للطول',
    fit: 'ما يناسبه من الأقسام', near: 'أقرب قسم', gap: 'الفارق عن الشرط', none: 'لا ينطبق على أي قسم حاليًا',
    cm: 'سم', kg: 'كجم', ok: 'داخل النطاق', low: 'أقل من النطاق', high: 'أعلى من النطاق',
    note: 'الحساب تقديري بفارق ±٢ سم. القياس الحقيقي يُؤخذ في المنصة على ملابس قياسية، وهو وحده ما يُنشر.',
    need: 'أدخل الطول على الأقل.',
    range: 'أدخل طولًا بين ١٢٠ و٢٢٠ سم.',
    div: { editorial: 'إديتوريال', runway: 'عرض أزياء', commercial: 'تجاري' }
  } : {
    bmi: 'BMI', whr: 'Waist-to-hip', bwh: 'Bust-waist-hip over height',
    fit: 'Divisions that fit', near: 'Closest division', gap: 'Distance from the standard', none: 'No division fits yet',
    cm: 'cm', kg: 'kg', ok: 'in range', low: 'below range', high: 'above range',
    note: 'An estimate within ±2 cm. The real measurement is taken at the platform in standard garments, and only that one is published.',
    need: 'Enter your height at least.',
    range: 'Enter a height between 120 and 220 cm.',
    div: { editorial: 'Editorial', runway: 'Runway', commercial: 'Commercial' }
  };

  var rules = {
    editorial: { women: [172, 180], men: [183, 190] },
    runway: { women: [175, 181], men: [185, 190] },
    commercial: { women: [165, 300], men: [178, 300] }
  };

  function num(id) {
    var el = root.querySelector('#' + id);
    var v = parseFloat(el && el.value);
    return isFinite(v) ? v : null;
  }

  function band(value, range) {
    if (value == null) return '';
    if (value < range[0]) return T.low + ' (' + Math.round(range[0] - value) + ' ' + T.cm + ')';
    if (value > range[1]) return T.high + ' (' + Math.round(value - range[1]) + ' ' + T.cm + ')';
    return T.ok;
  }

  function render() {
    var out = root.querySelector('[data-calc-out]');
    var h = num('c-height');
    if (!h) { out.innerHTML = '<p class="small">' + T.need + '</p>'; return; }
    if (h < 120 || h > 220) { out.innerHTML = '<p class="small">' + T.range + '</p>'; return; }
    var w = num('c-weight'), bust = num('c-bust'), waist = num('c-waist'), hips = num('c-hips');
    var sex = root.querySelector('#c-sex') ? root.querySelector('#c-sex').value : 'women';
    var m = h / 100;
    var rows = [];

    if (w) rows.push([T.bmi, (w / (m * m)).toFixed(1)]);
    if (waist && hips) rows.push([T.whr, (waist / hips).toFixed(2)]);
    if (bust && waist && hips) rows.push([T.bwh, ((bust + waist + hips) / h).toFixed(3)]);

    var fits = [];
    Object.keys(rules).forEach(function (k) {
      var r = rules[k][sex] || rules[k].women;
      if (h >= r[0] && h <= r[1]) fits.push({ k: k, txt: T.div[k] + ' — ' + T.ok });
    });
    var near = null;
    Object.keys(rules).forEach(function (k) {
      var r = rules[k][sex] || rules[k].women;
      var d = h < r[0] ? r[0] - h : h > r[1] ? h - r[1] : 0;
      if (!near || d < near.d) near = { k: k, d: d, r: r };
    });

    var html = '<div class="calc__res">';
    html += '<div class="calc__big"><b>' + h + '</b> ' + T.cm + ' · <b>' + (h / 2.54).toFixed(1) + '</b> in</div>';
    rows.forEach(function (r) {
      html += '<div class="vres__line"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    });
    html += '<div class="vres__line"><span>' + T.fit + '</span><b>' + (fits.length ? fits.map(function (f) { return f.txt; }).join(' · ') : T.none) + '</b></div>';
    if (!fits.length && near) {
      html += '<div class="vres__line"><span>' + T.near + '</span><span>' + T.div[near.k] + ' — ' + band(h, near.r) + '</span></div>';
    }
    Object.keys(rules).forEach(function (k) {
      var r = rules[k][sex] || rules[k].women;
      html += '<div class="vres__line"><span>' + T.div[k] + '</span><span>' + r[0] + '–' + r[1] + ' ' + T.cm + '</span></div>';
    });
    html += '<p class="small" style="margin-top:12px">' + T.note + '</p></div>';
    out.innerHTML = html;
  }

  root.querySelectorAll('input, select').forEach(function (el) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });
  render();
})();
