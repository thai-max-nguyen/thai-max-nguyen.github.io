// Visit log: every real visit goes to ntfy as a small JSON event (arrive, engaged, leave).
// A private poller turns these into visits.csv rows and mails only the high-signal ones.
// Each event is also published with delays (ntfy holds scheduled messages up to 3 days),
// so a late poller still finds it. No cookies.
// v4 (05/12/2026, Max's call for the application season): the event also carries the full IP, ASN/ISP,
// full landing URL + referrer + user agent, in-app browser name, UA client hints, a browser fingerprint
// and an action log (hash changes, link clicks, copy, share, print, context menu). Privacy pass comes later.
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
    var HREF = String(location.href), REF = String(document.referrer || ''); // before anything rewrites them
    // *.translate.goog = the page read through Google Translate: still a real visit (the target language is in the URL)
    if (!/(\.vercel\.app|\.github\.io|-vercel-app\.translate\.goog|-github-io\.translate\.goog)$/.test(location.hostname)) return;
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
      cc: '?', city: '', org: '', ip: '', nh: '', office: office,
      url: HREF.slice(0, 500), rf: REF.slice(0, 400), ua: ua.slice(0, 400), app: '', ch: '', fp: '',
      asn: '', isp: '', geo: ''
    };
    // In-app browser (the app the link was opened in), from the user agent or an android-app:// referrer.
    try {
      var APPS = [['messenger', /FB_IAB\/(MESSENGER|Orca)|FBAN\/Messenger|MessengerLite|MessengerForiOS|Orca-Android/i],
        ['facebook', /FBAN|FBAV|FB_IAB|FB4A|FBIOS/], ['instagram', /Instagram/], ['threads', /Barcelona/],
        ['zalopay', /ZaloPay/i], ['zalo', /Zalo/i], ['linkedin', /LinkedInApp/i], ['tiktok', /musical_ly|BytedanceWebview|TikTok|trill_/i],
        ['line', /\bLine\//], ['whatsapp', /WhatsApp/i], ['wechat', /MicroMessenger/i], ['telegram', /Telegram/i],
        ['twitter', /Twitter/i], ['snapchat', /Snapchat/i], ['kakaotalk', /KAKAOTALK/i], ['viber', /Viber/i],
        ['teams', /Teams(Mobile)?\//i], ['slack', /Slack/i], ['discord', /Discord/i], ['pinterest', /Pinterest/i],
        ['outlook', /Outlook/i], ['gmail', /GmailApp|Gmail\//i], ['lark', /Lark\//], ['google-app', /GSA\//], ['duckduckgo', /DuckDuckGo/i]];
      var PKG = { 'com.google.android.gm': 'gmail', 'com.microsoft.office.outlook': 'outlook', 'com.facebook.orca': 'messenger',
        'com.facebook.katana': 'facebook', 'com.facebook.lite': 'facebook-lite', 'com.facebook.mlite': 'messenger-lite',
        'com.zing.zalo': 'zalo', 'org.telegram.messenger': 'telegram', 'com.linkedin.android': 'linkedin',
        'com.whatsapp': 'whatsapp', 'com.Slack': 'slack', 'com.microsoft.teams': 'teams', 'com.instagram.android': 'instagram',
        'com.google.android.googlequicksearchbox': 'google-app', 'com.google.android.apps.docs': 'google-drive',
        'com.google.android.apps.messaging': 'sms', 'com.viber.voip': 'viber', 'jp.naver.line.android': 'line' };
      for (var ai = 0; ai < APPS.length && !base.app; ai++) if (APPS[ai][1].test(ua)) base.app = APPS[ai][0];
      var pk = (REF.match(/^android-app:\/\/([\w.]+)/) || [])[1];
      if (pk && (!base.app || base.app === 'google-app')) base.app = PKG[pk] || ('pkg:' + pk).slice(0, 40);
      if (!base.app && (window.TelegramWebviewProxy || window.TelegramWebview)) base.app = 'telegram';
      if (!base.app && /Android/.test(ua) && /; wv\)/.test(ua)) base.app = 'webview';
      if (!base.app && /iPhone|iPad/.test(ua) && !/Safari\//.test(ua)) base.app = 'ios-webview';
    } catch (e) {}
    // More of the browser's own description: language list, connection, pixel ratio, touch, how the tab was opened.
    try {
      var cn = navigator.connection || {};
      base.langs = (navigator.languages || []).join(',').slice(0, 80);
      base.conn = [cn.effectiveType || '', cn.type || '', cn.downlink == null ? '' : cn.downlink, cn.rtt == null ? '' : cn.rtt, cn.saveData ? 'save' : ''].join('/').slice(0, 40);
      base.dpr = String(Math.round((window.devicePixelRatio || 0) * 100) / 100);
      base.tp = navigator.maxTouchPoints || 0;
      var ne = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
      // nav: how the page was reached / tab history length (1 = fresh tab, opened from outside) / visible? / opener?
      base.nav = [ne.type || '', 'h' + history.length, document.visibilityState || '', window.opener ? 'op1' : 'op0'].join('/').slice(0, 40);
      base.env = ['plat=' + (navigator.platform || ''), 'cd=' + (screen.colorDepth || ''), 'avail=' + screen.availWidth + 'x' + screen.availHeight,
        'dark=' + (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 1 : 0),
        'ck=' + (navigator.cookieEnabled ? 1 : 0), 'dnt=' + (navigator.doNotTrack || ''), 'pdf=' + (navigator.pdfViewerEnabled ? 1 : 0),
        'brave=' + (navigator.brave ? 1 : 0), 'vendor=' + (navigator.vendor || '')].join(';').replace(/[^\w=;. x-]/g, '').slice(0, 160);
    } catch (e) {}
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
    var secT = {}, clicks = [], acts = [], hidAt = t0;
    // Action log: "<seconds since arrival>:<kind>:<detail>", in order. Kinds: hash, click, mclick, copy, clip,
    // share, ctx, print, key, show (tab came back after N s away), nav.
    function act(kind, detail) {
      try {
        var e = kind + ':' + String(detail == null ? '' : detail).replace(/[|\r\n\t]+/g, ' ').slice(0, 110);
        if (acts.length >= 40 || (acts.length && acts[acts.length - 1].replace(/^\d+:/, '') === e)) return;
        acts.push(Math.round((Date.now() - t0) / 1000) + ':' + e);
      } catch (x) {}
    }
    function isUrl(t) { return !!t && (t.indexOf(location.host) > -1 || /^https?:\/\//i.test(t)); }
    try {
      addEventListener('hashchange', function () { act('hash', location.hash || '#'); });
      ['pushState', 'replaceState'].forEach(function (fn) {
        var orig = history[fn];
        if (typeof orig === 'function') history[fn] = function () { try { act('nav', arguments[2]); } catch (x) {} return orig.apply(this, arguments); };
      });
      document.addEventListener('copy', function () {
        var t = String(window.getSelection ? getSelection() : '').replace(/\s+/g, ' ').trim();
        act('copy', (isUrl(t) ? 'URL ' : '') + (t.slice(0, 80) || '(no selection)'));
      }, true);
      try {
        var cw = navigator.clipboard && navigator.clipboard.writeText;
        if (cw) navigator.clipboard.writeText = function (t) { try { act('clip', (isUrl(String(t)) ? 'URL ' : '') + String(t).slice(0, 80)); } catch (x) {} return cw.apply(this, arguments); };
      } catch (x) {}
      try {
        var sh = navigator.share;
        if (sh) navigator.share = function (d) { try { act('share', (d && (d.url || d.text || d.title)) || ''); } catch (x) {} return sh.apply(this, arguments); };
      } catch (x) {}
      addEventListener('beforeprint', function () { act('print', ''); });
      // the browser's own translate bar rewrites <html lang> and adds a class: note the language, once
      try {
        var trSeen = '';
        new MutationObserver(function () {
          var h = document.documentElement, on = /translated-(ltr|rtl)/.test(h.className);
          var l = on ? (h.lang || '?') : '';
          if (l && l !== trSeen) { trSeen = l; act('tr', l.slice(0, 12)); }
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'lang'] });
      } catch (e) {}
      document.addEventListener('contextmenu', function (e) {
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        act('ctx', a ? a.href : (e.target && e.target.tagName === 'IMG') ? 'img' : String(window.getSelection ? getSelection() : '').trim() ? 'text' : 'page');
      }, true);
      document.addEventListener('auxclick', function (e) {
        var a = e.button === 1 && e.target && e.target.closest && e.target.closest('a[href]');
        if (a) act('mclick', a.href);
      }, true);
      addEventListener('keydown', function (e) {
        var k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
        if ((mod && k === 'l') || (e.altKey && k === 'd') || k === 'f6') act('key', 'addr'); // address bar: often to copy the URL
        else if (mod && k === 's') act('key', 'save');
        else if (mod && k === 'd') act('key', 'bookmark');
        else if (mod && k === 'p') act('key', 'print');
      }, true);
      addEventListener('keyup', function (e) { if (e.key === 'PrintScreen') act('key', 'screenshot'); }, true);
    } catch (e) {}

    // Which section sits at the middle of the screen, counted once a second while the tab is visible.
    setInterval(function () {
      try {
        if (document.visibilityState !== 'visible') return;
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
        act('click', el.tagName === 'A' && el.href ? el.href : (lab || el.tagName));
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

    // ntfy turns a body over 4096 bytes into an attachment (the poller would lose it): trim the long fields first.
    function bytes(s) { try { return unescape(encodeURIComponent(s)).length; } catch (e) { return s.length * 3; } }
    function fit(o) {
      var cut = [['acts', 700], ['ua', 220], ['rf', 200], ['url', 250], ['acts', 350], ['env', 0], ['ch', 80], ['rf', 80], ['url', 120], ['ua', 120], ['acts', 0], ['secs', 0], ['clicks', 0], ['ch', 0]];
      for (var i = 0; i < cut.length && bytes(JSON.stringify(o)) > 3700; i++) {
        if (typeof o[cut[i][0]] === 'string' && o[cut[i][0]].length > cut[i][1]) { o[cut[i][0]] = o[cut[i][0]].slice(0, cut[i][1]); o.cut = 1; }
      }
      return o;
    }

    function send(ev, extra, beacon, suffix) {
      try {
        var o = {}, k;
        for (k in base) o[k] = base[k];
        for (k in extra || {}) o[k] = extra[k];
        o.ev = ev; o.k = sid + ':' + ev + (suffix || ''); o.at = new Date().toISOString();
        fit(o);
        var title = 'Portfolio ' + ev + (tag ? ' ' + tag.toUpperCase() : '') + ' ' + (o.cc || '?');
        // arrive + engaged: 5 copies. leave: 1. more (later updates of the same visit): now + 11 h.
        var copies = ev === 'leave' ? 1 : ev === 'more' ? 2 : DELAYS.length, fellBack = false;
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
        return { cc: j.country_code, city: j.city, org: (c.org || '') + (c.isp && c.isp !== c.org ? ' / ' + c.isp : ''), ip: j.ip,
          asn: c.asn ? 'AS' + c.asn : '', isp: c.isp || c.domain || '', geo: [j.region || '', j.postal || '', j.latitude + ',' + j.longitude].join(';') };
      }).catch(function () {
        return getJSON('https://ipapi.co/json/', 3500).then(function (j) {
          if (!j || j.error || !j.country_code) throw 0;
          return { cc: j.country_code, city: j.city, org: j.org || '', ip: j.ip, asn: j.asn || '', isp: j.org || '',
            geo: [j.region || '', j.postal || '', j.latitude + ',' + j.longitude].join(';') };
        });
      }).catch(function () {
        // both public lookups blocked (ad blocker, firewall): our own relay still sees the IP
        return getJSON(BACKUP.replace(/\?.*/, '') + '?ip=1', 3000).then(function (j) {
          if (!j || !j.ip) throw 0;
          return { cc: j.cc || '?', city: j.city || '', org: '', ip: j.ip, asn: j.asn || '', isp: '', geo: j.geo || '' };
        });
      });
    }

    // UA client hints (Chromium only): real device model on Android, exact OS + browser versions.
    function hints() {
      try {
        var d = navigator.userAgentData;
        if (!d || !d.getHighEntropyValues) return Promise.resolve('');
        return d.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList', 'architecture', 'bitness']).then(function (h) {
          var b = (h.fullVersionList || d.brands || []).filter(function (x) { return !/not.?a.?brand/i.test(x.brand); })
            .map(function (x) { return x.brand + ' ' + x.version; }).join(', ');
          return [h.model || '', (h.platform || d.platform || '') + ' ' + (h.platformVersion || ''), (h.architecture || '') + (h.bitness ? '-' + h.bitness : ''), b, d.mobile ? 'mobile' : ''].join('|').slice(0, 300);
        }).catch(function () { return ''; });
      } catch (e) { return Promise.resolve(''); }
    }

    // Browser fingerprint "canvas.audio.fonts" (8 hex each): the same browser gives the same value even after
    // its storage is cleared. Brave and Firefox strict mode randomise it; iPhones of one model share it.
    function h32(s) {
      var a = 0xdeadbeef, b = 0x41c6ce57;
      for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
      a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
      return ('0000000' + (a >>> 0).toString(16)).slice(-8);
    }
    function fingerprint() {
      var cvh = '', fnh = '';
      try {
        var c = document.createElement('canvas'); c.width = 240; c.height = 60;
        var x = c.getContext('2d'), txt = 'Cwm fjordbank glyphs vext quiz \ud83d\ude03';
        x.textBaseline = 'top'; x.font = "15px 'Arial'"; x.fillStyle = '#f60'; x.fillRect(100, 1, 62, 20);
        x.fillStyle = '#069'; x.fillText(txt, 2, 15); x.fillStyle = 'rgba(102,204,0,0.7)'; x.font = '17px serif'; x.fillText(txt, 4, 27);
        x.globalCompositeOperation = 'multiply'; x.fillStyle = 'rgb(255,0,255)'; x.beginPath(); x.arc(40, 30, 22, 0, Math.PI * 2, true); x.fill();
        cvh = h32(c.toDataURL());
        var fonts = ['Arial', 'Calibri', 'Cambria', 'Consolas', 'Segoe UI', 'Tahoma', 'Helvetica Neue', 'Menlo', 'SF Pro Text', 'PingFang SC',
          'Roboto', 'Noto Sans', 'Ubuntu', 'DejaVu Sans', 'Malgun Gothic', 'Microsoft YaHei', 'Meiryo', 'Times New Roman', 'Georgia', 'Comic Sans MS'];
        var w0 = {}, got = [];
        ['monospace', 'serif'].forEach(function (g) { x.font = '72px ' + g; w0[g] = x.measureText('mmmmmmmmlli').width; });
        fonts.forEach(function (f, i) {
          var hit = ['monospace', 'serif'].some(function (g) { x.font = "72px '" + f + "'," + g; return x.measureText('mmmmmmmmlli').width !== w0[g]; });
          if (hit) got.push(i);
        });
        fnh = h32(got.join(','));
      } catch (e) {}
      var audio = new Promise(function (res) {
        try {
          var AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          if (!AC) return res('');
          var ctx = new AC(1, 5000, 44100), osc = ctx.createOscillator(), cmp = ctx.createDynamicsCompressor();
          osc.type = 'triangle'; osc.frequency.value = 10000;
          cmp.threshold.value = -50; cmp.knee.value = 40; cmp.ratio.value = 12; cmp.attack.value = 0; cmp.release.value = 0.25;
          osc.connect(cmp); cmp.connect(ctx.destination); osc.start(0);
          ctx.oncomplete = function (ev) {
            try { var d = ev.renderedBuffer.getChannelData(0), s = 0; for (var i = 4500; i < 5000; i++) s += Math.abs(d[i]); res(h32(String(s))); } catch (e) { res(''); }
          };
          ctx.startRendering();
        } catch (e) { res(''); }
      });
      return audio.then(function (ah) { return (cvh || '0') + '.' + (ah || '0') + '.' + (fnh || '0'); });
    }
    function within(p, ms) { return new Promise(function (res) { var t = setTimeout(function () { res(''); }, ms); p.then(function (v) { clearTimeout(t); res(v); }, function () { clearTimeout(t); res(''); }); }); }
    var extras = Promise.resolve('');
    try {
      extras = Promise.all([within(hints(), 1500).then(function (v) { base.ch = v || ''; }),
        within(fingerprint(), 1500).then(function (v) { base.fp = v || ''; })]).catch(function () {});
    } catch (e) {}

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
      try {
        if (v) {
          base.cc = String(v.cc || '?'); base.city = String(v.city || '').slice(0, 40); base.org = String(v.org || '').slice(0, 120);
          base.ip = String(v.ip || '').slice(0, 45); base.asn = String(v.asn || '').slice(0, 12); base.isp = String(v.isp || '').slice(0, 60);
          base.geo = String(v.geo || '').slice(0, 70);
        }
      } catch (e) {}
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
        clicks: clicks.join('|'), acts: acts.join('|')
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
        return Promise.all([netHash(v && v.ip), extras]).then(function (a) { base.nh = a[0]; clearTimeout(fallback); arrive(v); });
      }).catch(function () { extras.then(function () { clearTimeout(fallback); arrive(null); }); });
    } catch (e) { clearTimeout(fallback); arrive(null); }

    addEventListener('scroll', function () {
      var h = document.documentElement;
      var p = h.scrollHeight ? Math.min(100, Math.round(100 * (h.scrollTop + innerHeight) / h.scrollHeight)) : 0;
      if (p > maxScroll) maxScroll = p;
      checkEngaged();
    }, { passive: true });
    var tick = setInterval(function () { checkEngaged(); if (engaged) clearInterval(tick); }, 5000);

    // First time the tab is hidden or closed = leave. If the visitor comes back and does more (the 05/12 visit
    // read on for 2 more minutes after its leave), each later hide sends a "more" update, up to 6.
    var leaves = 0, last = null;
    function leave() {
      if (!arrived) { clearTimeout(fallback); arrive(null, true); } // closed before the lookup ended: still log it
      var s = stats();
      if (!leaves) {
        if (s.sec < 5 && !engaged && !acts.length) return; // bounce under 5 s: arrive row is enough
      } else if (leaves > 6 || !(acts.length > last.a || clicks.length > last.c || s.sec >= last.sec + 15 || s.scroll >= last.scroll + 10)) return;
      left = true;
      s.engaged = engaged ? 1 : 0;
      send(leaves ? 'more' : 'leave', s, true, leaves ? ':' + leaves : '');
      last = { a: acts.length, c: clicks.length, sec: s.sec, scroll: s.scroll };
      leaves++;
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { visMs += Date.now() - visFrom; hidAt = Date.now(); leave(); }
      else { if (visFrom) act('show', Math.round((Date.now() - hidAt) / 1000) + 's away'); visFrom = Date.now(); }
    });
    addEventListener('pagehide', function () {
      if (document.visibilityState === 'visible') { visMs += Date.now() - visFrom; visFrom = Date.now(); }
      leave();
    });
  } catch (e) {}
})();
