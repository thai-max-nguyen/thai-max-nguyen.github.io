// Visit log: every real visit goes to ntfy as a small JSON event (arrive, engaged, leave).
// A private poller turns these into visits.csv rows and mails only the high-signal ones.
// Each event is also published with delays (ntfy holds scheduled messages up to 3 days),
// so a late poller still finds it. No cookies. The geo lookup service sees the visitor IP; the IP itself is never published.
// Owner devices: open the site once with ?me=thai or ?me=nguyen (undo with ?me=0). Those visits are
// still logged with the owner name, never mailed. Local previews and tests never send.
(function () {
  try {
    // storage can be blocked (cookies off, private mode): fall back to memory, never drop the visit
    var mem = {};
    function store(kind) {
      var st = null;
      try { st = window[kind]; st.setItem('tm_t', '1'); st.removeItem('tm_t'); } catch (e) { st = null; }
      return {
        ok: !!st,
        get: function (k) { try { return st ? st.getItem(k) : (mem[kind + k] || null); } catch (e) { return null; } },
        set: function (k, v) { try { if (st) st.setItem(k, v); else mem[kind + k] = v; } catch (e) {} },
        del: function (k) { try { if (st) st.removeItem(k); } catch (e) {} }
      };
    }
    var LS = store('localStorage'), SS = store('sessionStorage');
    var q = location.search;
    if (!/(\.vercel\.app|\.github\.io)$/.test(location.hostname)) return;
    var me = ((q.match(/[?&]me=([\w-]{1,20})/) || [])[1] || '').toLowerCase();
    if (me === '0') LS.del('tm_me');
    else if (me) LS.set('tm_me', me === '1' ? 'owner' : me);
    var own = LS.get('tm_me') || '';
    // ?office=<name>.<key> while on the office network: the poller then treats that network as the owner's
    var office = ((q.match(/[?&]office=([\w.-]{1,60})/) || [])[1] || '');
    if (navigator.webdriver) return;
    if (/bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly/i.test(navigator.userAgent)) return;
    if (SS.get('tm_sid')) return; // one visit per tab session; reloads are not new visits

    var TOPIC = 'https://ntfy.sh/tm-5eb3cdbfeefdf23b';
    // ntfy caches 12 h; arrive + engaged also go out with delays, so a poller gap up to 56 h loses
    // nothing. leave is sent once (read-time detail only). 11 msgs per visit vs ntfy cap 250/IP/day.
    var DELAYS = [0, 11, 22, 33, 44];
    var rid = function () { return Math.random().toString(36).slice(2, 10); };
    var sid = rid();
    SS.set('tm_sid', sid);
    var vid = LS.ok ? LS.get('tm_vid') : 'nostore';
    var visits = +(LS.get('tm_n') || 0);
    if (!vid) { vid = rid(); LS.set('tm_vid', vid); }
    LS.set('tm_n', String(visits + 1));

    var tag = ((q.match(/[?&]s=([\w-]{1,40})/) || [])[1] || '').toLowerCase();
    var ref = '';
    try { if (document.referrer) { var r = new URL(document.referrer); ref = r.host === location.host ? '' : r.host + r.pathname; } } catch (e) {}
    var ua = navigator.userAgent;
    var base = {
      v: 2, vid: vid, sid: sid, tag: tag, own: own,
      page: location.pathname + location.hash,
      ref: ref.slice(0, 120),
      dev: (/Mobi|Android|iPhone|iPad/.test(ua) ? 'mobile' : 'desktop') + '/' +
        (/iPhone|iPad|Mac OS/.test(ua) ? (/iPhone|iPad/.test(ua) ? 'ios' : 'mac') : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'win' : /Linux/.test(ua) ? 'linux' : 'other') + '/' +
        (/Edg\//.test(ua) ? 'edge' : /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : /Firefox\//.test(ua) ? 'firefox' : 'other'),
      lang: (navigator.language || '').slice(0, 10),
      scr: screen.width + 'x' + screen.height,
      ret: visits > 0 ? 1 : 0, n: visits + 1,
      t0: new Date().toISOString(),
      tz: (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })().slice(0, 40),
      cc: '?', city: '', org: '', ip: '', nh: '', office: office
    };
    // Machine signals (no personal data): link scanners run in VMs with no GPU, tiny CPUs, no input.
    try {
      base.hw = (navigator.hardwareConcurrency || 0) + '/' + (navigator.deviceMemory || 0);
      base.ow = (window.outerWidth || 0) + 'x' + (window.outerHeight || 0);
      base.nl = (navigator.languages || []).length;
      var cv = document.createElement('canvas'), gl = cv.getContext('webgl') || cv.getContext('experimental-webgl');
      var ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      base.gl = gl ? String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'webgl').slice(0, 60) : 'none';
    } catch (e) {}
    var inp = { m: 0, t: 0, k: 0 };
    addEventListener('pointermove', function () { inp.m++; }, { passive: true });
    addEventListener('touchstart', function () { inp.t++; }, { passive: true });
    addEventListener('keydown', function () { inp.k++; });

    var t0 = Date.now(), maxScroll = 0, engaged = false, left = false, arrived = false, visMs = 0, visFrom = t0;
    var secT = {}, clicks = [];

    // Which section sits at the middle of the screen, counted once a second while the tab is visible.
    setInterval(function () {
      try {
        if (document.visibilityState !== 'visible' || left) return;
        var mid = innerHeight / 2, list = document.querySelectorAll('section[id]');
        for (var i = 0; i < list.length; i++) {
          var r = list[i].getBoundingClientRect();
          if (r.top <= mid && r.bottom >= mid) { secT[list[i].id] = (secT[list[i].id] || 0) + 1; break; }
        }
      } catch (e) {}
    }, 1000);

    // What the visitor clicked: external site host, mail, pdf, in-page anchor, tab or button id.
    document.addEventListener('click', function (e) {
      try {
        var el = e.target && e.target.closest && e.target.closest('a,button,[role=tab],[data-track]');
        if (!el) return;
        var h = el.getAttribute('href') || '', lab = el.getAttribute('data-track') || '';
        if (!lab && /^mailto:/i.test(h)) lab = 'mail' + (/subject=/i.test(h) ? '-cv-request' : '');
        else if (!lab && /\.pdf($|[?#])/i.test(h)) lab = 'pdf:' + h.split(/[?#]/)[0].split('/').pop();
        else if (!lab && /^https?:/i.test(h)) { try { var u = new URL(h); lab = u.host === location.host ? u.pathname + u.hash : u.host.replace(/^www\./, ''); } catch (x) {} }
        else if (!lab && h.charAt(0) === '#' && h.length > 1) lab = h;
        if (!lab) lab = el.id || el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 24);
        lab = String(lab).replace(/[^\w.:\/#@-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
        if (lab && clicks[clicks.length - 1] !== lab && clicks.length < 25) clicks.push(lab);
      } catch (x) {}
    }, true);

    // Backup relay (Vercel) for networks that block ntfy.sh; it re-creates the delayed copies itself.
    var BACKUP = 'https://nguyen-le-portfolio.vercel.app/api/v?t=' + (TOPIC.indexOf('/np-') > -1 ? 'np' : 'tm');

    function backup(o, title, beacon) {
      try {
        o.dl = 0;
        var url = BACKUP + '&title=' + encodeURIComponent(title), body = JSON.stringify(o);
        if (beacon && navigator.sendBeacon && navigator.sendBeacon(url, body)) return;
        if (window.fetch) fetch(url, { method: 'POST', body: body, keepalive: true }).catch(function () {});
      } catch (e) {}
    }

    function send(ev, extra, beacon) {
      try {
        var o = {}, k;
        for (k in base) o[k] = base[k];
        for (k in extra || {}) o[k] = extra[k];
        o.ev = ev; o.k = sid + ':' + ev; o.at = new Date().toISOString();
        var title = 'Portfolio ' + ev + (tag ? ' ' + tag.toUpperCase() : '') + ' ' + (o.cc || '?');
        var copies = ev === 'leave' ? 1 : DELAYS.length, fellBack = false;
        var fail = function () { if (!fellBack) { fellBack = true; backup(JSON.parse(JSON.stringify(o)), title, beacon); } };
        if (!window.fetch) { fail(); return; }
        for (var i = 0; i < copies; i++) {
          o.dl = DELAYS[i]; // hours this copy is held back; lets the poller recover the real time
          var url = TOPIC + '?title=' + encodeURIComponent(title) + (DELAYS[i] ? '&delay=' + DELAYS[i] + 'h' : '');
          // fetch (not beacon) so a blocked network shows up as an error and the backup path is used
          var pr = fetch(url, { method: 'POST', body: JSON.stringify(o), keepalive: true });
          if (i === 0) pr.then(function (r) { if (!r.ok) fail(); }, fail); else pr.catch(function () {});
        }
      } catch (e) { try { fail(); } catch (x) {} }
    }

    function mask(ip) {
      if (!ip) return '';
      if (ip.indexOf(':') > -1) {
        var g = ip.split('::')[0].split(':');
        while (g.length < 3) g.push('0');
        return g.slice(0, 3).join(':') + '::/48';
      }
      var p = ip.split('.'); return p.length === 4 ? p[0] + '.' + p[1] + '.' + p[2] + '.0/24' : '';
    }

    function getJSON(url, ms) {
      var ctl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
      return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(timer); return r.json(); });
    }

    function lookup() {
      return getJSON('https://ipwho.is/', 3500).then(function (j) {
        if (!j || !j.success) throw 0;
        var c = j.connection || {};
        return { cc: j.country_code, city: j.city, org: (c.org || '') + (c.isp && c.isp !== c.org ? ' / ' + c.isp : ''), ip: j.ip };
      }).catch(function () {
        return getJSON('https://ipapi.co/json/', 3500).then(function (j) {
          if (!j || j.error || !j.country_code) throw 0;
          return { cc: j.country_code, city: j.city, org: j.org || '', ip: j.ip };
        });
      });
    }

    // Network id = short hash of the /24 (IPv6 /48). The IP itself never leaves the browser.
    function netHash(ip) {
      try {
        var m = mask(ip);
        if (!m || !window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve('');
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode('tm-net|' + m)).then(function (b) {
          return Array.prototype.map.call(new Uint8Array(b).slice(0, 6), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
        }).catch(function () { return ''; });
      } catch (e) { return Promise.resolve(''); }
    }

    function arrive(v, beacon) {
      if (arrived) return;
      arrived = true;
      try { if (v) { base.cc = String(v.cc || '?'); base.city = String(v.city || '').slice(0, 40); base.org = String(v.org || '').slice(0, 120); } } catch (e) {}
      send('arrive', {}, beacon);
      if (engaged) send('engaged', stats()); // engaged before the lookup finished
    }

    function stats() {
      var vis = visMs + (document.visibilityState === 'visible' ? Date.now() - visFrom : 0);
      var parts = [];
      for (var id in secT) parts.push([id, secT[id]]);
      parts.sort(function (a, b) { return b[1] - a[1]; });
      return {
        sec: Math.round(vis / 1000), scroll: maxScroll, inp: inp.m + '/' + inp.t + '/' + inp.k,
        secs: parts.slice(0, 12).map(function (p) { return p[0].slice(0, 30) + ':' + p[1]; }).join(','),
        clicks: clicks.join('|')
      };
    }

    function checkEngaged() {
      if (engaged) return;
      var s = stats();
      // scroll needs 10 s too: a deep link (#contact) lands past 50% at once
      if ((s.scroll >= 50 && s.sec >= 10) || s.sec >= 30) { engaged = true; if (arrived) send('engaged', s); }
    }

    // Never drop a visit: lookup blocked, failed or slow -> log with country unknown.
    var fallback = setTimeout(function () { arrive(null); }, 8000);
    try {
      lookup().then(function (v) {
        return netHash(v && v.ip).then(function (h) { base.nh = h; clearTimeout(fallback); arrive(v); });
      }).catch(function () { clearTimeout(fallback); arrive(null); });
    } catch (e) { clearTimeout(fallback); arrive(null); }

    addEventListener('scroll', function () {
      var h = document.documentElement;
      var p = h.scrollHeight ? Math.min(100, Math.round(100 * (h.scrollTop + innerHeight) / h.scrollHeight)) : 0;
      if (p > maxScroll) maxScroll = p;
      checkEngaged();
    }, { passive: true });
    var tick = setInterval(function () { checkEngaged(); if (engaged) clearInterval(tick); }, 5000);

    function leave() {
      if (left) return;
      if (!arrived) { clearTimeout(fallback); arrive(null, true); } // closed before the lookup ended: still log it
      var s = stats();
      if (s.sec < 5 && !engaged) return; // bounce under 5 s: arrive row is enough
      left = true;
      s.engaged = engaged ? 1 : 0;
      send('leave', s, true);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { visMs += Date.now() - visFrom; leave(); }
      else visFrom = Date.now();
    });
    addEventListener('pagehide', function () {
      if (document.visibilityState === 'visible') { visMs += Date.now() - visFrom; visFrom = Date.now(); }
      leave();
    });
  } catch (e) {}
})();
