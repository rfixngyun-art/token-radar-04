// Token Radar dashboard: renders window.RADAR5 with no network.
(function () {
  var D = window.RADAR5;
  if (!D) { document.getElementById('strip').textContent = 'No data: data.js did not load.'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var fmt$ = function (n) {
    var s = '$' + String(Math.trunc(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return n < 0 ? '-' + s : s;
  };
  var fmtN = function (n) { return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rows = D.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function sha(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
  }

  function selfCheck() {
    var seen = sha(JSON.stringify(rows));
    return seen.slice(0, 8) === D.board_sha256.slice(0, 8) ? 'self-check PASS' : 'self-check MISMATCH';
  }

  $('strip').innerHTML =
    'board sha256 <b>' + esc(D.board_sha256.slice(0, 16)) + '&hellip;</b><br>' +
    'dossier ' + fmtN(D.dossier_bytes) + ' bytes &middot; ' + D.rows.length + ' rows<br>' +
    'as of ' + esc(D.as_of) + ' &middot; ' + esc(D.source) + '<br>' +
    '<span class="check">' + selfCheck() + '</span> &middot; model ' + esc(D.model_version);

  $('kpis').innerHTML = [
    [fmt$(rows[0].expected_value_usd), 'top expected value'],
    [fmtN(D.counts.board) + ' rows', 'ranked pre-token'],
    [D.verdict_counts.farm + ' farm', D.verdict_counts.thin + ' thin, ' + D.verdict_counts.skip + ' skip'],
    ['x' + D.value_tests.loo, 'value miss LOO'],
    ['x' + D.value_tests.walk_forward, 'value miss walk-forward'],
    [D.odds.brier_held_out, 'odds Brier (base ' + D.odds.brier_base + ')'],
  ].map(function (k) { return '<div class="kpi"><div class="v">' + k[0] + '</div><div class="k">' + k[1] + '</div></div>'; }).join('');

  document.querySelectorAll('[data-bind]').forEach(function (el) {
    var map = { loo: 'x' + D.value_tests.loo, wf: 'x' + D.value_tests.walk_forward, sloo: 'x' + D.value_tests.starter_loo, swf: 'x' + D.value_tests.starter_walk_forward, brier: D.odds.brier_held_out, bbase: D.odds.brier_base };
    el.textContent = map[el.getAttribute('data-bind')] || '';
  });

  var cats = {}, chains = {};
  rows.forEach(function (r) { if (r.category) cats[r.category] = 1; r.chains.forEach(function (c) { chains[c] = 1; }); });
  Object.keys(cats).sort().forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('fcat').appendChild(o); });
  Object.keys(chains).sort().forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('fchain').appendChild(o); });

  var state = { q: '', cat: '', verdict: '', chain: '', sort: 'expected', compare: [] };

  function filtered() {
    var q = state.q.toLowerCase();
    var list = rows.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.verdict && r.verdict !== state.verdict) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var key = { expected: 'expected_value_usd', fitted: 'fitted_value_usd', odds: 'launch_odds', tvl: 'tvl_usd', age: 'age_days', net: 'net_usd', top50: 'top50_stability' }[state.sort] || 'expected_value_usd';
    list.sort(function (a, b) {
      var av = a[key] == null ? -1 : a[key];
      var bv = b[key] == null ? -1 : b[key];
      return bv - av || a.rank - b.rank;
    });
    return list;
  }

  function pill(verdict) { return '<span class="pill ' + verdict + '">' + verdict + '</span>'; }

  function renderBoard() {
    var list = filtered();
    var h = '<table><thead><tr><th>#</th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Fitted value</th><th class="num">Odds</th><th class="num">Expected</th><th class="num">Rank range</th><th class="num">Top-50</th><th>Verdict</th><th class="num">Farm net</th><th></th></tr></thead><tbody>';
    list.forEach(function (r) {
      var checked = state.compare.indexOf(r.slug) >= 0 ? ' checked' : '';
      h += '<tr><td class="num">' + r.rank + '</td>' +
        '<td><a href="#p=' + esc(r.slug) + '">' + esc(r.name) + '</a><br><span class="small">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '') + '</td>' +
        '<td class="num">' + fmt$(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmt$(r.fitted_value_usd) + '</td>' +
        '<td class="num">' + r.launch_odds.toFixed(2) + ' <span class="small">(' + r.odds_lo.toFixed(2) + '&ndash;' + r.odds_hi.toFixed(2) + ')</span></td>' +
        '<td class="num"><b>' + fmt$(r.expected_value_usd) + '</b></td>' +
        '<td class="num">' + r.rank_lo + '&ndash;' + r.rank_hi + '</td>' +
        '<td class="num">' + Math.round(r.top50_stability * 100) + '%</td>' +
        '<td>' + pill(r.verdict) + '</td>' +
        '<td class="num">' + fmt$(r.net_usd) + '</td>' +
        '<td><input type="checkbox" data-cmp="' + esc(r.slug) + '"' + checked + ' aria-label="Compare ' + esc(r.slug) + '"></td></tr>';
    });
    h += '</tbody></table><p class="small">' + list.length + ' rows. Rank and odds ranges come from 100 bootstrap refits of both fitted halves; top-50 is the share of refits in which the row stays in the top 50.</p>';
    $('boardWrap').innerHTML = h;
    $('boardWrap').querySelectorAll('input[data-cmp]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var s = cb.getAttribute('data-cmp');
        if (cb.checked) { if (state.compare.length < 2) state.compare.push(s); else { cb.checked = false; return; } }
        else state.compare = state.compare.filter(function (x) { return x !== s; });
        updateCompareBtn();
      });
    });
  }

  function updateCompareBtn() {
    var b = $('compareBtn');
    b.textContent = 'Compare (' + state.compare.length + ')';
    b.disabled = state.compare.length !== 2;
  }

  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { $('detailWrap').innerHTML = '<div class="note">No ranked protocol with slug ' + esc(slug) + '.</div>'; return; }
    var f = r.farm;
    var steps = f.steps.map(function (s) { return '<li><b>Day ' + s.day + '.</b> ' + esc(s.text) + ' <span class="small">Gas $' + s.spendUsd + ' &middot; ' + s.minutes + ' min &middot; ' + s.tx + ' tx</span></li>'; }).join('');
    var peers = r.peers.map(function (p) {
      return '<tr><td>' + esc(p.name) + (p.same_group ? ' <span class="small">(same group)</span>' : '') + '</td><td class="num">' + fmt$(p.tvl_usd) + '</td><td class="num">' + fmt$(p.mcap_usd) + '</td><td class="num">' + p.multiple.toFixed(2) + 'x</td></tr>';
    }).join('');
    $('detailWrap').innerHTML =
      '<h2>' + esc(r.name) + ' <span class="small">#' + r.rank + ' &middot; ' + esc(r.slug) + '</span></h2>' +
      '<div class="note">' + esc(r.explain) + '</div>' +
      '<div class="grid"><div class="card"><h3>Model</h3>' +
      '<p>Fitted value <b>' + fmt$(r.fitted_value_usd) + '</b> from the size curve on ' + fmt$(r.tvl_usd) + ' TVL. ' +
      'Launch odds <b>' + r.launch_odds.toFixed(2) + '</b> (bootstrap range ' + r.odds_lo.toFixed(2) + '&ndash;' + r.odds_hi.toFixed(2) + '). ' +
      'Expected value <b>' + fmt$(r.expected_value_usd) + '</b>.</p>' +
      '<p>Rank range <b>' + r.rank_lo + '&ndash;' + r.rank_hi + '</b> across 100 refits; top-50 stability <b>' + Math.round(r.top50_stability * 100) + '%</b>.</p>' +
      '<p>At twice the TVL the fitted value would be ' + fmt$(r.tvl_double_usd) + '; at half the TVL, ' + fmt$(r.tvl_half_usd) + '. ' +
      'Age ' + (r.age_days == null ? 'unrecorded' : r.age_days + ' days') + '; 7-day change ' + (r.change_7d == null ? 'unreported' : r.change_7d.toFixed(1) + '%') + '.</p></div>' +
      '<div class="card"><h3>Farm plan — ' + pill(r.verdict) + '</h3>' +
      '<p>Expected airdrop ' + fmt$(f.expected_airdrop_usd) + ' against ' + fmt$(f.gas_usd) + ' gas and ' + fmt$(f.time_cost_usd) + ' of time over ' + f.hold_days + ' days on $' + fmtN(f.capital_usd) + ' capital. ' +
      'Net ' + fmt$(r.net_usd) + ' (' + fmt$(r.net_per_hour_usd) + '/hour). T-bill on the same capital would pay ' + fmt$(f.tbill_usd) + '.</p>' +
      '<p>' + (r.gas_stable ? 'The verdict survives gas doubling.' : 'The verdict flips if gas doubles — it is close to the line.') + '</p></div></div>' +
      '<h3>Farm steps</h3><ol>' + steps + '</ol>' +
      '<h3>Nearest traded comparables</h3><p class="small">The three traded tokens nearest in size, preferring the protocol\u2019s own broad group, with their actual market-cap/TVL multiples. The fitted value is the curve through all 128 traded tokens, not these three alone.</p>' +
      '<table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Multiple</th></tr></thead><tbody>' + peers + '</tbody></table>' +
      '<p><a href="#">&larr; Back to the board</a></p>';
  }

  function renderLedger() {
    var h = '<table><thead><tr><th>Protocol</th><th>Category</th><th>Lane</th><th>Note</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Multiple</th><th class="num">Rank</th></tr></thead><tbody>';
    D.ledger.forEach(function (e) {
      h += '<tr><td>' + esc(e.name) + '<br><span class="small">' + esc(e.slug) + '</span></td><td>' + esc(e.category || '') + '</td><td>' + e.lane + '</td><td>' + esc(e.note) + '</td><td class="num">' + fmt$(e.tvl_usd) + '</td><td class="num">' + (e.mcap_usd == null ? '' : fmt$(e.mcap_usd)) + '</td><td class="num">' + (e.multiple == null ? '' : e.multiple.toFixed(2) + 'x') + '</td><td class="num">' + (e.rank == null ? '' : e.rank) + '</td></tr>';
    });
    $('ledgerWrap').innerHTML = h + '</tbody></table>';
  }

  function renderLive() {
    var h = '<table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Multiple</th></tr></thead><tbody>';
    D.live.forEach(function (e) {
      h += '<tr><td>' + esc(e.name) + '<br><span class="small">' + esc(e.slug) + '</span></td><td>' + esc(e.category || '') + '</td><td>' + esc(e.chains.join(', ')) + '</td><td class="num">' + fmt$(e.tvl_usd) + '</td><td class="num">' + fmt$(e.mcap_usd) + '</td><td class="num">' + e.multiple.toFixed(2) + 'x</td></tr>';
    });
    $('liveWrap').innerHTML = h + '</tbody></table>';
  }

  function termTable(terms) {
    return '<table><thead><tr><th>Term</th><th class="num">LOO</th><th class="num">Walk-forward</th><th class="num">5-fold</th><th>Kept?</th><th>Why</th></tr></thead><tbody>' +
      terms.map(function (t) {
        return '<tr><td>' + esc(t.term) + '</td><td class="num">x' + t.loo.toFixed(2) + '</td><td class="num">x' + (t.walk_forward >= 1e8 ? 'fail' : t.walk_forward.toFixed(2)) + '</td><td class="num">x' + t.cv5.toFixed(2) + '</td><td>' + (t.kept ? '<span class="check">kept</span>' : 'dropped') + '</td><td>' + esc(t.why) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderMethod() {
    var vt = D.value_tests;
    var ot = D.odds;
    var weights = ot.weights.slice().sort(function (a, b) { return Math.abs(b.weight) - Math.abs(a.weight); }).slice(0, 18);
    var h = '<h2>Value model</h2>' +
      '<p>log10(market cap) = ' + D.curve.intercept.toFixed(4) + ' + ' + D.curve.slope.toFixed(4) + ' &times; log10(TVL) + ' + D.curve.bend.toFixed(4) + ' &times; (log10(TVL) &minus; 7.5)<sup>2</sup>, fitted on the 128 traded tokens. ' +
      'Blind miss <b>x' + vt.loo + '</b> leave-one-out, <b>x' + vt.walk_forward + '</b> walk-forward, five-fold x' + vt.cv5 + ', expanding walk-forward x' + vt.expanding_wf + ', R&sup2; ' + vt.r2 + '. ' +
      'The starter&rsquo;s flat median multiple misses x' + vt.starter_loo + ' and x' + vt.starter_walk_forward + ' on the same tests.</p>' +
      termTable(vt.terms) +
      '<h2>Launch odds</h2>' +
      '<p>Logistic model on ' + D.counts.genuine + ' genuine protocols. Held-out Brier <b>' + ot.brier_held_out + '</b> against a base-rate ' + ot.brier_base + ' (second split ' + ot.brier_split_b + ', third split ' + ot.brier_split_c + '). Features: ' + D.odds.features.join(', ') + '.</p>' +
      '<table><thead><tr><th>Feature set</th><th class="num">Brier A</th><th class="num">Brier B</th><th class="num">Brier C</th><th class="num">Base A</th><th>Kept?</th><th>Why</th></tr></thead><tbody>' +
      D.odds_tests.map(function (t) {
        return '<tr><td>' + esc(t.label) + '</td><td class="num">' + t.brier_a.toFixed(3) + '</td><td class="num">' + t.brier_b.toFixed(3) + '</td><td class="num">' + t.brier_c.toFixed(3) + '</td><td class="num">' + t.base_a.toFixed(3) + '</td><td>' + (t.kept ? '<span class="check">kept</span>' : 'dropped') + '</td><td>' + esc(t.note) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Largest odds weights</h3><table><thead><tr><th>Term</th><th class="num">Weight</th></tr></thead><tbody>' +
      weights.map(function (w) { return '<tr><td>' + esc(w.name) + '</td><td class="num">' + w.weight.toFixed(3) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="small">All ' + ot.weights.length + ' weights are in the data; the table shows the 18 largest by magnitude. Category dummies are one per category in the pool.</p>' +
      '<h3>Calibration deciles (in-sample, full odds pool)</h3><table><thead><tr><th class="num">Decile</th><th class="num">Mean predicted odds</th><th class="num">Actual token rate</th><th class="num">n</th></tr></thead><tbody>' +
      D.odds_calibration.map(function (c) { return '<tr><td class="num">' + c.decile + '</td><td class="num">' + c.mean_pred.toFixed(3) + '</td><td class="num">' + c.actual.toFixed(3) + '</td><td class="num">' + c.n + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<h2>Farm economics</h2>' +
      '<p>Expected airdrop = fitted value &times; launch odds &times; ' + (D.economics.farmer_allocation * 100) + '% farmer allocation, split over ' + fmtN(D.economics.assumed_wallets) + ' wallets. Time at $' + D.economics.time_value_usd_per_hour + '/hour; T-bill at ' + (D.economics.tbill_rate * 100) + '%.</p>' +
      '<table><thead><tr><th>Chain</th><th class="num">Gas per transaction</th></tr></thead><tbody>' +
      D.gas_table.map(function (g) { return '<tr><td>' + esc(g.chain) + '</td><td class="num">$' + g.gas_usd + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p>' + D.gas_change.rows_cheaper + ' rows run cheaper than under the old flat $1 table; ' + D.gas_change.verdict_flips + ' rows change verdict because of it. ' + D.gas_change.verdicts_stable_at_double_gas + ' of ' + D.rows.length + ' verdicts survive gas doubling.</p>' +
      '<h2>Fit notes</h2>' + D.fit_notes.map(function (n) { return '<div class="note">' + esc(n) + '</div>'; }).join('');
    $('methodWrap').innerHTML = h;
  }

  function renderCompare() {
    if (state.compare.length !== 2) { $('compareWrap').innerHTML = ''; return; }
    function col(r) {
      return '<div class="card"><h3>#' + r.rank + ' ' + esc(r.name) + '</h3>' +
        '<p>Expected <b>' + fmt$(r.expected_value_usd) + '</b> &middot; fitted ' + fmt$(r.fitted_value_usd) + ' &middot; odds ' + r.launch_odds.toFixed(2) + ' (' + r.odds_lo.toFixed(2) + '&ndash;' + r.odds_hi.toFixed(2) + ')</p>' +
        '<p>Rank range ' + r.rank_lo + '&ndash;' + r.rank_hi + ' &middot; top-50 ' + Math.round(r.top50_stability * 100) + '%</p>' +
        '<p>TVL ' + fmt$(r.tvl_usd) + ' &middot; ' + (r.category || 'no category') + ' &middot; ' + esc(r.chains.join(', ')) + '</p>' +
        '<p>Farm ' + pill(r.verdict) + ' &middot; net ' + fmt$(r.net_usd) + ' &middot; gas $' + r.farm.gas_usd + (r.gas_stable ? ' (survives gas doubling)' : ' (flips if gas doubles)') + '</p>' +
        '<p class="small">' + esc(r.explain) + '</p></div>';
    }
    $('compareWrap').innerHTML = '<div class="grid">' + col(bySlug[state.compare[0]]) + col(bySlug[state.compare[1]]) + '</div>';
  }

  function show(view) {
    var wraps = { board: 'boardWrap', ledger: 'ledgerWrap', live: 'liveWrap', method: 'methodWrap', detail: 'detailWrap', compare: 'compareWrap' };
    Object.keys(wraps).forEach(function (k) { $(wraps[k]).hidden = k !== view; });
    $('controls').style.display = view === 'board' ? '' : 'none';
    $('how').style.display = view === 'board' || view === 'detail' ? '' : 'none';
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-view') === view || (view === 'detail' && b.getAttribute('data-view') === 'board')); });
    if (view === 'board') renderBoard();
    if (view === 'ledger') renderLedger();
    if (view === 'live') renderLive();
    if (view === 'method') renderMethod();
    if (view === 'compare') renderCompare();
  }

  function route() {
    var hash = location.hash || '';
    var m = hash.match(/#p=([^&]+)/);
    var verdict = hash.match(/#verdict=([^&]+)/);
    var view = (hash.match(/#view=([^&]+)/) || [])[1];
    if (m) { renderDetail(decodeURIComponent(m[1])); show('detail'); return; }
    if (verdict) { state.verdict = verdict[1]; $('fverdict').value = verdict[1]; show('board'); return; }
    if (view === 'ledger' || view === 'live' || view === 'method') { show(view); return; }
    if (view === 'compare') { show('compare'); return; }
    show('board');
  }

  $('q').addEventListener('input', function () { state.q = $('q').value; renderBoard(); });
  $('fcat').addEventListener('change', function () { state.cat = $('fcat').value; renderBoard(); });
  $('fverdict').addEventListener('change', function () { state.verdict = $('fverdict').value; renderBoard(); });
  $('fchain').addEventListener('change', function () { state.chain = $('fchain').value; renderBoard(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; renderBoard(); });
  $('csv').addEventListener('click', function () {
    var head = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'fitted_value_usd', 'launch_odds', 'odds_lo', 'odds_hi', 'expected_value_usd', 'rank_lo', 'rank_hi', 'top50_stability', 'verdict', 'net_usd', 'gas_stable'];
    var lines = [head.join(',')];
    rows.forEach(function (r) {
      lines.push([r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '').replace(/"/g, '""') + '"', '"' + r.chains.join(';') + '"', r.tvl_usd, r.fitted_value_usd, r.launch_odds, r.odds_lo, r.odds_hi, r.expected_value_usd, r.rank_lo, r.rank_hi, r.top50_stability, r.verdict, r.net_usd, r.gas_stable].join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar-board.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('compareBtn').addEventListener('click', function () { location.hash = '#view=compare'; route(); });
  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.addEventListener('click', function () { location.hash = '#view=' + b.getAttribute('data-view'); route(); });
  });
  window.addEventListener('hashchange', route);
  $('footMeta').textContent = 'Snapshot as of ' + D.as_of + ' (' + D.source + ') · floor $' + fmtN(D.floor_usd) + ' · model ' + D.model_version + ' · ' + D.counts.protocols + ' protocols, ' + D.counts.watchlist + ' on the watchlist.';
  route();
})();
