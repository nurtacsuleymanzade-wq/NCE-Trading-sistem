/* NCE Trading System — frontend (bir nüsxə kod). Məlumat: nce-core API (VPS, HTTPS).
 * Uydurma rəqəm yoxdur: backend əlçatmazdırsa "offline" göstərilir, köhnə məlumat "köhnədir" işarəsi ilə.
 * Bu, maliyyə məsləhəti deyil. */
(function () {
  'use strict';
  var I18N = window.NCE_I18N;
  function t(k, v) { return I18N.t(k, v); }
  function tx(s) { return I18N.tx(s); }
  var QS = new URLSearchParams(location.search);
  var API = (QS.get('api') || 'https://130-61-29-131.sslip.io/nce-api').replace(/\/$/, '');
  var TFS = ['1s', '1m', '3m', '5m', '15m', '1h', '4h', '1D', '3D'];
  var PROFS = ['1h', '4h', '1D', '3D'];
  var EVAL = { '1s': '1m', '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h', '1D': '4h', '3D': '4h' };
  var TAB_IDS = ['konus', 'konsensus', 'tf', 'vp', 'ict', 'flow', 'liq', 'ssenari', 'stat', 'edge', 'haqqinda'];
  // köhnə URL-lərlə uyğunluq (?panel=Likidite+ve+Liquidation+Haritası və s.)
  var PANEL_ALIAS = { 'likidite ve liquidation haritası': 'liq', 'likvidasiya': 'liq', 'liquidation': 'liq', 'capital flow': 'flow',
    'volume profile': 'vp', 'ict': 'ict', 'konsensus': 'konsensus' };
  var TREND_CLS = { bullish: 'gn', bearish: 'rd', range: 'yl' };
  function levelLabel(lv) {
    if (lv === 'FVG_mid') return t('lvlFvg');
    if (lv === 'OB_mid') return t('lvlOb');
    if (lv === 'nPOC') return 'naked POC';
    return lv;
  }

  var S = { tf: TFS.indexOf(QS.get('tf')) >= 0 ? QS.get('tf') : '1h', prof: '1h', tab: 'konus', data: null, stats: null,
            err: null, lastOk: 0, chart: null, cs: null, dchart: null, ds: null, lines: [] };
  var pq = (QS.get('panel') || '').toLowerCase();
  if (pq) { var tk = TAB_IDS.filter(function (id) { return id === pq; })[0]; S.tab = tk ? tk : (PANEL_ALIAS[pq] || S.tab); }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(x, d) { if (x == null || !isFinite(x)) return '—'; return Number(x).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function pct(x, d) { return (x == null || !isFinite(x)) ? '—' : (100 * x).toFixed(d == null ? 0 : d) + '%'; }
  function px(x) { return num(x, x != null && Math.abs(x) < 1000 ? 2 : 0); }
  function sgn(x, d) { return (x == null || !isFinite(x)) ? '—' : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d == null ? 2 : d); }
  function tagV(v) { return v ? '<span class="tag ok">' + t('pass') + '</span>' : '<span class="tag no">' + t('base') + '</span>'; }
  function trendHtml(tr) {
    var cls = TREND_CLS[tr];
    if (!cls) return '<span class="muted">—</span>';
    var lab = tr === 'bullish' ? t('trendBull') : tr === 'bearish' ? t('trendBear') : t('trendRange');
    return '<b class="' + cls + '">' + lab + '</b>';
  }
  function ago(iso) {
    if (!iso) return '—';
    var tm = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z'); var s = (Date.now() - tm) / 1000;
    if (!isFinite(s)) return '—';
    if (s < 90) return t('agoS', { n: Math.round(s) });
    if (s < 5400) return t('agoM', { n: Math.round(s / 60) });
    return t('agoH', { n: Math.round(s / 3600) });
  }
  function setUrl() {
    var q = new URLSearchParams(location.search); q.set('tf', S.tf); q.set('panel', S.tab); q.set('lang', I18N.lang);
    history.replaceState(null, '', location.pathname + '?' + q.toString());
  }

  function applyChrome() {
    I18N.applyDocument();
    var st = $('status'); if (st) st.title = t('backendStatus');
    if ($('tf')) $('tf').setAttribute('aria-label', t('tfAria'));
    if ($('prof-sel')) $('prof-sel').setAttribute('aria-label', t('profAria'));
    if ($('prof-lbl')) $('prof-lbl').textContent = t('profile');
    if ($('tabs')) $('tabs').setAttribute('aria-label', t('sections'));
    if ($('lang')) $('lang').setAttribute('aria-label', t('langAria'));
    if ($('foot-data')) $('foot-data').textContent = t('footerData');
    if ($('foot-disc')) $('foot-disc').textContent = t('disclaimer');
    if ($('foot-legacy')) $('foot-legacy').textContent = t('legacy');
    var langBox = $('lang');
    if (langBox) {
      langBox.innerHTML = I18N.langs.map(function (code) {
        return '<button type="button" data-lang="' + code + '" class="' + (code === I18N.lang ? 'on' : '') + '">' + code.toUpperCase() + '</button>';
      }).join('');
    }
  }

  // ---------------------------------------------------------------- UI qurulması
  function buildControls() {
    applyChrome();
    $('tf').innerHTML = TFS.map(function (tf) { return '<button type="button" data-tf="' + tf + '" class="' + (tf === S.tf ? 'on' : '') + '">' + tf + '</button>'; }).join('');
    $('prof-sel').innerHTML = PROFS.map(function (p) { return '<button type="button" data-prof="' + p + '" class="' + (p === S.prof ? 'on' : '') + '">' + p + '</button>'; }).join('');
    $('tabs').innerHTML = TAB_IDS.map(function (id) { return '<button type="button" data-tab="' + id + '" class="' + (id === S.tab ? 'on' : '') + '">' + t('tab_' + id) + '</button>'; }).join('');
    $('tf').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.tf = b.dataset.tf; buildControls(); setUrl(); renderAll(true); };
    $('prof-sel').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.prof = b.dataset.prof; buildControls(); renderAll(false); };
    $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; buildControls(); setUrl(); renderPanel(); if (S.tab === 'stat') loadStats(); };
    if ($('lang')) $('lang').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      I18N.setLang(b.dataset.lang);
      setUrl(); buildControls(); renderAll(false);
      if (S.tab === 'stat' && S.stats) renderPanel();
    };
  }

  function initChart() {
    if (!window.LightweightCharts) { $('ct').innerHTML = '<div class="banner">' + t('chartLibFail') + '</div>'; return; }
    var LC = window.LightweightCharts;
    var opt = { layout: { background: { color: '#0d1117' }, textColor: '#8b949e' }, grid: { vertLines: { color: '#161b22' }, horzLines: { color: '#161b22' } },
      rightPriceScale: { borderColor: '#30363d' }, timeScale: { borderColor: '#30363d', timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 }, autoSize: true };
    S.chart = LC.createChart($('ct'), opt);
    S.cs = S.chart.addCandlestickSeries({ upColor: '#3fb950', downColor: '#f85149', borderVisible: false, wickUpColor: '#3fb950', wickDownColor: '#f85149' });
    S.dchart = LC.createChart($('ct-delta'), Object.assign({}, opt, { timeScale: { visible: false }, rightPriceScale: { borderColor: '#30363d' } }));
    S.ds = S.dchart.addHistogramSeries({ priceFormat: { type: 'volume' } });
    S.chart.timeScale().subscribeVisibleLogicalRangeChange(function (r) { if (r) S.dchart.timeScale().setVisibleLogicalRange(r); });
  }

  // ---------------------------------------------------------------- məlumat
  function load() {
    var ctl = new AbortController(); var to = setTimeout(function () { ctl.abort(); }, 12000);
    return fetch(API + '/all.json', { cache: 'no-store', signal: ctl.signal }).then(function (r) {
      clearTimeout(to); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).then(function (d) {
      var first = !S.data; S.data = d; S.err = null; S.lastOk = Date.now(); renderAll(first);
    }).catch(function (e) { clearTimeout(to); S.err = e && e.message ? e.message : String(e); renderStatus(); if (!S.data) renderPanel(); });
  }
  function loadStats() {
    if (S.stats && Date.now() - S.stats._t < 10 * 60 * 1000) { renderPanel(); return; }
    fetch(API + '/stats.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { d._t = Date.now(); S.stats = d; if (S.tab === 'stat') renderPanel(); })
      .catch(function (e) { S.statsErr = String(e); if (S.tab === 'stat') renderPanel(); });
  }

  function C() { return S.data && S.data.consensus; }
  function M() { return C() && C().models; }

  // ---------------------------------------------------------------- render
  function renderStatus() {
    var st = $('status'), off = $('offline');
    if (S.err && !S.data) {
      st.className = 'pill st-off'; st.textContent = t('stOffline');
      off.hidden = false; off.textContent = t('offOffline', { err: S.err });
      return;
    }
    if (S.err) {
      st.className = 'pill st-stale'; st.textContent = t('stLost', { ago: ago(new Date(S.lastOk).toISOString()) });
      off.hidden = false; off.textContent = t('offLost', { err: S.err, ago: ago(new Date(S.lastOk).toISOString()) });
      return;
    }
    var d = S.data; if (!d) { st.className = 'pill st-load'; st.textContent = t('loading'); return; }
    var stale = d.stale || !(d.engine_health && d.engine_health.ok);
    st.className = 'pill ' + (stale ? 'st-stale' : 'st-ok');
    st.textContent = stale ? t('stStale', { n: Math.round(d.age_s) }) : t('stLive', { n: Math.round(d.age_s) });
    off.hidden = !stale;
    if (stale) off.textContent = t('offStale', { n: Math.round(d.age_s) });
    $('upd').textContent = t('engineUpd', { ago: C() ? ago(C().generated) : '—', tf: S.tf });
  }

  function renderPrice() {
    var c = C(); if (!c) return;
    $('pr').textContent = px(c.price);
    var b = S.data.bars && S.data.bars['1h'];
    if (b && b.rows.length > 24) {
      var ci = b.cols.indexOf('c'); var old = b.rows[b.rows.length - 25][ci]; var ch = c.price / old - 1;
      $('cg').textContent = (ch >= 0 ? '+' : '') + (100 * ch).toFixed(2) + '% ' + t('chg24'); $('cg').className = 'pill ' + (ch >= 0 ? 'bg-gn' : 'bg-rd');
    }
  }

  function renderChart(fit) {
    if (!S.cs || !S.data || !S.data.bars) return;
    var b = S.data.bars[S.tf];
    S.chart.applyOptions({ timeScale: { secondsVisible: S.tf === '1s' } });
    if (!b || !b.rows.length) { S.cs.setData([]); S.ds.setData([]); $('legend').textContent = t('noBars', { tf: S.tf }); return; }
    var ix = {}; b.cols.forEach(function (c, i) { ix[c] = i; });
    var cd = [], dd = [], lastT = -1;
    b.rows.forEach(function (r) {
      if (r[ix.o] == null || r[ix.h] == null || r[ix.l] == null || r[ix.c] == null || r[0] <= lastT) return;
      lastT = r[0];
      cd.push({ time: r[0], open: r[ix.o], high: r[ix.h], low: r[ix.l], close: r[ix.c] });
      var de = ix.delta != null ? r[ix.delta] : null;
      if (de != null) dd.push({ time: r[0], value: de, color: de >= 0 ? '#3fb95099' : '#f8514999' });
    });
    S.cs.setData(cd); S.ds.setData(dd);
    S.lines.forEach(function (l) { try { S.cs.removePriceLine(l); } catch (e) {} }); S.lines = [];
    function line(p, color, title, style, w) { if (p == null || !isFinite(p)) return; S.lines.push(S.cs.createPriceLine({ price: p, color: color, lineWidth: w || 1, lineStyle: style == null ? 2 : style, axisLabelVisible: true, title: title })); }
    var m = M(); var leg = [];
    if (m) {
      var p = m.profiles && m.profiles[S.prof];
      if (p) { line(p.poc, '#f2cc60', S.prof + ' POC', 0, 2); line(p.vah, '#a371f7', S.prof + ' VAH', 2); line(p.val, '#a371f7', S.prof + ' VAL', 2);
        (p.naked_poc || []).slice(-3).forEach(function (n) { line(typeof n === 'object' ? n.price || n.level : n, '#d29922', 'nPOC', 3); });
        leg.push('<span class="yl">— ' + S.prof + ' POC/VAH/VAL</span>'); }
      var z = C().consensus.zones[EVAL[S.tf]];
      if (z) { (z.yuxari || []).concat(z.asagi || []).slice(0, 6).forEach(function (q) {
        line(q.mid, q.edge ? '#3fb950' : '#58a6ff88', (q.edge ? '✓ ' : '') + t('zone', { p: pct(q.p) }), 1); });
        leg.push('<span class="bl">— ' + t('zonesLegend', { tf: EVAL[S.tf] }) + '</span>'); }
      var ict = m.ict && m.ict[S.tf === '1s' ? '1m' : S.tf];
      if (ict) { line(ict.protected_high, '#f85149aa', t('protH'), 3); line(ict.protected_low, '#3fb950aa', t('protL'), 3); }
      var lq = m.liquidation && m.liquidation.clusters;
      if (lq) lq.filter(function (c) { return c.density >= 0.5; }).forEach(function (c) { line(c.price, c.side === 'long_liq' ? '#ff7b72' : '#7ee787', (c.side === 'long_liq' ? 'L-liq ' : 'S-liq ') + pct(c.density), 1); });
    }
    $('legend').innerHTML = '<b>' + S.tf + '</b> · ' + leg.join(' · ') + ' · ' + t('legendBelow');
    if (fit) S.chart.timeScale().fitContent();
  }

  function renderAll(fit) { renderStatus(); renderPrice(); renderChart(fit); renderPanel(); }

  // ---------------------------------------------------------------- panellər
  function noData() { return '<div class="card empty">' + (S.err ? t('noDataOff') : t('noDataLoad')) + '</div>'; }

  function pKonsensus() {
    var c = C(), cs = c.consensus, ez = EVAL[S.tf], z = cs.zones[ez] || {};
    var dir = cs.direction;
    var h = '<div class="grid">';
    h += '<div class="card" style="grid-column:1/-1"><h3>' + t('summary') + '</h3><div class="big">' + esc(tx(c.xulase_az)) + '</div></div>';
    h += '<div class="card"><h3>' + t('direction') + '</h3><div class="verdict ' + (dir.edge ? 'ok' : '') + '">' + esc(tx(dir.text)) + '</div>';
    var row = (M().tf_matrix || []).filter(function (r) { return r.tf === S.tf; })[0];
    if (row) {
      h += '<h4>' + t('tfScore', { tf: S.tf }) + '</h4><div class="kv"><span>' + t('score') + '</span><span>' + sgn(row.score, 1) + ' (' + esc(row.pred) + ')</span>' +
        '<span>' + t('dataQuality') + '</span><span>' + pct(row.quality) + '</span>' +
        '<span>' + t('histHit') + '</span><span>' + (row.hist ? pct(row.hist.accuracy, 1) + ' ' + t('vsBase', { p: pct(row.hist.baseline_majority, 1), n: num(row.hist.n) }) : '—') + '</span>' +
        '<span>' + t('calibrated') + '</span><span>' + (row.cal ? 'UP ' + pct(row.cal.UP) + ' · RANGE ' + pct(row.cal.RANGE) + ' · DOWN ' + pct(row.cal.DOWN) + (row.cal_works ? '' : ' <span class="muted">' + t('calNoBeat') + '</span>') : '—') + '</span></div>';
    }
    h += '<div class="note">' + t('scoreNote') + '</div></div>';
    function zl(arr, title) {
      if (!arr || !arr.length) return '<div class="empty">' + t('noZone', { side: title }) + '</div>';
      return arr.map(function (q) {
        return '<div class="zone ' + (q.edge ? 'edge' : '') + '"><div><b>' + px(q.lo) + (q.hi !== q.lo ? '–' + px(q.hi) : '') + '</b> <span class="muted">' + num(q.dist_atr, 2) + ' ATR</span><br><span class="muted" style="font-size:.8em">' +
          esc((q.levels || []).slice(0, 5).join(', ')) + ((q.levels || []).length > 5 ? ' …' : '') + '</span></div><div style="text-align:right"><b>' + pct(q.p) + '</b><br>' +
          (q.edge ? '<span class="tag ok">' + t('confirmed') + '</span>' : '<span class="tag no">' + t('distBase') + '</span>') + '</div></div>';
      }).join('');
    }
    h += '<div class="card"><h3>' + t('zoneQ', { tf: ez }) + '</h3><h4>' + t('above') + '</h4>' + zl(z.yuxari, t('above')) + '<h4>' + t('below') + '</h4>' + zl(z.asagi, t('below')) +
      '<div class="note">' + t('zoneNote') + '</div></div>';
    var v = cs.validated;
    h += '<div class="card"><h3>' + t('modelsBeat') + '</h3>';
    if (v.hedef.length) h += '<table class="t"><tr><th>' + t('colLevel') + '</th><th>' + t('colTf') + '</th><th class="n">n</th><th class="n">' + t('colHit') + '</th><th class="n">' + t('colBase') + '</th><th class="n">' + t('colLift') + '</th></tr>' +
      v.hedef.map(function (tg) { return '<tr><td>' + esc(tg.source + ' ' + tg.kind + ' ' + levelLabel(tg.level)) + '</td><td>' + tg.eval_tf + '</td><td class="n">' + num(tg.n) + '</td><td class="n">' + pct(tg.hit) + '</td><td class="n">' + pct(tg.baza) + '</td><td class="n"><b class="gn">' + num(tg.lift, 2) + '</b></td></tr>'; }).join('') + '</table>';
    else h += '<div class="empty">' + t('noTargetBeat') + '</div>';
    h += '<h4>' + t('events') + '</h4>' + (v.hadise.length ? v.hadise.map(function (e) { return '<span class="tag ok">' + e.tf + ' ' + e.type + ': ' + pct(e.win) + ' vs ' + pct(e.baza) + '</span>'; }).join('') : '<div class="empty">' + t('noIctBeat') + '</div>');
    h += '<h4>' + t('scenarios') + '</h4>' + (v.ssenari.length ? v.ssenari.map(function (e) { return '<span class="tag ok">' + esc(tx(e.scenario)) + ' ' + e.horizon_h + 's</span>'; }).join('') : '<div class="empty">' + t('noScenBeat') + '</div>');
    h += '<div class="note">' + esc(tx(cs.metod.qayda)) + '</div></div>';
    var dq = cs.data_keyfiyyeti || {};
    h += '<div class="card"><h3>' + t('dqTitle') + '</h3><div class="kv"><span>' + t('engine') + '</span><span>' + (dq.engine_ok ? '<b class="gn">' + t('running') + '</b>' : '<b class="rd">' + t('error') + '</b>') + ' · ' + ago(dq.engine_ts) + '</span>' +
      '<span>' + t('collector') + '</span><span>' + (dq.collector_ok ? '<b class="gn">' + t('allLive') + '</b>' : '<b class="yl">' + t('staleStream', { list: esc((dq.kohne_axin || []).join(', ')) }) + '</b>') + ' · ' + ago(dq.collector_ts) + '</span>' +
      '<span>' + t('avgTfQ') + '</span><span>' + pct(dq.tf_keyfiyyet_orta) + '</span></div><div class="note">' + t('dqNote') + '</div></div>';
    return h + '</div>';
  }

  function pTF() {
    var rows = M().tf_matrix || [];
    var h = '<div class="card"><h3>' + t('tfMatrixTitle') + '</h3><div class="tw"><table class="t"><tr><th>TF</th><th>' + t('trendIct') + '</th><th class="n">' + t('score') + '</th><th>' + t('score') + '</th><th class="n">' + t('quality') + '</th><th>' + t('forecast') + '</th><th class="n">' + t('delta') + '</th><th class="n">' + t('volAvg') + '</th><th class="n">' + t('obImb') + '</th><th>' + t('histHitBase') + '</th><th>' + t('calUpRange') + '</th></tr>';
    rows.forEach(function (r) {
      var w = Math.min(100, Math.abs(r.score || 0)); var col = (r.score || 0) >= 0 ? '#3fb950' : '#f85149';
      h += '<tr' + (r.tf === S.tf ? ' style="background:#1f6feb22"' : '') + '><td><b>' + r.tf + '</b></td><td>' + trendHtml(r.trend) + '</td><td class="n">' + sgn(r.score, 0) + '</td><td style="min-width:80px"><div class="bar"><i style="width:' + w + '%;background:' + col + '"></i></div></td>' +
        '<td class="n">' + pct(r.quality) + '</td><td>' + esc(r.pred || '—') + '</td><td class="n ' + ((r.delta || 0) >= 0 ? 'gn' : 'rd') + '">' + num(r.delta, 1) + '</td><td class="n">' + num(r.vol_ratio, 2) + '</td><td class="n">' + num(r.ob_imb, 2) + '</td>' +
        '<td>' + (r.hist ? pct(r.hist.accuracy, 1) + ' <span class="muted">(' + pct(r.hist.baseline_majority, 1) + ', n=' + num(r.hist.n) + ')</span> ' + (r.hist.edge ? '<span class="tag ok">' + t('edgeYes') + '</span>' : '<span class="tag no">' + t('edgeNo') + '</span>') : '—') + '</td>' +
        '<td>' + (r.cal ? pct(r.cal.UP) + ' / ' + pct(r.cal.RANGE) + ' / ' + pct(r.cal.DOWN) + (r.cal_works ? '' : ' <span class="muted">' + t('base') + '</span>') : '—') + '</td></tr>';
    });
    h += '</table></div><div class="note">' + t('tfNote') + '</div></div>';
    return h;
  }

  function pVP() {
    var ps = M().profiles || {};
    var h = '<div class="grid">';
    PROFS.forEach(function (k) {
      var p = ps[k]; if (!p) return;
      h += '<div class="card"' + (k === S.prof ? ' style="border-color:#388bfd"' : '') + '><h3>' + t('profileTitle', { k: k }) + ' ' + (k === '1h' ? '<span class="muted">' + t('last60') + '</span>' : '') + '</h3>' +
        '<div class="kv"><span>POC</span><span><b class="yl">' + px(p.poc) + '</b></span><span>VAH / VAL</span><span>' + px(p.vah) + ' / ' + px(p.val) + '</span>' +
        '<span>HVN</span><span>' + ((p.hvn || []).map(px).join(', ') || '—') + '</span><span>LVN</span><span>' + ((p.lvn || []).map(px).join(', ') || '—') + '</span>' +
        '<span>Naked POC</span><span>' + ((p.naked_poc || []).map(function (n) { return px(typeof n === 'object' ? (n.price || n.level) : n); }).join(', ') || '—') + '</span>' +
        '<span>' + t('range') + '</span><span>' + px(p.lo) + ' – ' + px(p.hi) + ' (bin ' + px(p.bin) + ')</span></div>';
      h += '<h4>' + t('targetHitStats') + '</h4><table class="t"><tr><th>' + t('colLevel') + '</th><th>TF</th><th class="n">n</th><th class="n">' + t('reached') + '</th><th class="n">' + t('colBase') + '</th><th class="n">' + t('colLift') + '</th><th></th></tr>';
      ['POC', 'VAH', 'VAL', 'HVN', 'LVN'].forEach(function (lv) {
        var s = p.stats && p.stats[lv];
        h += s ? '<tr><td>' + lv + '</td><td>' + s.eval_tf + '</td><td class="n">' + num(s.n) + '</td><td class="n">' + pct(s.hit) + '</td><td class="n">' + pct(s.baza) + '</td><td class="n ' + (s.lift >= 1.05 ? 'gn' : s.lift < 0.97 ? 'rd' : '') + '">' + num(s.lift, 2) + '</td><td>' + tagV(s.valid) + '</td></tr>'
               : '<tr><td>' + lv + '</td><td colspan="6" class="muted">' + t('noStats') + '</td></tr>';
      });
      if (p.npoc_stats) { var s2 = p.npoc_stats; h += '<tr><td>naked POC</td><td>' + s2.eval_tf + '</td><td class="n">' + num(s2.n) + '</td><td class="n">' + pct(s2.hit) + '</td><td class="n">' + pct(s2.baza) + '</td><td class="n ' + (s2.lift >= 1.05 ? 'gn' : '') + '">' + num(s2.lift, 2) + '</td><td>' + tagV(s2.valid) + '</td></tr>'; }
      h += '</table></div>';
    });
    return h + '</div><div class="note">' + t('vpNote') + '</div>';
  }

  function pICT() {
    var tf = S.tf === '1s' ? '1m' : S.tf; var s = M().ict && M().ict[tf]; var per = M().periods || {};
    if (!s) return '<div class="card empty">' + t('noIct', { tf: tf }) + '</div>';
    function lst(a, f) { return (a && a.length) ? a.map(f).join('<br>') : '<span class="muted">—</span>'; }
    var h = '<div class="grid"><div class="card"><h3>' + t('ictTitle', { tf: tf }) + '</h3><div class="kv"><span>' + t('trend') + '</span><span>' + trendHtml(s.trend) + '</span>' +
      '<span>' + t('lastSwing') + '</span><span>' + px(s.last_swing_high) + ' / ' + px(s.last_swing_low) + '</span><span>' + t('protHL') + '</span><span>' + px(s.protected_high) + ' / ' + px(s.protected_low) + '</span>' +
      '<span>EQH</span><span>' + lst(s.eqh, function (x) { return px(typeof x === 'object' ? x.level || x.price : x); }) + '</span><span>EQL</span><span>' + lst(s.eql, function (x) { return px(typeof x === 'object' ? x.level || x.price : x); }) + '</span>' +
      '<span>FVG</span><span>' + lst(s.fvg, function (f) { return '<span class="' + (f.dir > 0 ? 'gn' : 'rd') + '">' + px(f.lo) + '–' + px(f.hi) + '</span>'; }) + '</span>' +
      '<span>' + t('orderBlock') + '</span><span>' + lst(s.order_blocks, function (f) { return '<span class="' + (f.dir > 0 ? 'gn' : 'rd') + '">' + px(f.lo) + '–' + px(f.hi) + '</span>'; }) + '</span></div></div>';
    h += '<div class="card"><h3>' + t('periodLevels') + '</h3><div class="kv">' + [['PDH', 'PDL'], ['PWH', 'PWL'], ['PMH', 'PML'], ['asia_H', 'asia_L'], ['london_H', 'london_L'], ['newyork_H', 'newyork_L']].map(function (p) {
      return '<span>' + p[0].replace('_H', '') + ' H / L</span><span>' + px(per[p[0]]) + ' / ' + px(per[p[1]]) + '</span>'; }).join('') + '</div></div>';
    h += '<div class="card"><h3>' + t('recentEvents', { tf: tf }) + '</h3><table class="t"><tr><th>' + t('time') + '</th><th>' + t('type') + '</th><th>' + t('dir') + '</th><th class="n">' + t('colLevel') + '</th></tr>' +
      ((s.son_hadiseler || []).slice().reverse().map(function (e) { return '<tr><td>' + esc(String(e.t || '').replace('T', ' ').slice(0, 16)) + '</td><td>' + esc(e.type) + '</td><td class="' + (e.dir > 0 ? 'gn' : 'rd') + '">' + (e.dir > 0 ? '↑' : '↓') + '</td><td class="n">' + px(e.level) + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="muted">—</td></tr>') + '</table></div>';
    h += '<div class="card"><h3>' + t('eventHist', { tf: tf }) + '</h3><table class="t"><tr><th>' + t('type') + '</th><th class="n">n</th><th class="n">' + t('win') + '</th><th class="n">' + t('colBase') + '</th><th></th></tr>' +
      ((s.stats || []).map(function (e) { return '<tr><td>' + e.type + '</td><td class="n">' + num(e.n) + '</td><td class="n">' + pct(e.win) + '</td><td class="n">' + pct(e.baza) + '</td><td>' + tagV(e.valid) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">—</td></tr>') +
      '</table><div class="note">' + t('ictNote', { olcu: esc(tx(((s.stats || [])[0] || {}).olcu || t('tripleDefault'))) }) + '</div></div></div>';
    return h;
  }

  function oiQuad(q) {
    if (!q) return '—';
    var k = 'oi_' + q;
    var lab = t(k);
    return lab === k ? q : lab;
  }

  function pFlow() {
    var f = M().flow || {}; var mp = f.max_pain;
    var h = '<div class="grid"><div class="card"><h3>' + t('flowComment') + '</h3>' + ((f.serh || []).map(function (s) { return '<div>• ' + esc(tx(s)) + '</div>'; }).join('') || '<div class="empty">—</div>') +
      '<div class="note">' + t('lastClosedHour', { h: esc(String(f.hour || '').replace('T', ' ')) }) + '</div></div>';
    h += '<div class="card"><h3>' + t('indicators') + '</h3><div class="kv"><span>' + t('mf1h') + '</span><span class="' + ((f.mf_usd || 0) >= 0 ? 'gn' : 'rd') + '">' + num((f.mf_usd || 0) / 1e6, 1) + ' ' + t('mlnUsd') + '</span>' +
      '<span>' + t('spotDelta') + '</span><span>' + num(f.spot_delta, 1) + ' BTC</span><span>' + t('oiChg') + '</span><span>' + pct(f.oi_chg, 2) + '</span><span>' + t('oiQuad') + '</span><span>' + esc(oiQuad(f.oi_quadrant)) + '</span>' +
      '<span>' + t('funding') + '</span><span>' + (f.funding != null ? (100 * f.funding).toFixed(4) + '%' : '—') + ' (' + t('pctile', { p: pct(f.funding_pctile) }) + ')</span>' +
      '<span>' + t('topTrader') + '</span><span>' + num(f.top_pos, 3) + '</span><span>' + t('crowd') + '</span><span>' + num(f.crowd, 3) + '</span>' +
      '<span>' + t('topVsCrowd') + '</span><span>' + num(f.top_vs_crowd, 2) + '</span><span>' + t('taker') + '</span><span>' + num(f.taker, 3) + ' (' + t('pctile', { p: pct(f.taker_pctile) }) + ')</span></div></div>';
    h += '<div class="card"><h3>' + t('deribitMp') + '</h3>' + (mp ? '<div class="kv"><span>' + t('nearest', { exp: esc(mp.nearest.expiry) }) + '</span><span><b>' + px(mp.nearest.max_pain) + '</b> (' + sgn(mp.nearest.dist_pct, 1) + '%) · P/C ' + num(mp.nearest.pcr_oi, 2) + '</span>' +
      '<span>' + t('largestOi', { exp: esc(mp.largest.expiry) }) + '</span><span><b>' + px(mp.largest.max_pain) + '</b> (' + sgn(mp.largest.dist_pct, 1) + '%) · ' + num(mp.largest.oi_btc) + ' BTC</span></div>' : '<div class="empty">' + t('noDeribit') + '</div>') +
      '<div class="note">' + t('mpNote') + '</div></div></div>';
    return h;
  }

  function pLiq() {
    var l = M().liquidation || {}; var cl = (l.clusters || []).slice().sort(function (a, b) { return b.price - a.price; });
    var price = C().price;
    var h = '<div class="card"><h3>' + t('liqTitle') + '</h3>';
    if (!cl.length) h += '<div class="empty">' + t('noCluster') + '</div>';
    else h += '<table class="t"><tr><th>' + t('side') + '</th><th class="n">' + t('price') + '</th><th class="n">' + t('dist') + '</th><th>' + t('density') + '</th></tr>' + cl.map(function (c) {
      return '<tr><td class="' + (c.side === 'long_liq' ? 'rd' : 'gn') + '">' + (c.side === 'long_liq' ? t('longLiq') : t('shortLiq')) + '</td><td class="n">' + px(c.price) + '</td><td class="n">' + sgn(100 * (c.price / price - 1), 2) + '%</td><td style="min-width:120px"><div class="bar"><i style="width:' + Math.round(100 * c.density) + '%;background:' + (c.side === 'long_liq' ? '#f85149' : '#3fb950') + '"></i></div></td></tr>';
    }).join('') + '</table>';
    h += '<div class="note">' + t('liqNote') + '</div></div>';
    return h;
  }

  function pScen() {
    var sc = M().scenarios || {};
    var h = '<div class="grid"><div class="card"><h3>' + t('scen24') + '</h3>';
    h += (sc.active || []).length ? '<table class="t"><tr><th>' + t('time') + '</th><th>' + t('scenario') + '</th><th>' + t('dir') + '</th><th>' + t('horizon') + '</th><th>' + t('history') + '</th></tr>' + sc.active.map(function (a) {
      return '<tr><td>' + esc(String(a.t || '').replace('T', ' ').slice(0, 16)) + '</td><td><b>' + esc(tx(a.scenario)) + '</b><br><span class="muted" style="font-size:.85em">' + esc(tx(a.doc || '')) + '</span></td><td class="' + (a.dir > 0 ? 'gn' : 'rd') + '">' + (a.dir > 0 ? '↑' : '↓') + '</td><td>' + t('hours', { n: a.horizon_h }) + '</td><td>' +
        (a.hist ? pct(a.hist.win) + ' vs ' + pct(a.hist.baza) + ' (n=' + a.hist.n + ') ' + tagV(a.hist.valid) : '—') + '</td></tr>'; }).join('') + '</table>' : '<div class="empty">' + t('noScen24') + '</div>';
    h += '</div><div class="card"><h3>' + t('scenJournal') + '</h3><div class="tw"><table class="t"><tr><th>' + t('scenario') + '</th><th>' + t('horizon') + '</th><th class="n">n</th><th class="n">' + t('realized') + '</th><th class="n">' + t('colBase') + '</th><th></th></tr>' +
      (sc.stats || []).map(function (s) { return '<tr><td title="' + esc(tx(s.doc || '')) + '">' + esc(tx(s.scenario)) + '</td><td>' + t('hours', { n: s.horizon_h }) + '</td><td class="n">' + num(s.n) + '</td><td class="n">' + pct(s.win) + '</td><td class="n">' + pct(s.baza) + '</td><td>' + tagV(s.valid) + '</td></tr>'; }).join('') +
      '</table></div><div class="note">' + t('scenNote') + '</div></div></div>';
    return h;
  }

  function pStat() {
    var st = S.stats;
    if (!st) return '<div class="card empty">' + (S.statsErr ? t('statsFail', { err: esc(S.statsErr) }) : t('statsLoad')) + '</div>';
    var ez = EVAL[S.tf];
    var rows = (st.targets || []).filter(function (x) { return x.eval_tf === ez; }).sort(function (a, b) { return (b.lift || 0) - (a.lift || 0); });
    var h = '<div class="card"><h3>' + t('targetJournal', { tf: ez }) + '</h3><div class="tw"><table class="t"><tr><th>' + t('source') + '</th><th>' + t('kind') + '</th><th>' + t('colLevel') + '</th><th class="n">n</th><th class="n">' + t('reached') + '</th><th class="n">' + t('ci') + '</th><th class="n">' + t('colBase') + '</th><th class="n">' + t('colLift') + '</th><th class="n">' + t('avgDist') + '</th></tr>' +
      rows.map(function (x) { var ok = x.n >= 100 && x.ci_lo > x.expected && x.lift >= 1.05; return '<tr><td>' + esc(x.source) + '</td><td>' + esc(x.kind) + '</td><td>' + esc(levelLabel(x.level)) + '</td><td class="n">' + num(x.n) + '</td><td class="n">' + pct(x.hit_rate) + '</td><td class="n muted">' + pct(x.ci_lo) + '–' + pct(x.ci_hi) + '</td><td class="n">' + pct(x.expected) + '</td><td class="n ' + (ok ? 'gn' : x.lift < 0.97 ? 'rd' : '') + '"><b>' + num(x.lift, 2) + '</b></td><td class="n">' + num(x.median_dist_atr, 2) + ' ATR</td></tr>'; }).join('') +
      '</table></div></div>';
    h += '<div class="grid" style="margin-top:12px"><div class="card"><h3>' + t('predJournal') + '</h3><table class="t"><tr><th>TF</th><th class="n">n</th><th class="n">' + t('colHit') + '</th><th class="n">' + t('colBase') + '</th><th class="n">' + t('frequrd') + '</th></tr>' +
      (st.predictions || []).slice().sort(function (a, b) { return TFS.indexOf(a.tf) - TFS.indexOf(b.tf); }).map(function (p) { return '<tr><td>' + p.tf + '</td><td class="n">' + num(p.n) + '</td><td class="n ' + (p.accuracy > p.baseline_majority ? 'gn' : 'rd') + '">' + pct(p.accuracy, 1) + '</td><td class="n">' + pct(p.baseline_majority, 1) + '</td><td class="n">' + pct(p.freq_up) + ' / ' + pct(p.freq_range) + ' / ' + pct(p.freq_down) + '</td></tr>'; }).join('') + '</table></div>';
    var ev = (st.events || []).filter(function (e) { return e.tf === (S.tf === '1s' ? '1m' : S.tf); });
    h += '<div class="card"><h3>' + t('ictEvents', { tf: (S.tf === '1s' ? '1m' : S.tf) }) + '</h3><table class="t"><tr><th>' + t('type') + '</th><th class="n">n</th><th class="n">' + t('win') + '</th><th class="n">' + t('loss') + '</th><th class="n">' + t('colBase') + '</th></tr>' +
      (ev.map(function (e) { return '<tr><td>' + e.type + '</td><td class="n">' + num(e.n) + '</td><td class="n">' + pct(e.win) + '</td><td class="n">' + pct(e.loss) + '</td><td class="n">' + pct(e.base_win) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">—</td></tr>') + '</table></div></div>';
    h += '<div class="note">' + t('statNote', { ago: ago(st.generated) }) + (st.note ? ' ' + esc(tx(st.note)) : '') + '</div>';
    return h;
  }

  function pAbout() {
    var cal = (C() && C().calibration) || {};
    return '<div class="grid"><div class="card"><h3>' + t('howBuilt') + '</h3><div class="note" style="font-size:.92em;color:#c9d1d9">' + t('aboutBody') + '</div></div>' +
      '<div class="card"><h3>' + t('calState') + '</h3><table class="t"><tr><th>TF</th><th class="n">n</th><th class="n">' + t('brierCal') + '</th><th class="n">' + t('brierBase') + '</th><th></th></tr>' +
      TFS.map(function (tf) { var c = cal[tf]; if (!c) return ''; return '<tr><td>' + tf + '</td><td class="n">' + num(c.n) + '</td><td class="n">' + num(c.brier_cal, 4) + '</td><td class="n">' + num(c.brier_base, 4) + '</td><td>' + (c.ok ? (c.works ? '<span class="tag ok">' + t('calWorks') + '</span>' : '<span class="tag no">' + t('calFail') + '</span>') : '<span class="tag no">' + esc(tx(c.sebeb || t('none'))) + '</span>') + '</td></tr>'; }).join('') +
      '</table><div class="note">' + t('calNote') + '</div></div>' +
      '<div class="card"><h3>' + t('honestLimits') + '</h3><div class="note" style="font-size:.92em">' + t('aboutLimits') + '</div></div></div>';
  }


  // ---------------------------------------------------------------- Konus: diapazon proqnozu (evol_emp), brauzerdə hesablanır
  // EWMA vol (halflife 30 dəq, 1m log gəlir) × √h × empirik standartlaşdırılmış kvantillər (BTCUSDT perp, son ~6 ay, walk-forward).
  var CONE_H = [5, 10, 15, 20, 30, 60], CONE_Q = [5, 10, 25, 50, 75, 90, 95];
  var CONE_Z = {"5": [-1.57907, -1.1558, -0.56746, -0.00382, 0.55498, 1.15787, 1.60315], "10": [-1.57051, -1.1468, -0.56565, -0.00752, 0.55649, 1.15203, 1.59897], "15": [-1.58405, -1.14842, -0.56216, -0.00867, 0.55462, 1.15287, 1.59791], "20": [-1.58562, -1.15161, -0.56693, -0.00638, 0.55602, 1.15207, 1.59856], "30": [-1.59556, -1.15952, -0.56831, -0.00411, 0.55841, 1.15006, 1.60644], "60": [-1.6369, -1.17301, -0.57043, -0.00298, 0.55967, 1.1695, 1.63215]};
  // walk-forward test (2026-04..2026-10, n=61 632 hər ufuqda): örtük 80%/90%, uncond-a qarşı pinball üstünlüyü %
  var CONE_CAL = { 5: [0.8007, 0.8999, 7.24], 10: [0.8002, 0.8985, 6.86], 15: [0.8009, 0.899, 6.53], 20: [0.7999, 0.8991, 6.41], 30: [0.7989, 0.8976, 6.21], 60: [0.795, 0.8964, 5.35] };
  var CONE = { t: 0, err: null, last: null, vol: null, asof: null, q: null, hist: null, timer: null };
  function loadCone() {
    fetch(API + '/klines_1m.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () {
        return fetch('https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1m&limit=1500', { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      })
      .then(function (k) {
        k = k.slice(0, -1); // açıq (bitməmiş) şam çıxarılır
        if (k.length < 200) throw new Error(t('coneFew'));
        var a = 1 - Math.pow(0.5, 1 / 30), num_ = 0, den = 0, prev = null;
        for (var i = 0; i < k.length; i++) {
          var c = +k[i][4];
          if (prev != null) { var r = Math.log(c / prev); num_ = num_ * (1 - a) + r * r; den = den * (1 - a) + 1; }
          prev = c;
        }
        var v = Math.sqrt(num_ / den), p = +k[k.length - 1][4], q = {};
        CONE_H.forEach(function (h) { q[h] = CONE_Z[h].map(function (z) { return p * Math.exp(v * Math.sqrt(h) * z); }); });
        CONE.t = Date.now(); CONE.err = null; CONE.last = p; CONE.vol = v; CONE.asof = k[k.length - 1][0] + 60000; CONE.q = q;
        CONE.hist = k.slice(-90).map(function (x) { return [x[0] + 60000, +x[4]]; });
        if (S.tab === 'konus') renderPanel();
      })
      .catch(function (e) { CONE.err = e.message || String(e); if (S.tab === 'konus') renderPanel(); });
    if (!CONE.timer) CONE.timer = setInterval(function () { if (S.tab === 'konus' && !document.hidden) loadCone(); }, 60000);
  }
  function coneSvg() {
    var W = 760, Hh = 300, L = 8, R = 70, T = 10, B = 24, hist = CONE.hist, t0 = hist[0][0], t1 = CONE.asof + 60 * 60000;
    var lo = Infinity, hi = -Infinity;
    hist.forEach(function (x) { lo = Math.min(lo, x[1]); hi = Math.max(hi, x[1]); });
    CONE_H.forEach(function (h) { lo = Math.min(lo, CONE.q[h][0]); hi = Math.max(hi, CONE.q[h][6]); });
    var pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
    function X(tm) { return L + (W - L - R) * (tm - t0) / (t1 - t0); }
    function Y(p) { return T + (Hh - T - B) * (hi - p) / (hi - lo); }
    var pts = [[CONE.asof, null]].concat(CONE_H.map(function (h) { return [CONE.asof + h * 60000, h]; }));
    function val(pt, j) { return pt[1] == null ? CONE.last : CONE.q[pt[1]][j]; }
    function band(a, b, col) {
      var up = pts.map(function (pt) { return X(pt[0]).toFixed(1) + ',' + Y(val(pt, b)).toFixed(1); });
      var dn = pts.slice().reverse().map(function (pt) { return X(pt[0]).toFixed(1) + ',' + Y(val(pt, a)).toFixed(1); });
      return '<polygon points="' + up.concat(dn).join(' ') + '" fill="' + col + '"/>';
    }
    var s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;height:auto;display:block" role="img" aria-label="' + esc(t('coneAria')) + '">';
    for (var g = 0; g <= 4; g++) { var gp = lo + (hi - lo) * g / 4; s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(gp) + '" y2="' + Y(gp) + '" stroke="#21262d"/><text x="' + (W - R + 4) + '" y="' + (Y(gp) + 4) + '" fill="#8b949e" font-size="11">' + num(gp, 0) + '</text>'; }
    s += band(0, 6, 'rgba(56,139,253,.15)') + band(1, 5, 'rgba(56,139,253,.22)') + band(2, 4, 'rgba(56,139,253,.32)');
    s += '<polyline fill="none" stroke="#58a6ff" stroke-dasharray="4 3" points="' + pts.map(function (pt) { return X(pt[0]).toFixed(1) + ',' + Y(val(pt, 3)).toFixed(1); }).join(' ') + '"/>';
    s += '<polyline fill="none" stroke="#e6edf3" stroke-width="1.5" points="' + hist.map(function (x) { return X(x[0]).toFixed(1) + ',' + Y(x[1]).toFixed(1); }).join(' ') + '"/>';
    s += '<line x1="' + X(CONE.asof) + '" x2="' + X(CONE.asof) + '" y1="' + T + '" y2="' + (Hh - B) + '" stroke="#30363d"/>';
    CONE_H.forEach(function (h) { var x = X(CONE.asof + h * 60000); s += '<text x="' + x + '" y="' + (Hh - 6) + '" fill="#8b949e" font-size="11" text-anchor="middle">+' + h + '</text>'; });
    s += '<text x="' + (L + 2) + '" y="' + (Hh - 6) + '" fill="#8b949e" font-size="11">' + t('coneAgo90') + '</text></svg>';
    return s;
  }
  function pCone() {
    var ban = '<div class="banner">' + t('coneBan') + (t('coneBanSub') ? '<div style="font-weight:400;font-size:.88em;margin-top:3px">' + t('coneBanSub') + '</div>' : '') + '</div>';
    if (CONE.err && !CONE.q) return ban + '<div class="banner">' + t('coneFail', { err: esc(CONE.err) }) + '</div>';
    if (!CONE.q) return ban + '<div class="card"><div class="note">' + t('coneLoad') + '</div></div>';
    var rows = CONE_H.map(function (h) {
      var q = CONE.q[h];
      return '<tr><td>' + t('coneMin', { n: h }) + '</td>' + q.map(function (x, j) { return '<td class="n"' + (j === 3 ? ' style="color:var(--wh);font-weight:600"' : '') + '>' + num(x, 0) + '</td>'; }).join('') +
        '<td class="n">±' + (100 * (q[5] - q[1]) / 2 / CONE.last).toFixed(2) + '%</td></tr>';
    }).join('');
    var cal = CONE_H.map(function (h) { var c = CONE_CAL[h]; return '<tr><td>' + t('coneMin', { n: h }) + '</td><td class="n">' + pct(c[0], 1) + '</td><td class="n">' + pct(c[1], 1) + '</td><td class="n">+' + c[2].toFixed(1) + '%</td></tr>'; }).join('');
    var stale = CONE.err ? ' <span class="tag no">' + t('coneStale') + '</span>' : '';
    return ban +
      '<div class="grid"><div class="card" style="grid-column:1/-1"><h3>' + t('coneTitle') + stale + '</h3>' +
      '<div class="note">' + t('coneMeta', { px: num(CONE.last, 1), vol: (CONE.vol * 1e4).toFixed(2), ago: ago(new Date(CONE.t).toISOString()) }) + '</div>' +
      coneSvg() + '<div class="note">' + t('coneBands') + '</div></div>' +
      '<div class="card" style="grid-column:1/-1"><h3>' + t('coneQTable') + '</h3><div style="overflow-x:auto"><table class="t"><tr><th>' + t('horizonCol') + '</th>' +
      CONE_Q.map(function (q) { return '<th class="n">' + q + '%</th>'; }).join('') + '<th class="n">80% ±</th></tr>' + rows + '</table></div></div>' +
      '<div class="card"><h3>' + t('coneCal') + '</h3><table class="t"><tr><th>' + t('horizonCol') + '</th><th class="n">' + t('cover80') + '</th><th class="n">' + t('cover90') + '</th><th class="n">' + t('vsUncond') + '</th></tr>' + cal + '</table>' +
      '<div class="note">' + t('coneCalNote') + '</div></div>' +
      '<div class="card"><h3>' + t('coneMethod') + '</h3><div class="note" style="font-size:.92em">' + t('coneMethodBody') + '</div></div></div>';
  }

  function renderPanel() {
    var el = $('panel');
    if (S.tab === 'konus') { if (!CONE.t && !CONE.err) loadCone(); try { el.innerHTML = pCone(); } catch (e) { el.innerHTML = '<div class="banner">' + t('panelErr', { msg: esc(e.message) }) + '</div>'; } return; }
    if (S.tab === 'edge') { if (!EDGE && !EDGE_ERR) loadEdge(); el.innerHTML = pEdge(); return; }
    if (!C()) { el.innerHTML = noData(); return; }
    var f = { konsensus: pKonsensus, tf: pTF, vp: pVP, ict: pICT, flow: pFlow, liq: pLiq, ssenari: pScen, stat: pStat, haqqinda: pAbout }[S.tab] || pKonsensus;
    try { el.innerHTML = f(); } catch (e) { el.innerHTML = '<div class="banner">' + t('panelErr', { msg: esc(e.message) }) + '</div>'; if (window.console) console.error(e); }
  }

  // ---------------------------------------------------------------- Edge Finder (statik kalibrasiya, data/edge_calibration.json)
  var EDGE = null, EDGE_ERR = null;
  function loadEdge() {
    fetch('data/edge_calibration.json?t=' + Math.floor(Date.now() / 600000)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { EDGE = j; EDGE_ERR = null; if (S.tab === 'edge') renderPanel(); })
      .catch(function (e) { EDGE_ERR = e.message; if (S.tab === 'edge') renderPanel(); });
  }
  function vBadge(v) {
    var m = { 'EDGE': ['ok', t('vEdge')], 'NO EDGE': ['no', t('vNo')], 'UNRELIABLE': ['bad', t('vUnrel')] }[v] || ['no', v || '—'];
    return '<span class="tag ' + m[0] + '">' + m[1] + '</span>';
  }
  function ciBar(r) {
    if (!r || !r.n) return '<span class="muted">' + t('noEvent') + '</span>';
    var L = function (x) { return Math.max(0, Math.min(100, 100 * x)).toFixed(1) + '%'; };
    return '<div class="ebar" title="' + esc(t('ciTitle')) + '">' +
      '<i class="eci" style="left:' + L(r.ci_lo) + ';width:' + (100 * (r.ci_hi - r.ci_lo)).toFixed(1) + '%"></i>' +
      '<i class="ept" style="left:' + L(r.pct) + '"></i>' + (r.base != null ? '<i class="ebs" style="left:' + L(r.base) + '"></i>' : '') + '</div>';
  }
  function pEdge() {
    if (!EDGE) return EDGE_ERR ? '<div class="banner">' + t('edgeFail', { err: esc(EDGE_ERR) }) + '</div>' : '<div class="empty">' + t('noDataLoad') + '</div>';
    var m = EDGE.meta || {}, rows = EDGE.rows || [];
    var live = rows.filter(function (r) { return r.live; });
    var h = '<div class="verdict">' + t('edgePlain') + '</div>';
    h += '<div class="grid" style="margin-top:12px"><div class="card"><h3>' + t('edgeLiveQ') + '</h3>' +
      (live.length ? live.map(function (r) { return '<div class="zone"><span>' + esc(tx(r.oos.label)) + '</span>' + vBadge(r.oos.verdict) + '</div>'; }).join('') : '<div class="empty">' + t('noCombo') + '</div>') +
      '<div class="note">' + t('edgeLiveNote', { bar: esc(m.last_bar_utc), px: px(m.live_price), imb: esc(m.live_book_imb10), built: esc(m.built_utc), ago: ago((m.built_utc || '').replace(' ', 'T')) }) + '</div></div>' +
      '<div class="card"><h3>' + t('howRead') + '</h3><div class="kv"><span>OOS</span><span>' + t('oosHelp', { oos: esc((m.oos || []).join(' → ')), book: esc((m.book_oos || []).join(' → ')) }) + '</span>' +
      '<span>Train</span><span>' + t('trainHelp', { train: esc((m.train || []).join(' → ')) }) + '</span><span>EDGE</span><span>' + t('edgeHelp') + '</span>' +
      '<span>Net bp</span><span>' + t('netBpHelp') + '</span><span>PREREG</span><span style="word-break:break-all">sha256 ' + esc(m.prereg_sha256) + '</span></div></div></div>';
    h += '<div class="card" style="margin-top:12px"><h3>' + t('edgeTable') + '</h3><div class="tw"><table><thead><tr><th>' + t('comboCol') + '</th><th>n</th><th>' + t('of100') + '</th><th>' + t('colBase') + '</th><th>' + t('colLift') + '</th><th style="min-width:160px">' + t('ciBase') + '</th><th>' + t('netBp') + '</th><th>' + t('train') + '</th><th>' + t('forwardLive') + '</th><th>' + t('verdict') + '</th><th>' + t('now') + '</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var o = r.oos, trn = r.train, f = r.forward;
        return '<tr><td>' + esc(tx(o.label)) + '</td><td>' + o.n + '</td><td><b>' + (o.pct == null ? '—' : Math.round(100 * o.pct)) + '</b></td><td>' + (o.base == null ? '—' : Math.round(100 * o.base)) + '</td><td>' +
          (o.lift == null ? '—' : o.lift.toFixed(2)) + '</td><td>' + ciBar(o) + '</td><td>' + (o.net_bp == null ? '—' : sgn(o.net_bp, 1)) + '</td><td class="muted">' + (trn.pct == null ? '—' : Math.round(100 * trn.pct) + ' / ' + Math.round(100 * trn.base) + ' (n ' + trn.n + ')') + '</td><td class="muted">' +
          (f && f.n ? Math.round(100 * f.pct) + ' (n ' + f.n + ')' : t('collecting')) + '</td><td>' + vBadge(o.verdict) + '</td><td>' + (r.live ? '<span class="tag ok">' + t('active') + '</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="note">' + t('edgeBarNote') + '</div></div>';
    h += '<div class="card" style="margin-top:12px"><h3>' + t('honestNotes') + '</h3><ul class="note" style="padding-left:18px">' +
      '<li>' + t('edgeNote1') + '</li>' +
      '<li>' + t('edgeNote2') + '</li>' +
      '<li>' + t('edgeNote3') + '</li>' +
      '<li>' + t('edgeNote4', { d: esc(m.forward_start) }) + '</li></ul></div>';
    return h;
  }

  // ---------------------------------------------------------------- start
  if (!I18N) { document.body.insertAdjacentHTML('afterbegin', '<div class="banner">i18n missing</div>'); return; }
  buildControls(); initChart(); renderStatus(); renderPanel();
  if (S.tab === 'stat') loadStats();
  load(); setInterval(load, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
