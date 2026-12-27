/* The free tools on the guide pages (15 December 2026): the Print button, and the football squares generator
   (/football-squares-generator). Everything here runs on the visitor's device; nothing is sent anywhere. */
(function () {
  'use strict';
  Array.prototype.forEach.call(document.querySelectorAll('[data-print]'), function (b) {
    b.addEventListener('click', function () { window.print(); });
  });

  // the printable NFL bracket: blank, or with the teams the server wrote beside the seeds (worker/landing.ts)
  var sheet = document.getElementById('bracket-sheet');
  var picks = document.querySelectorAll('#bracket-pick [data-sheet]');
  if (sheet) Array.prototype.forEach.call(picks, function (b) {
    b.addEventListener('click', function () {
      sheet.classList.toggle('teams', b.getAttribute('data-sheet') === 'teams');
      Array.prototype.forEach.call(picks, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    });
  });

  var grid = document.getElementById('sqg-grid'); if (!grid) return;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'sp_squares_v1';
  var st = { size: 10, top: '', side: '', names: '', cells: [], cols: null, rows: null };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && saved.cells) st = saved; } catch (e) { /* a fresh grid */ }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode: the grid still works */ } }
  function shuffle(a) {
    var r = new Uint32Array(a.length);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (var k = 0; k < r.length; k++) r[k] = Math.floor(Math.random() * 4294967296);
    for (var i = a.length - 1; i > 0; i--) { var j = r[i] % (i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function people() { return st.names.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
  // a 5 by 5 carries two digits a row and a column, so every score still lands on a square
  function label(d, i) { if (!d) return '?'; return st.size === 10 ? String(d[i]) : d[i * 2] + ' · ' + d[i * 2 + 1]; }
  function el(cls, text) { var d = document.createElement('div'); d.className = cls; if (text != null) d.textContent = text; return d; }

  function draw() {
    var n = st.size;
    if (st.cells.length !== n * n) st.cells = new Array(n * n).fill('');
    grid.className = 'sqg-grid' + (n === 5 ? ' s5' : '');
    grid.style.gridTemplateColumns = 'auto auto repeat(' + n + ', minmax(0, 1fr))';
    grid.textContent = '';
    var top = el('sqg-team', st.top || 'Team across the top'); top.style.gridColumn = '3 / -1'; top.style.gridRow = '1';
    var side = el('sqg-team v'); side.appendChild(document.createElement('span')).textContent = st.side || 'Team down the side'; side.style.gridRow = '3 / span ' + n; side.style.gridColumn = '1';
    var corner = el('sqg-corner'); corner.style.gridColumn = '1 / span 2'; corner.style.gridRow = '1 / span 2';
    grid.appendChild(corner); grid.appendChild(top); grid.appendChild(side);
    for (var c = 0; c < n; c++) { var h = el('sqg-hd' + (st.cols ? '' : ' sqg-wait'), label(st.cols, c)); h.style.gridRow = '2'; h.style.gridColumn = String(c + 3); grid.appendChild(h); }
    for (var r = 0; r < n; r++) {
      var rh = el('sqg-hd' + (st.rows ? '' : ' sqg-wait'), label(st.rows, r)); rh.style.gridColumn = '2'; rh.style.gridRow = String(r + 3); grid.appendChild(rh);
      for (var c2 = 0; c2 < n; c2++) {
        var cell = el('sqg-c', st.cells[r * n + c2]);
        cell.contentEditable = 'true'; cell.spellcheck = false; cell.dataset.i = String(r * n + c2);
        cell.setAttribute('aria-label', 'Row ' + (r + 1) + ', column ' + (c2 + 1));
        cell.style.gridRow = String(r + 3); cell.style.gridColumn = String(c2 + 3);
        grid.appendChild(cell);
      }
    }
    $('sqg-h').textContent = (st.top && st.side) ? st.top + ' vs ' + st.side + ' squares' : 'Football squares';
    var filled = st.cells.filter(Boolean).length, total = n * n;
    $('sqg-sub').textContent = st.cols ? 'Numbers drawn. Last digit of each score, every quarter.'
      : filled === total ? 'The grid is full. Draw the numbers.' : filled + ' of ' + total + ' squares taken. Tap a square to type a name.';
    var p = people().length;
    $('sqg-count').textContent = p ? p + (p === 1 ? ' name' : ' names') + ': ' + (p > total ? 'more names than squares, so the first ' + total + ' get one each.'
      : total % p === 0 ? (total / p) + ' squares each.' : Math.floor(total / p) + ' squares each, and ' + (total % p) + ' of you get one more, drawn at random.')
      : 'Add names, then fill the grid. Squares are shared out as evenly as they divide.';
  }

  grid.addEventListener('input', function (e) { var i = e.target && e.target.dataset && e.target.dataset.i; if (i == null) return; st.cells[+i] = e.target.textContent.trim().slice(0, 24); save(); });
  grid.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  grid.addEventListener('focusout', function () { draw(); });
  $('sqg-top').value = st.top; $('sqg-side').value = st.side; $('sqg-names').value = st.names; $('sqg-size').value = String(st.size);
  $('sqg-top').addEventListener('input', function (e) { st.top = e.target.value.trim(); save(); draw(); });
  $('sqg-side').addEventListener('input', function (e) { st.side = e.target.value.trim(); save(); draw(); });
  $('sqg-names').addEventListener('input', function (e) { st.names = e.target.value; save(); draw(); });
  $('sqg-size').addEventListener('change', function (e) { st.size = +e.target.value; st.cells = []; st.cols = st.rows = null; save(); draw(); });
  $('sqg-form').addEventListener('submit', function (e) { e.preventDefault(); });
  $('sqg-fill').addEventListener('click', function () {
    var p = people(), total = st.size * st.size; if (!p.length) { $('sqg-names').focus(); return; }
    // everyone gets the same number of squares; the few left over go to people drawn at random
    var order = shuffle(p.slice()), bag = [];
    for (var i = 0; i < total; i++) bag.push(order[i % order.length]);
    st.cells = shuffle(bag); st.cols = st.rows = null; save(); draw();
  });
  $('sqg-draw').addEventListener('click', function () {
    st.cols = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); st.rows = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); save(); draw();
  });
  $('sqg-clear').addEventListener('click', function () {
    st = { size: st.size, top: '', side: '', names: '', cells: [], cols: null, rows: null };
    $('sqg-top').value = $('sqg-side').value = $('sqg-names').value = ''; save(); draw();
  });
  draw();
})();
