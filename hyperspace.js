/*!
 * hyperspace.js — reference viewer/polyfill for the Hyperspace Protocol v0.1
 * "Hypertext gave every document an address. Hyperspace gives every address a place."
 *
 * License: MIT. No accounts, no registry, no tokens, no phone-home. Ever.
 * Requires: three.js r147 (global THREE). Optional: THREE.GLTFLoader, THREE.CSS3DRenderer.
 *
 * Conformance (spec §13): L2 "Walk" everywhere WebGL exists; L3 "Immerse" where WebXR exists.
 * Spec: SPEC.md in this kit. Spec text is CC0.
 */
(function (global) {
  'use strict';
  if (!global.THREE) { console.error('[hyperspace] three.js (global THREE) is required before hyperspace.js'); return; }
  var THREE = global.THREE;

  var VERSION = '0.1.0';
  var EYE = 1.6;                 // design anchor: human eye height, meters (spec §4.3)
  var PX_PER_M = 420;            // CSS pixels per meter for live panels

  /* ────────────────────────────── utilities ────────────────────────────── */

  // Deterministic RNG (mulberry32) — generators must be reproducible (spec §5.3)
  function rngFrom(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function deg(d) { return d * Math.PI / 180; }
  function assign(t, s) { for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; return t; }

  function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function canvasTexture(canvas) {
    var t = new THREE.CanvasTexture(canvas);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }
  function wrapText(ctx, text, maxWidth) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  // Vertical gradient sky texture
  function gradientTexture(colors) {
    var c = makeCanvas(16, 512), ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 512);
    var n = colors.length;
    for (var i = 0; i < n; i++) g.addColorStop(n === 1 ? 0 : i / (n - 1), colors[i]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 512);
    return canvasTexture(c);
  }

  /* ─────────────────────────── manifest handling ────────────────────────── */

  function localized(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    var lang = (typeof navigator !== 'undefined' && navigator.language || 'en').slice(0, 2);
    return v[lang] || v.en || v[Object.keys(v)[0]] || '';
  }

  function resolveUrl(href, base) {
    if (!href) return href;
    if (/^(data:|blob:|world:|https?:)/i.test(href)) return href;
    try { return new URL(href, base || (typeof location !== 'undefined' ? location.href : undefined)).href; }
    catch (e) { return href; }
  }

  // Fill defaults; auto-place unpositioned portals on a ring (spec §5.3 / §6)
  function normalize(manifest, baseUrl, href) {
    var m = JSON.parse(JSON.stringify(manifest)); // work on a copy; never mutate caller data
    m._href = href || m._href || 'inline:' + localized(m.name);
    m._base = baseUrl || m._base;
    m.name = m.name || 'Untitled world';
    m.generator = m.generator || (m.scene ? null : { name: 'hyperspace:plaza' });
    if (m.generator) { m.generator.seed = m.generator.seed | 0; m.generator.params = m.generator.params || {}; }
    m.environment = m.environment || {};
    m.spawn = (m.spawn && m.spawn.length) ? m.spawn : [{ id: 'default', position: [0, 0, 6], yaw: 0 }];
    m.portals = m.portals || [];
    m.panels = m.panels || [];
    m.entities = m.entities || [];
    m.branches = m.branches || { policy: 'solo' };
    m.comfort = m.comfort || { motion: 'calm', flashing: false };

    // Auto-ring for portals without explicit positions
    var loose = m.portals.filter(function (p) { return !p.position; });
    if (loose.length) {
      var R = (m.generator && m.generator.params.radius ? m.generator.params.radius : 14) * 0.78;
      loose.forEach(function (p, i) {
        var a = (i / loose.length) * Math.PI * 2 + Math.PI / loose.length;
        p.position = [Math.sin(a) * R, 0, Math.cos(a) * R];
        p.yaw = (a * 180 / Math.PI) + 180; // face the center
      });
    }
    m.portals.forEach(function (p, i) {
      p.id = p.id || 'portal-' + i;
      p.size = p.size || [1.7, 2.5];
      p.shape = p.shape || 'ring';
      p.yaw = p.yaw || 0;
      p.title = p.title || p.href;
    });
    return m;
  }

  // The 2D boundary projection (spec §1.6): a world, holographically flattened.
  function cardFor(manifest) {
    var card = manifest.card || {};
    return {
      name: localized(manifest.name),
      description: localized(manifest.description) || '',
      image: card.image ? resolveUrl(card.image, manifest._base) : null,
      color: card.color || '#182036',
      href: manifest._href,
      author: manifest.author && manifest.author.name || null,
      updated: manifest.updated || null
    };
  }

  /* ───────────────────── HTML → generator content (spec §7.3) ───────────────────── */
  // Semantic HTML has been a floor plan all along.
  function parseHTML(html, baseUrl) {
    var doc = new DOMParser().parseFromString(html, 'text/html');

    // capture style text for font sniffing BEFORE stripping non-content
    var styleCss = '';
    Array.prototype.forEach.call(doc.querySelectorAll('style'), function (s) { styleCss += (s.textContent || '').slice(0, 30000); });

    // strip non-content before extraction
    Array.prototype.forEach.call(doc.querySelectorAll('script,style,noscript,template,svg,iframe'), function (n) { n.remove(); });
    var NOISE = 'nav,footer,aside,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true]';
    var inNoise = function (el) { return !!(el.closest && el.closest(NOISE)); };

    // Open Graph card metadata (spec §3.6)
    var og = {};
    Array.prototype.forEach.call(doc.querySelectorAll('meta[property^="og:"]'), function (m2) {
      var k = (m2.getAttribute('property') || '').slice(3), v = m2.getAttribute('content');
      if (k && v && !og[k]) og[k] = v;
    });
    var tc = doc.querySelector('meta[name="theme-color"]');
    if (tc && tc.getAttribute('content')) og.themeColor = tc.getAttribute('content');

    var pick = function (sel) { var e = doc.querySelector(sel); return e ? e.textContent.trim() : ''; };
    var title = og.title || pick('h1') || (doc.title || '').trim() || 'Untitled document';
    var byline = pick('[rel=author], .byline');
    var root = doc.querySelector('article') || doc.querySelector('main') || doc.body;

    var goodImage = function (src) {
      return src && !/^data:/i.test(src) && !/\.svg(\?|$)/i.test(src) &&
        !/logo|icon|sprite|avatar|badge|pixel|spacer|button/i.test(src);
    };
    var sections = [], current = { heading: '', paragraphs: [], images: [] };
    var flush = function () {
      if (current.heading || current.paragraphs.length || current.images.length) sections.push(current);
      current = { heading: '', paragraphs: [], images: [] };
    };
    Array.prototype.forEach.call(root.querySelectorAll('h1,h2,h3,p,img,figure'), function (el) {
      if (inNoise(el)) return;
      var tag = el.tagName.toLowerCase();
      if (tag === 'h2' || tag === 'h3') { flush(); current.heading = el.textContent.trim().slice(0, 120); }
      else if (tag === 'p') {
        var t = el.textContent.replace(/\s+/g, ' ').trim();
        if (t.length >= 30 && current.paragraphs.length < 6) current.paragraphs.push(t);
      } else if ((tag === 'img' || tag === 'figure') && current.images.length < 2) {
        var im = tag === 'img' ? el : el.querySelector('img');
        var src = im && (im.getAttribute('src') || im.getAttribute('data-src'));
        if (src && goodImage(src)) current.images.push(resolveUrl(src, baseUrl));
      }
    });
    flush();
    // drop empty-noise sections (heading-only nav remnants)
    sections = sections.filter(function (s) { return s.paragraphs.length || s.images.length; });

    var seen = {}, links = [];
    Array.prototype.forEach.call(root.querySelectorAll('a[href]'), function (a) {
      if (inNoise(a) || links.length >= 10) return;
      var h = a.getAttribute('href');
      var text = a.textContent.replace(/\s+/g, ' ').trim();
      if (!h || h[0] === '#' || /^(javascript|mailto|tel):/i.test(h) || text.length < 3) return;
      var abs = resolveUrl(h, baseUrl);
      if (seen[abs]) return;
      seen[abs] = 1;
      links.push({ href: abs, title: text.slice(0, 60) });
    });

    // Sparse-markup fallback (table-era pages, <br><br> essays, link lists):
    // if <p> extraction found almost nothing, mine the raw text instead.
    var totalParas = sections.reduce(function (n, s) { return n + s.paragraphs.length; }, 0);
    if (totalParas < 3) {
      var raw = (root.textContent || '').replace(/[ \t]+/g, ' ');
      var chunks = raw.split(/\n\s*\n+/).map(function (t) { return t.replace(/\s+/g, ' ').trim(); })
        .filter(function (t) { return t.length >= 80; });
      if (chunks.length < 2) { // no blank-line structure either: slice sentence groups
        var flat = raw.replace(/\s+/g, ' ').trim(), out = [], i2 = 0;
        while (i2 < flat.length && out.length < 8) {
          var end = flat.lastIndexOf('. ', i2 + 480);
          if (end <= i2) end = Math.min(i2 + 480, flat.length);
          var piece = flat.slice(i2, end + 1).trim();
          if (piece.length >= 80) out.push(piece);
          i2 = end + 1;
        }
        chunks = out;
      }
      if (chunks.length >= 2) {
        var mined = [];
        chunks.slice(0, 8).forEach(function (t, i3) {
          mined.push({ heading: i3 === 0 ? '' : '· ' + (i3 + 1), paragraphs: [t.slice(0, 700)], images: [] });
        });
        // keep any images the DOM pass did find
        var oldImgs = sections.reduce(function (acc, s) { return acc.concat(s.images); }, []);
        if (oldImgs.length && mined[0]) mined[0].images = oldImgs.slice(0, 2);
        sections = mined;
      }
    }

    // Site identity signals for style transfer (icons, fonts)
    var icons = [];
    Array.prototype.forEach.call(doc.querySelectorAll('link[rel~="apple-touch-icon"],link[rel~="icon"]'), function (l) {
      var hrefI = l.getAttribute('href');
      if (!hrefI || /\.svg(\?|$)/i.test(hrefI)) return;
      var sz = parseInt((l.getAttribute('sizes') || '0').split('x')[0], 10) || (/apple-touch/i.test(l.getAttribute('rel')) ? 180 : 32);
      icons.push({ href: resolveUrl(hrefI, baseUrl), size: sz });
    });
    icons.sort(function (a, b) { return b.size - a.size; });

    var ffm = styleCss.match(/font-family\s*:\s*([^;}{]+)/i);
    var fontLinks = [];
    Array.prototype.forEach.call(doc.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis"]'), function (l) {
      var hrefF = l.getAttribute('href');
      if (hrefF && fontLinks.length < 2) fontLinks.push(resolveUrl(hrefF, baseUrl));
    });

    return {
      title: title, byline: byline, sections: sections, links: links, og: og,
      icons: icons, fontFamilyRaw: ffm ? ffm[1].trim() : '', fontLinks: fontLinks
    };
  }

  /* ─────────────── Hyperview: any URL → a world (spec §3.5 fallback synthesis) ─────────────── */

  // Deterministic pleasant color from a hostname
  function colorFromString(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    var hue = ((h % 360) + 360) % 360;
    return 'hsl(' + hue + ', 45%, 26%)';
  }
  function hostnameOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return String(url).slice(0, 40); }
  }

  /* ── style transfer: color, palette, and font extraction ── */

  function cssToRgb(color) { // robust CSS-color → [r,g,b] via canvas
    try {
      var c = makeCanvas(1, 1), x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillStyle = color; x.fillRect(0, 0, 1, 1);
      var d = x.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    } catch (e) { return null; }
  }
  function rgbHex(r) { return '#' + r.map(function (v) { return ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2); }).join(''); }
  function rgbLum(r) { return (0.2126 * r[0] + 0.7152 * r[1] + 0.0722 * r[2]) / 255; }
  function rgbSat(r) {
    var mx = Math.max(r[0], r[1], r[2]), mn = Math.min(r[0], r[1], r[2]);
    return mx === 0 ? 0 : (mx - mn) / mx;
  }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  // Dedicated image CDN proxy (free, CORS-open, resizes) — the reliable texture path.
  function weservUrl(u, w) {
    return 'https://images.weserv.nl/?url=' + encodeURIComponent(u.replace(/^https?:\/\//i, '')) + '&w=' + (w || 1024);
  }
  // Candidate URLs for loading a cross-origin image as a texture, most-direct first.
  function imageCandidates(u, viaName) {
    var out = [u, weservUrl(u)];
    for (var i = 0; i < corsProxies.length; i++) {
      if (corsProxies[i].name === viaName && viaName !== 'direct') out.push(corsProxies[i].wrap(u));
    }
    return out;
  }
  // Load an HTMLImageElement trying candidates in order.
  function loadImage(cands, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var i = 0;
      var timer = setTimeout(function () { reject(new Error('image timeout')); }, timeoutMs || 8000);
      function next() {
        if (i >= cands.length) { clearTimeout(timer); return reject(new Error('image unreachable')); }
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () { clearTimeout(timer); resolve(img); };
        img.onerror = function () { next(); };
        img.src = cands[i++];
      }
      next();
    });
  }
  // Sample a page image for its palette: { avg, accent, lum }
  function samplePalette(cands, timeoutMs) {
    return loadImage(cands, timeoutMs).then(function (img) {
      var N = 24, c = makeCanvas(N, N), x = c.getContext('2d');
      x.drawImage(img, 0, 0, N, N);
      var d = x.getImageData(0, 0, N, N).data;
      var sum = [0, 0, 0], buckets = [];
      for (var b = 0; b < 12; b++) buckets.push({ w: 0, c: [0, 0, 0] });
      for (var i = 0; i < d.length; i += 4) {
        var p = [d[i], d[i + 1], d[i + 2]];
        sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2];
        var mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]);
        var s = mx === 0 ? 0 : (mx - mn) / mx, v = mx / 255;
        if (s < 0.18 || v < 0.18) continue; // grays don't vote for accent
        var h;
        if (mx === mn) h = 0;
        else if (mx === p[0]) h = ((p[1] - p[2]) / (mx - mn)) % 6;
        else if (mx === p[1]) h = (p[2] - p[0]) / (mx - mn) + 2;
        else h = (p[0] - p[1]) / (mx - mn) + 4;
        var bk = buckets[((Math.round(h * 2) % 12) + 12) % 12];
        var w = s * v;
        bk.w += w; bk.c[0] += p[0] * w; bk.c[1] += p[1] * w; bk.c[2] += p[2] * w;
      }
      var n = d.length / 4;
      var avg = [sum[0] / n, sum[1] / n, sum[2] / n];
      var best = buckets.reduce(function (a, b2) { return b2.w > a.w ? b2 : a; }, buckets[0]);
      var accent = best.w > 2 ? [best.c[0] / best.w, best.c[1] / best.w, best.c[2] / best.w] : null;
      return { avg: avg, accent: accent, lum: rgbLum(avg) };
    });
  }

  var SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  var SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif';
  var MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

  // Build the world's visual identity from the page's own signals.
  // Returns a promise; never rejects (falls back to a pleasant default).
  function deriveTheme(url, content, viaName) {
    var og = content.og || {};
    var host = hostnameOf(url);

    // typography: the site's Google Fonts if declared, else serif/mono/sans class
    var font = SANS, fontName = null;
    var raw = (content.fontFamilyRaw || '').replace(/sans-serif/ig, '');
    if (/mono|courier|consolas|menlo/i.test(raw)) font = MONO;
    else if (/serif|georgia|times|garamond|merriweather|playfair|lora|charter|source serif/i.test(raw)) font = SERIF;
    if (content.fontLinks && content.fontLinks.length && typeof document !== 'undefined') {
      var m2 = content.fontLinks[0].match(/family=([^:&]+)/);
      if (m2) {
        fontName = decodeURIComponent(m2[1]).replace(/\+/g, ' ');
        if (!document.querySelector('link[data-hyperfont="' + fontName + '"]')) {
          var lk = document.createElement('link');
          lk.rel = 'stylesheet'; lk.href = content.fontLinks[0];
          lk.setAttribute('data-hyperfont', fontName);
          document.head.appendChild(lk);
        }
        font = '"' + fontName + '", ' + font;
      }
    }

    var themeRgb = og.themeColor ? cssToRgb(og.themeColor) : null;
    if (themeRgb && rgbLum(themeRgb) > 0.97 && rgbSat(themeRgb) < 0.05) themeRgb = null; // pure white says nothing

    var paletteP = og.image
      ? samplePalette(imageCandidates(resolveUrl(og.image, url), viaName), 3500).catch(function () { return null; })
      : Promise.resolve(null);
    var fontP = fontName && typeof document !== 'undefined' && document.fonts && document.fonts.load
      ? Promise.race([
          Promise.all([document.fonts.load('400 32px "' + fontName + '"'), document.fonts.load('600 32px "' + fontName + '"')]),
          new Promise(function (res) { setTimeout(res, 1500); })
        ]).catch(function () {})
      : Promise.resolve();

    return Promise.all([paletteP, fontP]).then(function (rr) {
      var pal = rr[0];
      var accentRgb =
        (themeRgb && rgbSat(themeRgb) > 0.22 && themeRgb) ||
        (pal && pal.accent) ||
        themeRgb ||
        cssToRgb(colorFromString(host)) || [90, 120, 160];
      var light = themeRgb ? rgbLum(themeRgb) > 0.55 : (pal ? pal.lum > 0.45 : true); // the web defaults to light
      var deep = mix(accentRgb, [8, 10, 16], light ? 0.55 : 0.72);
      return {
        mode: light ? 'light' : 'dark',
        accent: rgbHex(accentRgb),
        deep: rgbHex(deep),
        sky: [rgbHex(mix(deep, [4, 5, 9], 0.5)), rgbHex(deep), rgbHex(mix(accentRgb, light ? [235, 238, 244] : [40, 40, 56], 0.72))],
        paper: light ? rgbHex(mix([250, 249, 246], accentRgb, 0.045)) : rgbHex(mix([26, 22, 18], accentRgb, 0.12)),
        ink: light ? '#232833' : '#ece4d6',
        soft: light ? rgbHex(mix([255, 255, 255], accentRgb, 0.14)) : rgbHex(mix([40, 34, 26], accentRgb, 0.2)),
        wall: light ? rgbHex(mix([238, 235, 228], accentRgb, 0.07)) : rgbHex(mix([36, 28, 20], accentRgb, 0.16)),
        floorBase: light ? rgbHex(mix([210, 205, 196], accentRgb, 0.08)) : '#20180f',
        font: font,
        sigil: content.icons && content.icons[0] ? content.icons[0].href : null,
        hero: og.image ? resolveUrl(og.image, url) : null
      };
    });
  }

  // Public CORS relays, tried in order after a direct attempt. Browsers cannot read
  // cross-origin HTML themselves; native spatial browsers will not need this hop.
  // Self-hosters can replace this list with their own relay.
  var corsProxies = [
    { name: 'direct', wrap: function (u) { return u; } },
    { name: 'allorigins', wrap: function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); } },
    { name: 'corsproxy.io', wrap: function (u) { return 'https://corsproxy.io/?url=' + encodeURIComponent(u); } }
  ];

  function fetchWithTimeout(url, ms, accept) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, {
      signal: ctrl ? ctrl.signal : undefined,
      headers: accept ? { 'Accept': accept } : undefined,
      redirect: 'follow'
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  // Try direct, then relays. Resolves { text, via, wrap } or rejects.
  function fetchPage(url) {
    var i = 0;
    function attempt() {
      if (i >= corsProxies.length) return Promise.reject(new Error('unreachable from a browser tab (network/CORS)'));
      var p = corsProxies[i++];
      return fetchWithTimeout(p.wrap(url), p.name === 'direct' ? 7000 : 15000,
        'application/world+json, text/html;q=0.9, */*;q=0.5')
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text().then(function (text) {
            if (!text || !text.trim()) throw new Error('empty response');
            return { text: text, via: p.name, wrap: p.wrap };
          });
        })
        .catch(function () { return attempt(); });
    }
    return attempt();
  }

  // Build a world manifest from a fetched page (spec §3.5). Resolves async because
  // it samples the page's own imagery/fonts to carry the site's identity into space.
  function synthesize(url, html, opts) {
    opts = opts || {};
    var content = parseHTML(html, url);
    var og = content.og || {};
    var host = hostnameOf(url);
    var via = opts.via || 'direct';
    var desc = og.description ||
      (content.sections[0] && content.sections[0].paragraphs[0] || '').slice(0, 180) ||
      'Auto-generated from this page’s HTML.';
    return deriveTheme(url, content, via).then(function (theme) {
      content.theme = theme;
      var light = theme.mode === 'light';
      return {
        hyperspace: '0.1',
        name: (og.title || content.title || host).slice(0, 80),
        description: desc,
        card: { color: theme.deep, image: og.image ? resolveUrl(og.image, url) : undefined },
        generator: { name: 'hyperspace:reading-room', seed: 0, content: content },
        environment: {
          sky: { type: 'gradient', colors: light ? [theme.sky[2], theme.paper, '#ffffff'].reverse() : theme.sky },
          fog: light ? { color: theme.sky[2], near: 18, far: 70 } : { color: theme.sky[0], near: 12, far: 55 },
          light: { preset: light ? 'day' : 'dusk' }
        },
        spawn: [{ id: 'default', position: [0, 0, 4.5], yaw: 0 }],
        branches: { policy: 'solo' },
        comfort: { motion: 'calm', flashing: false },
        links: { flat: url },
        _synthesized: true,
        _via: via,
        _href: url,
        _base: url
      };
    });
  }

  // When a page cannot be fetched at all, still land somewhere honest.
  function unreachableWorld(url, reason) {
    var host = hostnameOf(url);
    return {
      hyperspace: '0.1',
      name: host,
      description: 'This page couldn’t be fetched from inside a browser tab (' + (reason || 'network/CORS') +
        '). A native spatial browser — or this site publishing one world.json — makes it instant. Spec §3.5 / §7.1.',
      card: { color: colorFromString(host) },
      generator: { name: 'hyperspace:plaza', seed: 4, params: { theme: 'dusk', radius: 10 } },
      environment: { sky: { type: 'gradient', colors: ['#0d0a12', '#221a2e', '#463354'] }, light: { preset: 'dusk' } },
      spawn: [{ id: 'default', position: [0, 0, 6], yaw: 0 }],
      branches: { policy: 'solo' },
      comfort: { motion: 'calm', flashing: false },
      links: { flat: url },
      _synthesized: true,
      _unreachable: true,
      _href: url,
      _base: url
    };
  }

  // JSON world, HTML page, or neither? (Always resolves a promise.)
  function sniffWorld(text, href, base, via) {
    var trimmed = text.replace(/^﻿/, '').trim();
    if (trimmed[0] === '{' || trimmed[0] === '[') {
      try {
        var j = JSON.parse(trimmed);
        if (j && j.hyperspace) return Promise.resolve({ manifest: j, href: href, base: base });
        // JSON but not a world — fall through to error
        throw new Error('URL returned JSON that is not a world manifest (no "hyperspace" member)');
      } catch (e) {
        if (/world manifest/.test(e.message)) throw e;
        // not valid JSON — maybe HTML that starts oddly; fall through
      }
    }
    if (/<[a-z!]/i.test(trimmed)) {
      return synthesize(href.split('#')[0], text, { via: via })
        .then(function (man) { return { manifest: man, href: href, base: base }; });
    }
    throw new Error('URL is neither a world manifest nor an HTML page');
  }

  /* ─────────────────────────── build helpers (H) ─────────────────────────── */

  function Helpers(group, rng, track) {
    var H = {};
    H.mat = function (o) {
      o = o || {};
      var m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(o.color || '#888888'),
        roughness: o.roughness != null ? o.roughness : 0.85,
        metalness: o.metalness != null ? o.metalness : 0.05
      });
      if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity != null ? o.emissiveIntensity : 1; }
      if (o.opacity != null && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; }
      if (o.flat) m.flatShading = true;
      track(m);
      return m;
    };
    H.add = function (mesh, pos, rotY) {
      if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
      if (rotY != null) mesh.rotation.y = deg(rotY);
      group.add(mesh);
      if (mesh.geometry) track(mesh.geometry);
      return mesh;
    };
    H.box = function (sx, sy, sz, matOpts, pos, rotY) {
      return H.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), H.mat(matOpts)), pos, rotY);
    };
    H.cyl = function (rTop, rBot, h, matOpts, pos, rotY, segs) {
      return H.add(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs || 24), H.mat(matOpts)), pos, rotY);
    };
    H.sphere = function (r, matOpts, pos, segs) {
      return H.add(new THREE.Mesh(new THREE.SphereGeometry(r, segs || 24, Math.max(8, (segs || 24) >> 1)), H.mat(matOpts)), pos);
    };

    // Circular ground disc with painted rings
    H.ground = function (radius, opts) {
      opts = opts || {};
      var c = makeCanvas(1024, 1024), ctx = c.getContext('2d');
      ctx.fillStyle = opts.base || '#191d26'; ctx.fillRect(0, 0, 1024, 1024);
      ctx.translate(512, 512);
      var rings = opts.rings != null ? opts.rings : 5;
      for (var i = 1; i <= rings; i++) {
        ctx.beginPath(); ctx.arc(0, 0, (i / rings) * 500, 0, Math.PI * 2);
        ctx.strokeStyle = opts.ring || 'rgba(126,224,255,0.10)';
        ctx.lineWidth = i === rings ? 10 : 2.5;
        ctx.stroke();
      }
      if (opts.checker) {
        for (var q = 0; q < 700; q++) {
          var a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * 495;
          ctx.fillStyle = 'rgba(255,255,255,' + (rng() * 0.025) + ')';
          ctx.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 14, 14);
        }
      }
      var tex = canvasTexture(c); track(tex);
      var mesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 64),
        new THREE.MeshStandardMaterial({ map: tex, roughness: opts.gloss ? 0.35 : 0.95, metalness: opts.gloss ? 0.4 : 0.0 })
      );
      track(mesh.geometry); track(mesh.material);
      mesh.rotation.x = -Math.PI / 2;
      group.add(mesh);
      return mesh;
    };

    // Canvas text panel: title + body lines, returns mesh (widthM wide)
    H.textPanel = function (opts) {
      var W = 1024, pad = 56;
      var c = makeCanvas(W, 8), ctx = c.getContext('2d');
      var fam = opts.font || 'system-ui, -apple-system, Segoe UI, sans-serif';
      var titleFont = '600 52px ' + fam;
      var bodyFont = '400 33px ' + fam;
      var headFont = '600 38px ' + fam;
      // measure pass
      var lines = [], y = pad;
      function measure(text, font, lh, color, gapAfter) {
        ctx.font = font;
        wrapText(ctx, text, W - pad * 2).forEach(function (l) { lines.push({ t: l, font: font, y: y + lh * 0.8, color: color }); y += lh; });
        y += gapAfter || 0;
      }
      ctx = c.getContext('2d');
      if (opts.title) measure(opts.title, titleFont, 62, opts.titleColor || '#f4f7ff', 18);
      if (opts.heading) measure(opts.heading, headFont, 48, opts.accent || '#7ee0ff', 10);
      (opts.body || []).forEach(function (p) { measure(p, bodyFont, 44, opts.bodyColor || '#c9d2e4', 16); });
      if (opts.footer) measure(opts.footer, '400 26px system-ui, sans-serif', 34, 'rgba(200,210,230,0.55)', 0);
      var Hpx = Math.max(160, Math.ceil(y + pad - 16));
      c.width = W; c.height = Hpx; ctx = c.getContext('2d');
      // background
      ctx.fillStyle = opts.bg || 'rgba(16,20,32,0.94)';
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(0, 0, W, Hpx, 28); ctx.fill(); } else ctx.fillRect(0, 0, W, Hpx);
      ctx.strokeStyle = opts.border || 'rgba(126,224,255,0.35)'; ctx.lineWidth = 3;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(2, 2, W - 4, Hpx - 4, 26); ctx.stroke(); }
      lines.forEach(function (l) { ctx.font = l.font; ctx.fillStyle = l.color; ctx.fillText(l.t, pad, l.y); });
      var tex = canvasTexture(c); track(tex);
      var wM = opts.width || 2.0, hM = wM * Hpx / W;
      var mesh = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      track(mesh.geometry); track(mesh.material);
      mesh.userData.hyperAlt = opts.alt || opts.title || '';
      return mesh;
    };

    // Floating label sprite (billboard)
    H.label = function (text, opts) {
      opts = opts || {};
      var pxH = 64, font = '600 ' + pxH + 'px system-ui, -apple-system, sans-serif';
      var mc = makeCanvas(8, 8); var mctx = mc.getContext('2d'); mctx.font = font;
      var w = Math.ceil(mctx.measureText(text).width) + 72;
      var c = makeCanvas(w, pxH + 56), ctx = c.getContext('2d');
      ctx.fillStyle = opts.bg || 'rgba(8,10,18,0.78)';
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(0, 0, w, pxH + 56, 34); ctx.fill(); } else ctx.fillRect(0, 0, w, pxH + 56);
      ctx.font = font; ctx.fillStyle = opts.color || '#eef4ff';
      ctx.fillText(text, 36, pxH + 8);
      var tex = canvasTexture(c); track(tex);
      var sm = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      track(sm);
      var sp = new THREE.Sprite(sm);
      var hM = opts.height || 0.34;
      sp.scale.set(hM * w / (pxH + 56), hM, 1);
      sp.renderOrder = 12;
      return sp;
    };

    H.lamp = function (pos, color) {
      var g = new THREE.Group();
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 10), H.mat({ color: '#2a2f3d', roughness: 0.6 }));
      pole.position.y = 1.3; g.add(pole); track(pole.geometry);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), H.mat({ color: '#0c0f16', emissive: color || '#9fd8ff', emissiveIntensity: 1.6 }));
      bulb.position.y = 2.65; g.add(bulb); track(bulb.geometry);
      g.position.set(pos[0], pos[1], pos[2]);
      group.add(g);
      return g;
    };

    H.rng = rng;
    H.group = group;
    return H;
  }

  /* ────────────────────────────── generators ────────────────────────────── */
  // A generator is a named, deterministic, side-effect-free procedure (spec §5.3).
  // ctx = { THREE, manifest, group, rng, H, viewer }
  var generators = {};

  // hyperspace:plaza — the default world of every origin.
  generators['hyperspace:plaza'] = function (ctx) {
    var m = ctx.manifest, H = ctx.H, rng = ctx.rng, p = m.generator.params;
    var R = p.radius || 14;
    ctx.boundsRadius = R - 0.6;
    var theme = p.theme || 'dusk';
    var accents = { day: '#3d84ff', dusk: '#7ee0ff', night: '#8fb7ff', nebula: '#c9a7ff' };
    var accent = accents[theme] || '#7ee0ff';
    H.ground(R, { base: theme === 'nebula' ? '#131022' : '#171b25', ring: 'rgba(126,224,255,0.12)', checker: true });

    // Name totem
    var totem = H.cyl(0.42, 0.55, 2.6, { color: '#232936', roughness: 0.5, metalness: 0.3 }, [0, 1.3, 0], 0, 8);
    var name = H.textPanel({ title: localized(m.name), body: localized(m.description) ? [localized(m.description)] : [], width: 2.4, accent: accent });
    name.position.set(0, 2.6 + name.geometry.parameters.height / 2 + 0.25, 0);
    H.add(name);
    var name2 = name.clone(); name2.rotation.y = Math.PI; H.add(name2);
    var halo = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.035, 10, 48), H.mat({ color: '#0a0c14', emissive: accent, emissiveIntensity: 1.4 }));
    halo.position.y = 2.75; halo.rotation.x = Math.PI / 2; H.add(halo);

    // Benches + lamps around
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2 + 0.35;
      H.box(1.6, 0.42, 0.5, { color: '#262c3a', roughness: 0.8 }, [Math.sin(a) * R * 0.5, 0.21, Math.cos(a) * R * 0.5], a * 180 / Math.PI + 90);
      H.lamp([Math.sin(a) * (R - 1.6), 0, Math.cos(a) * (R - 1.6)], accent);
    }
    // Floating light motes
    var motes = [];
    for (var j = 0; j < 26; j++) {
      var mote = H.sphere(0.045 + rng() * 0.04, { color: '#101420', emissive: accent, emissiveIntensity: 2.2 },
        [(rng() * 2 - 1) * R * 0.8, 1 + rng() * 3.4, (rng() * 2 - 1) * R * 0.8], 8);
      mote.userData._ph = rng() * Math.PI * 2;
      motes.push(mote);
    }
    ctx.group.userData.animate = function (dt, t) {
      motes.forEach(function (mo) { mo.position.y += Math.sin(t * 0.8 + mo.userData._ph) * 0.0016; });
      halo.rotation.z = t * 0.25;
    };
  };

  // hyperspace:reading-room — any document becomes a room (spec §5.3, §7.3).
  // When the content carries a theme (Hyperview style transfer), the room wears
  // the source site's colors, typography, imagery and sigil.
  generators['hyperspace:reading-room'] = function (ctx) {
    var m = ctx.manifest, H = ctx.H;
    var content = m.generator.params.content || m.generator.content ||
      { title: localized(m.name), sections: [{ heading: '', paragraphs: [localized(m.description) || 'This page had no readable content.'] }], links: [] };
    var T = content.theme || null;
    var light = T && T.mode === 'light';
    // panel style: themed, or the kit's warm default
    var P = T ? {
      bg: T.paper, border: T.accent + '88', accent: light ? rgbHex(mix(cssToRgb(T.accent) || [120, 90, 40], [30, 34, 44], 0.35)) : T.accent,
      ink: T.ink, titleColor: light ? T.ink : '#f6efe2', font: T.font
    } : {
      bg: 'rgba(52,36,17,0.96)', border: 'rgba(255,196,110,0.45)', accent: '#ffcf87',
      ink: '#eddcc2', titleColor: '#ffedd2', font: null
    };
    var wallColor = T ? T.wall : '#2b2013';
    var floorBase = T ? T.floorBase : '#20180f';
    var lampColor = T ? T.accent : '#ffc46e';

    var R = 8.4;
    ctx.boundsRadius = R - 0.7;
    H.ground(R, { base: floorBase, ring: T ? T.accent + '22' : 'rgba(255,196,110,0.10)', rings: 3 });
    // rug
    var rug = H.cyl(1.9, 1.9, 0.02, { color: T ? T.deep : '#1c0f06', roughness: 1, metalness: 0 }, [0, 0.011, 0], 0, 48);
    rug.userData.hyperAlt = 'A round rug at the center of the reading room.';

    // Walls: low cylinder shell (open top)
    var wall = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 4.6, 48, 1, true),
      H.mat({ color: wallColor, roughness: 0.95 }));
    wall.material.side = THREE.BackSide; wall.position.y = 2.3; H.add(wall);

    // Title frieze over the "hearth" (at -Z)
    var frieze = H.textPanel({ title: content.title, body: content.byline ? [content.byline] : [], width: 4.1, accent: P.accent, bg: T ? P.bg : 'rgba(56,38,18,0.97)', border: P.border, titleColor: P.titleColor, bodyColor: P.ink, font: P.font, alt: 'Title: ' + content.title });
    frieze.position.set(0, 2.6, -R + 0.55); H.add(frieze);
    var hearth = H.box(2.8, 1.15, 0.5, { color: T ? T.deep : '#241a10', emissive: T ? T.accent : '#ff9a3d', emissiveIntensity: light ? 0.35 : 0.55 }, [0, 0.575, -R + 0.35]);
    hearth.userData.hyperAlt = 'A warm hearth below the title.';

    // The site's sigil (its own icon) hangs over the hearth
    if (T && T.sigil) {
      var sigFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.05), H.mat({ color: T.deep, roughness: 0.4, metalness: 0.4 }));
      sigFrame.position.set(-2.75, 2.35, -R + 0.42);
      sigFrame.visible = false;
      var sigMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      var sig = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), sigMat);
      sig.position.z = 0.032; sigFrame.add(sig);
      ctx.group.add(sigFrame);
      loadImage(imageCandidates(T.sigil, m._via), 8000).then(function (img) {
        var tex = new THREE.Texture(img); tex.needsUpdate = true; tex.encoding = THREE.sRGBEncoding;
        sigMat.map = tex; sigMat.needsUpdate = true; sigFrame.visible = true;
      }).catch(function () {});
    }
    // The page's lead image (og:image) mounted wide above the frieze
    if (T && T.hero) {
      var heroFrame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.42, 0.06), H.mat({ color: T.deep, roughness: 0.45, metalness: 0.35 }));
      heroFrame.position.set(0, 3.85, -R + 0.38);
      heroFrame.visible = false;
      var heroMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      var hero = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 1.28), heroMat);
      hero.position.z = 0.036; heroFrame.add(hero);
      ctx.group.add(heroFrame);
      loadImage(imageCandidates(T.hero, m._via), 9000).then(function (img) {
        var tex = new THREE.Texture(img); tex.needsUpdate = true; tex.encoding = THREE.sRGBEncoding;
        heroMat.map = tex; heroMat.needsUpdate = true; heroFrame.visible = true;
      }).catch(function () {});
    }

    // Sections as wall panels, clockwise in reading order
    var secs = (content.sections || []).slice(0, 9);
    var start = Math.PI * 0.78, span = Math.PI * 1.55;
    secs.forEach(function (s, i) {
      var a = start + (secs.length === 1 ? span / 2 : (i / (secs.length - 1)) * span);
      var body = (s.paragraphs || []).join('\n').slice(0, 460);
      if (body.length === 460) body += ' …';
      var panel = H.textPanel({
        heading: s.heading || (i === 0 ? 'Introduction' : 'Section ' + (i + 1)),
        body: body ? [body] : [],
        width: 2.5, accent: P.accent, bg: P.bg, border: P.border,
        bodyColor: P.ink, font: P.font,
        footer: (i + 1) + ' / ' + secs.length,
        alt: 'Section: ' + (s.heading || i + 1)
      });
      var px = Math.sin(a) * (R - 0.35), pz = Math.cos(a) * (R - 0.35);
      panel.position.set(px, 1.35 + Math.min(1.1, panel.geometry.parameters.height / 2), pz);
      panel.lookAt(0, panel.position.y, 0);
      H.add(panel);
    });

    // Links become doors (spec §7.3: <a> → small doors)
    var links = (content.links || []).slice(0, 5);
    links.forEach(function (l, i) {
      // Register as real portals so the core builds trust UI for them
      m.portals.push({
        id: 'door-' + i, href: l.href, title: l.title, shape: 'door',
        position: null, size: [1.1, 2.2], color: T ? T.accent : undefined
      });
    });
    // (positions resolved by the auto-ring in a second normalize pass below)
    var loose = m.portals.filter(function (p) { return !p.position; });
    loose.forEach(function (p, i) {
      var a = -Math.PI * 0.42 + (i / Math.max(1, loose.length - 1) || 0) * Math.PI * 0.84;
      p.position = [Math.sin(a) * (R - 0.9), 0, Math.cos(a) * (R - 0.9)];
      p.yaw = a * 180 / Math.PI + 180;
    });

    // The page's images become framed pieces on easels. Each tries a cascade of
    // sources (direct → image CDN → the page's relay) and pops in only on success.
    var imgs = [];
    (content.sections || []).forEach(function (s) { (s.images || []).forEach(function (u) { if (imgs.length < 4 && u !== (T && T.hero)) imgs.push(u); }); });
    if (imgs.length) {
      var slots = [Math.PI * 0.62, Math.PI * 1.38, Math.PI * 0.88, Math.PI * 1.12];
      imgs.forEach(function (src, i) {
        var a = slots[i % slots.length];
        var ex = Math.sin(a) * 4.7, ez = Math.cos(a) * 4.7;
        var easel = new THREE.Group();
        easel.position.set(ex, 0, ez);
        easel.lookAt(0, 0, 0);
        easel.visible = false; // pops in only if the image actually loads
        var legMat = { color: T ? T.deep : '#3a2a18' };
        var leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.6, 8), H.mat(legMat));
        leg1.position.set(-0.3, 0.8, 0.08); leg1.rotation.z = 0.16; easel.add(leg1);
        var leg2 = leg1.clone(); leg2.position.x = 0.3; leg2.rotation.z = -0.16; easel.add(leg2);
        var leg3 = leg1.clone(); leg3.position.set(0, 0.8, -0.16); leg3.rotation.z = 0; leg3.rotation.x = -0.2; easel.add(leg3);
        var frame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 1.06, 0.05), H.mat({ color: T ? T.deep : '#241a10', roughness: 0.5 }));
        frame.position.set(0, 1.28, 0.1); frame.rotation.x = -0.09; easel.add(frame);
        var mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        var pic = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.94), mat);
        pic.position.z = 0.032; frame.add(pic);
        ctx.group.add(easel);
        loadImage(imageCandidates(src, m._via), 10000).then(function (img) {
          var tex = new THREE.Texture(img); tex.needsUpdate = true;
          tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
          mat.map = tex; mat.needsUpdate = true;
          if (img.width) {
            var ar = img.height / img.width;
            pic.scale.y = clamp(ar / (0.94 / 1.22), 0.6, 1.5);
          }
          easel.visible = true;
        }).catch(function () { /* unreachable image: easel stays hidden */ });
      });
    }

    // Reading lamps
    H.lamp([-3, 0, 2.4], lampColor); H.lamp([3, 0, 2.4], lampColor);
    H.lamp([-2.6, 0, -5.6], lampColor); H.lamp([2.6, 0, -5.6], lampColor);
  };

  // hyperspace:gallery — hangs a page's media in a hall.
  generators['hyperspace:gallery'] = function (ctx) {
    var m = ctx.manifest, H = ctx.H;
    var R = 12; ctx.boundsRadius = R - 0.6;
    H.ground(R, { base: '#20242e', ring: 'rgba(255,255,255,0.06)', rings: 2, gloss: true });
    var imgs = (m.generator.content && m.generator.content.sections || [])
      .reduce(function (acc, s) { return acc.concat(s.images || []); }, [])
      .concat(m.generator.params.images || []).slice(0, 10);
    var loader = new THREE.TextureLoader(); loader.crossOrigin = 'anonymous';
    imgs.forEach(function (src, i) {
      var a = (i / Math.max(1, imgs.length)) * Math.PI * 2;
      var frame = H.box(1.7, 1.25, 0.06, { color: '#11141c' }, [Math.sin(a) * (R - 1.2), 1.7, Math.cos(a) * (R - 1.2)], a * 180 / Math.PI + 180);
      var matter = new THREE.MeshBasicMaterial({ color: 0x222833 });
      var pic = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 1.11), matter);
      pic.position.z = 0.035; frame.add(pic);
      loader.load(resolveUrl(src, m._base), function (t) { t.encoding = THREE.sRGBEncoding; matter.map = t; matter.needsUpdate = true; });
    });
    if (!imgs.length) {
      var note = H.textPanel({ title: localized(m.name), body: ['This gallery found no media to hang.'], width: 2.2 });
      note.position.set(0, 1.8, -4); H.add(note);
    }
  };

  /* ────────────────────────────── the Viewer ────────────────────────────── */

  function Viewer(container, opts) {
    if (!(this instanceof Viewer)) return new Viewer(container, opts);
    var V = this;
    opts = V.opts = assign({ bindHash: false, touchUI: true, dpr: 2 }, opts || {});
    V.container = (typeof container === 'string') ? document.querySelector(container) : container;
    V.container.classList.add('hyperspace-viewer');
    if (getComputedStyle(V.container).position === 'static') V.container.style.position = 'relative';

    /* renderer */
    var renderer = V.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, opts.dpr));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.xr.enabled = true;
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
    V.container.appendChild(renderer.domElement);

    /* CSS3D layer for live panels (flat mode only) */
    V.css = null;
    if (THREE.CSS3DRenderer) {
      var cssR = new THREE.CSS3DRenderer();
      cssR.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
      V.container.appendChild(cssR.domElement);
      V.css = cssR;
    }

    /* scene & player rig */
    var scene = V.scene = new THREE.Scene();
    var rig = V.rig = new THREE.Group();           // the traveler
    var camera = V.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 400);
    camera.position.set(0, EYE, 0);
    rig.add(camera);
    scene.add(rig);

    // In-scene fade (works identically in flat and XR — DOM overlays don't exist in XR)
    var fade = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    fade.renderOrder = 1000; fade.frustumCulled = false;
    camera.add(fade);
    V._fade = { mesh: fade, target: 0, speed: 3.2, pending: [] };

    /* state */
    V.world = null;            // { group, manifest, portals:[], boundsRadius, floorY }
    V.branch = null;
    V.history = [];
    V._listeners = {};
    V._portalCooldown = 0;
    V._nearPortal = null;
    V.player = {
      get position() { return rig.position.clone(); },
      set position(p) { rig.position.copy(p); },
      get yaw() { return rig.rotation.y * 180 / Math.PI; },
      set yaw(d) { rig.rotation.y = deg(d); }
    };

    /* controls */
    V._keys = {};
    V._look = { yaw: 0, pitch: 0 };
    V._stick = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, el: null };
    V._drag = { id: null, lx: 0, ly: 0 };
    V._vel = new THREE.Vector3();
    V._snapReady = true;
    V._installControls();
    if (opts.touchUI) V._installStickUI();

    /* resize */
    V._onResize = function () {
      var w = V.container.clientWidth || 1, h = V.container.clientHeight || 1;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (V.css) V.css.setSize(w, h);
    };
    global.addEventListener('resize', V._onResize);
    V._onResize();

    /* hash binding (deep links, spec §6.3) */
    if (opts.bindHash) {
      V._onHash = function () {
        if (V._settingHash) return;
        var f = parseFragment(global.location.href);
        if (f.world) {
          var target = 'world:' + f.world;
          if (!V.world || target !== V.world.manifest._href || (f.branch || null) !== V.branch) {
            V.goto(target + (f.branch ? '#branch=' + encodeURIComponent(f.branch) : ''));
          }
        } else if (f.view) {
          if (!V.world || f.view !== V.world.manifest._href) V.goto(f.view);
        }
      };
      global.addEventListener('hashchange', V._onHash);
    }

    /* main loop */
    var clock = new THREE.Clock();
    renderer.setAnimationLoop(function () {
      var dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
      V._tickControls(dt);
      V._tickPortals(dt);
      var f = V._fade;
      f.mesh.material.opacity = f.target > f.mesh.material.opacity
        ? Math.min(f.target, f.mesh.material.opacity + f.speed * dt)
        : Math.max(f.target, f.mesh.material.opacity - f.speed * dt);
      if (f.pending.length) {
        f.pending = f.pending.filter(function (p) {
          if (Math.abs(f.mesh.material.opacity - p.v) < 0.01) { p.resolve(); return false; }
          return true;
        });
      }
      if (V.world && V.world.group.userData.animate) V.world.group.userData.animate(dt, t);
      V.emit('tick', { dt: dt, t: t });
      renderer.render(scene, camera);
      if (V.css && !renderer.xr.isPresenting && V.world && V.world.hasLive) V.css.render(scene, camera);
    });
  }

  /* events */
  Viewer.prototype.on = function (ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); return this; };
  Viewer.prototype.off = function (ev, fn) {
    var l = this._listeners[ev]; if (!l) return this;
    var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); return this;
  };
  Viewer.prototype.emit = function (ev, data) {
    var l = this._listeners[ev]; if (!l) return;
    for (var i = 0; i < l.length; i++) { try { l[i](data); } catch (e) { console.error('[hyperspace] listener error', e); } }
  };

  /* fade helper — multiple awaiters allowed; each resolves when ITS target is reached */
  Viewer.prototype._fadeTo = function (v) {
    var V = this;
    return new Promise(function (res) {
      V._fade.target = v;
      if (Math.abs(V._fade.mesh.material.opacity - v) < 0.01) res();
      else V._fade.pending.push({ v: v, resolve: res });
    });
  };

  /* ── source resolution: registry / data: / http(s) ── */
  Viewer.prototype._resolve = function (source) {
    var V = this;
    if (typeof source === 'object') return Promise.resolve({ manifest: source, href: source._href || ('inline:' + localized(source.name)), base: source._base });
    var href = String(source);
    if (href.indexOf('world:') === 0) {
      var id = href.slice(6).split('#')[0]; // fragment (#pos/#branch) is arrival state, not identity
      var reg = registry[id];
      return reg ? Promise.resolve({ manifest: reg, href: href, base: reg._base })
        : Promise.reject(new Error('Unknown embedded world "' + id + '"'));
    }
    href = resolveUrl(href);
    var clean = href.split('#')[0];
    // data: URLs — no CORS, fetch directly and sniff JSON-vs-HTML
    if (/^(data|blob):/i.test(clean)) {
      return fetch(clean).then(function (r) { return r.text(); })
        .then(function (text) { return sniffWorld(text, href, clean, 'direct'); });
    }
    // http(s): native world.json if the site has one; otherwise synthesize a world
    // from the page's own HTML (spec §3.5), via CORS relays when the browser must.
    return fetchPage(clean)
      .then(function (res) { return sniffWorld(res.text, href, clean, res.via); })
      .catch(function (err) {
        if (/world manifest|neither/.test(err.message)) throw err; // real content-type errors surface
        return { manifest: unreachableWorld(clean, err.message), href: href, base: clean };
      });
  };

  /* parse #pos=…&yaw=…&spawn=…&branch=… (spec §6.3) */
  function parseFragment(href) {
    var out = {};
    var h = (href.split('#')[1] || '');
    if (!h) return out;
    h.split('&').forEach(function (kv) {
      var p = kv.split('='), k = decodeURIComponent(p[0] || ''), v = decodeURIComponent(p[1] || '');
      if (k === 'pos') { var xyz = v.split(',').map(Number); if (xyz.length === 3 && xyz.every(isFinite)) out.pos = xyz; }
      else if (k === 'yaw' && isFinite(+v)) out.yaw = +v;
      else if (k === 'spawn') out.spawn = v;
      else if (k === 'branch') out.branch = v;
      else if (k === 'world') out.world = v; // registry shorthand used by bindHash
      else if (k === 'view') out.view = v;   // Hyperview: any URL as a world
    });
    return out;
  }
  Viewer.prototype._hrefFromHash = function () {
    var f = parseFragment(global.location.href);
    return f.world ? 'world:' + f.world : null;
  };

  /* ── load: build a world into the scene ── */
  Viewer.prototype.load = function (source, arrive) {
    var V = this;
    arrive = arrive || {};
    V.emit('worldloading', { source: typeof source === 'string' ? source : localized(source.name) });
    return V._resolve(source).then(function (res) {
      var frag = typeof source === 'string' ? parseFragment(source) : {};
      var m = normalize(res.manifest, res.base, res.href);
      // branch resolves before build so generators can read runtime branch state (spec §8)
      V.branch = arrive.branch || frag.branch || null;
      V._buildWorld(m);
      // spawn
      var sp = m.spawn[0];
      if (arrive.spawn || frag.spawn) {
        var found = m.spawn.filter(function (s) { return s.id === (arrive.spawn || frag.spawn); })[0];
        if (found) sp = found;
      }
      var pos = arrive.pos || frag.pos || sp.position || [0, 0, 6];
      var yaw = (arrive.yaw != null ? arrive.yaw : (frag.yaw != null ? frag.yaw : (sp.yaw || 0)));
      V.rig.position.set(pos[0], V.world.floorY, pos[2]);
      V.player.yaw = yaw;
      V._look.pitch = 0; V.camera.rotation.x = 0;
      V._portalCooldown = 1.6;
      // history + hash (shareable deep links, spec §6.3)
      V.history.push({ href: m._href, name: localized(m.name) });
      var h = null;
      if (m._href.indexOf('world:') === 0) {
        h = '#world=' + m._href.slice(6) + (V.branch ? '&branch=' + encodeURIComponent(V.branch) : '');
      } else if (/^https?:/i.test(m._href) && m._href.length < 1500) {
        h = '#view=' + encodeURIComponent(m._href.split('#')[0]);
      }
      if (V.opts.bindHash && h) {
        V._settingHash = true;
        try { global.history.replaceState(null, '', h); } catch (e) { global.location.hash = h; }
        setTimeout(function () { V._settingHash = false; }, 0);
      }
      V.emit('worldchanged', { manifest: m, href: m._href, card: cardFor(m), branch: V.branch });
      return m;
    }).catch(function (err) {
      console.error('[hyperspace]', err);
      V.emit('error', { message: err.message || String(err) });
      throw err;
    });
  };

  /* traversal = navigation, with the fade and the trust chip (spec §6.1–6.2).
     A traversal requested mid-traversal queues and runs next — never silently dropped. */
  Viewer.prototype.goto = function (href, arrive) {
    var V = this;
    if (V._traversing) {
      V._queued = { href: href, arrive: arrive };
      return Promise.resolve(null);
    }
    V._traversing = true;
    var dest = typeof href === 'string' ? href : (href && href._href) || 'inline world';
    V.emit('traversestart', { href: dest, origin: originLabel(dest) });
    var finish = function () {
      V._traversing = false;
      if (V._queued) { var q = V._queued; V._queued = null; V.goto(q.href, q.arrive); }
    };
    return V._fadeTo(1)
      .then(function () { return V.load(href, arrive); })
      .then(function (m) { return V._fadeTo(0).then(function () { finish(); return m; }); })
      .catch(function (err) { return V._fadeTo(0).then(function () { finish(); throw err; }); });
  };

  Viewer.prototype.back = function () {
    var V = this;
    if (V.history.length < 2) return Promise.resolve(null);
    V.history.pop();                       // current
    var prev = V.history.pop();            // destination (load() will re-push)
    return V.goto(prev.href);
  };

  function originLabel(href) {
    if (!href) return 'unknown';
    if (href.indexOf('world:') === 0) return 'embedded · this file';
    if (href.indexOf('data:') === 0) return 'data: URL · fetched at runtime';
    if (href.indexOf('inline:') === 0) return 'inline manifest';
    try { return new URL(href).origin; } catch (e) { return href.slice(0, 40); }
  }
  Viewer.prototype.originLabel = originLabel;

  /* ── world construction ── */
  Viewer.prototype._buildWorld = function (m) {
    var V = this;
    if (V.world) V._disposeWorld();
    var group = new THREE.Group();
    var disposables = [];
    var track = function (x) { if (x) disposables.push(x); return x; };
    V.scene.add(group);

    var world = V.world = { group: group, manifest: m, portals: [], boundsRadius: 20, floorY: 0, disposables: disposables, hasLive: false };

    /* environment */
    var env = m.environment;
    var sky = env.sky || { type: 'gradient', colors: ['#0a1020', '#182642', '#2c4a6e'] };
    // sky.colors are declared zenith → horizon (top first)
    var skyTex = sky.type === 'color'
      ? gradientTexture([sky.color || '#0a1020', sky.color || '#0a1020'])
      : gradientTexture(sky.colors || ['#0a1020', '#182642']);
    track(skyTex);
    var skyMesh = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 20),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
    skyMesh.renderOrder = -100;
    track(skyMesh.geometry); track(skyMesh.material);
    group.add(skyMesh);

    if (env.stars || (env.light && env.light.preset === 'night')) {
      var N = 1600, posArr = new Float32Array(N * 3), rr = rngFrom((m.generator && m.generator.seed || 0) + 7);
      for (var i = 0; i < N; i++) {
        var th = rr() * Math.PI * 2, ph = Math.acos(rr() * 0.95), rad = 150 + rr() * 30;
        posArr[i * 3] = Math.cos(th) * Math.sin(ph) * rad;
        posArr[i * 3 + 1] = Math.abs(Math.cos(ph)) * rad * 0.9 + 4;
        posArr[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * rad;
      }
      var sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      var smat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.85, fog: false });
      track(sg); track(smat);
      group.add(new THREE.Points(sg, smat));
    }

    if (env.fog) {
      V.scene.fog = new THREE.Fog(new THREE.Color(env.fog.color || '#0a1020'), env.fog.near || 20, env.fog.far || 100);
    } else V.scene.fog = null;

    var preset = (env.light && env.light.preset) || 'dusk';
    var L = {
      day: [['#bfd9ff', '#8a7a5a', 0.95], ['#fff3d8', 0.9, [40, 60, 20]]],
      dusk: [['#7a86c8', '#4a3a52', 0.75], ['#ffb37a', 0.55, [-30, 30, 40]]],
      night: [['#3d548c', '#1a2236', 0.9], ['#aac4ff', 0.65, [-20, 50, -30]]],
      studio: [['#ffffff', '#666677', 1.0], ['#ffffff', 0.7, [20, 40, 20]]]
    }[preset] || null;
    if (L) {
      var hemi = new THREE.HemisphereLight(new THREE.Color(L[0][0]), new THREE.Color(L[0][1]), L[0][2]);
      group.add(hemi);
      var dir = new THREE.DirectionalLight(new THREE.Color(L[1][0]), L[1][1]);
      dir.position.set(L[1][2][0], L[1][2][1], L[1][2][2]);
      group.add(dir);
      group.add(new THREE.AmbientLight(0x202838, preset === 'night' ? 0.5 : 0.2));
    }

    /* content: authored scene, else generator */
    var rng = rngFrom(m.generator ? m.generator.seed : 1);
    var H = Helpers(group, rng, track);
    var ctx = { THREE: THREE, manifest: m, group: group, rng: rng, H: H, viewer: V, boundsRadius: null };

    if (m.scene && m.scene.src && THREE.GLTFLoader) {
      var loader = new THREE.GLTFLoader();
      loader.load(resolveUrl(m.scene.src, m._base), function (gltf) {
        var s = gltf.scene;
        if (m.scene.scale) s.scale.setScalar(m.scene.scale);
        group.add(s);
        // node conventions (spec §5.2): extras.hyperspace.{portal,spawn,panel}
        s.traverse(function (n) {
          var hx = n.userData && n.userData.hyperspace;
          if (hx && hx.portal && hx.portal.href) {
            var wp = new THREE.Vector3(); n.getWorldPosition(wp);
            V._buildPortal(assign({ position: [wp.x, 0, wp.z], title: hx.portal.title }, hx.portal), H);
          }
        });
        V.emit('sceneready', {});
      }, undefined, function (err) {
        console.warn('[hyperspace] glTF failed, falling back to generator:', err && err.message);
        runGenerator();
      });
      world.boundsRadius = 60;
    } else {
      runGenerator();
    }

    function runGenerator() {
      if (!m.generator) m.generator = { name: 'hyperspace:plaza', seed: 0, params: {} };
      var gname = m.generator.name;
      var gen = generators[gname] || generators['hyperspace:plaza'];
      if (!generators[gname]) console.warn('[hyperspace] unknown generator "' + gname + '", using plaza');
      gen(ctx);
      if (ctx.boundsRadius) world.boundsRadius = ctx.boundsRadius;
      if (ctx.bounds) world.bounds = ctx.bounds;
    }

    /* declarative entities */
    m.entities.forEach(function (e) {
      var geo = null, prim = e.primitive || 'box';
      if (prim === 'box') geo = new THREE.BoxGeometry(1, 1, 1);
      else if (prim === 'sphere') geo = new THREE.SphereGeometry(0.5, 24, 16);
      else if (prim === 'cylinder') geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
      else if (prim === 'cone') geo = new THREE.ConeGeometry(0.5, 1, 24);
      else if (prim === 'torus') geo = new THREE.TorusGeometry(0.5, 0.16, 12, 36);
      else if (prim === 'plane') geo = new THREE.PlaneGeometry(1, 1);
      else if (prim === 'text') {
        var panel = H.textPanel({ body: [e.text || ''], width: (e.scale && e.scale[0]) || 1.6, alt: e.alt });
        panel.position.set.apply(panel.position, e.position || [0, 1.5, 0]);
        if (e.rotation) panel.rotation.set(deg(e.rotation[0]), deg(e.rotation[1]), deg(e.rotation[2]));
        group.add(panel);
        return;
      }
      track(geo);
      var mesh = new THREE.Mesh(geo, H.mat(e.material || {}));
      mesh.position.set.apply(mesh.position, e.position || [0, 0.5, 0]);
      if (e.rotation) mesh.rotation.set(deg(e.rotation[0]), deg(e.rotation[1]), deg(e.rotation[2]));
      if (e.scale) { if (typeof e.scale === 'number') mesh.scale.setScalar(e.scale); else mesh.scale.set.apply(mesh.scale, e.scale); }
      mesh.userData.hyperAlt = e.alt || '';
      group.add(mesh);
    });

    /* panels & portals (core-built so trust UI stays uniform, spec §6.2/§7.1) */
    m.panels.forEach(function (p) { V._buildPanel(p, H); });
    m.portals.forEach(function (p) { V._buildPortal(p, H); });
  };

  /* kiosk panels — flat web content in the world (spec §7.1) */
  Viewer.prototype._buildPanel = function (p, H) {
    var V = this, m = V.world.manifest;
    var w = (p.size && p.size[0]) || 1.3, h = (p.size && p.size[1]) || 0.95;
    var g = new THREE.Group();
    g.position.set.apply(g.position, p.position || [0, 1.5, -4]);
    g.rotation.y = deg(p.yaw || 0);

    // frame + baked card (always present; the honest fallback)
    var frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), H.mat({ color: '#141824', roughness: 0.4, metalness: 0.5 }));
    g.add(frame);
    var src = resolveUrl(p.src, m._base);
    var baked = H.textPanel({
      title: p.title || 'Web panel',
      body: [(originLabel(src)) + '\nLive page — if this stays a card, your viewer or the site blocks embedding.\nNative spatial browsers composite pages as secure system panels (spec §7.1).'],
      width: w, footer: src.slice(0, 80), alt: 'Web panel: ' + (p.title || src)
    });
    baked.position.z = 0.032;
    g.add(baked);

    // live iframe via CSS3D — flat mode only, never in XR (DOM cannot composite there)
    if (V.css && p.mode !== 'image' && !V.renderer.xr.isPresenting) {
      var pxW = Math.round(w * PX_PER_M), pxH = Math.round(h * PX_PER_M);
      var el = document.createElement('iframe');
      el.src = src;
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
      el.setAttribute('referrerpolicy', 'no-referrer');
      el.style.cssText = 'width:' + pxW + 'px;height:' + pxH + 'px;border:0;border-radius:10px;background:transparent;pointer-events:auto;box-shadow:0 12px 60px rgba(0,0,0,.5);';
      var obj = new THREE.CSS3DObject(el);
      obj.scale.setScalar(1 / PX_PER_M);
      var wp = new THREE.Vector3(); // place at panel's world transform
      g.updateMatrixWorld(true);
      obj.position.copy(g.getWorldPosition(wp));
      obj.position.y = g.position.y;
      obj.rotation.y = g.rotation.y;
      obj.position.add(new THREE.Vector3(0, 0, 0.06).applyEuler(g.rotation));
      V.world.group.add(obj);
      V.world.hasLive = true;
    }
    V.world.group.add(g);
  };

  /* portals — hyperlinks with a pose (spec §6) */
  Viewer.prototype._buildPortal = function (p, H) {
    var V = this;
    var g = new THREE.Group();
    g.position.set(p.position[0], p.position[1] || 0, p.position[2]);
    g.rotation.y = deg(p.yaw || 0);
    var w = p.size[0], h = p.size[1];
    var accent = p.color || '#7ee0ff';

    if (p.shape === 'door') {
      var jamb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, h + 0.16, 0.14), H.mat({ color: '#232936', roughness: 0.5 }));
      jamb.position.y = h / 2; g.add(jamb);
    } else if (p.shape === 'arch') {
      var la = new THREE.Mesh(new THREE.BoxGeometry(0.16, h, 0.16), H.mat({ color: '#232936' })); la.position.set(-w / 2, h / 2, 0); g.add(la);
      var ra = la.clone(); ra.position.x = w / 2; g.add(ra);
      var top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.16, 0.16), H.mat({ color: '#232936' })); top.position.y = h + 0.08; g.add(top);
    } else { // ring — the wormhole mouth
      var R = Math.max(w, h) / 2;
      var torus = new THREE.Mesh(new THREE.TorusGeometry(R, 0.055, 12, 64),
        H.mat({ color: '#0a0c14', emissive: accent, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.6 }));
      torus.position.y = R + 0.12; g.add(torus);
      g.userData._torus = torus;
    }

    // the event-horizon disc (swirl, additive)
    var dc = makeCanvas(256, 256), dctx = dc.getContext('2d');
    var gr = dctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.35, accent + '');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = gr; dctx.fillRect(0, 0, 256, 256);
    dctx.globalCompositeOperation = 'destination-out';
    for (var s = 0; s < 3; s++) {
      dctx.beginPath();
      for (var a = 0; a < Math.PI * 2; a += 0.08) {
        var rr = 20 + a * 16 + s * 24;
        var x = 128 + Math.cos(a + s * 2.1) * rr, y = 128 + Math.sin(a + s * 2.1) * rr;
        a === 0 ? dctx.moveTo(x, y) : dctx.lineTo(x, y);
      }
      dctx.lineWidth = 7; dctx.strokeStyle = 'rgba(0,0,0,0.5)'; dctx.stroke();
    }
    var dtex = canvasTexture(dc);
    var discR = (p.shape === 'ring' ? Math.max(w, h) / 2 - 0.07 : Math.min(w, h) / 2 + 0.28);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(discR, 48),
      new THREE.MeshBasicMaterial({ map: dtex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    disc.position.y = (p.shape === 'ring') ? Math.max(w, h) / 2 + 0.12 : h / 2;
    disc.renderOrder = 5;
    g.add(disc);
    g.userData._disc = disc;

    // trust UI: destination title + ORIGIN, always visible (spec §6.2)
    var label = H.label(p.title, { height: 0.3 });
    label.position.y = (p.shape === 'ring' ? Math.max(w, h) + 0.55 : h + 0.5);
    g.add(label);
    var org = H.label('→ ' + originLabel(p.href), { height: 0.2, color: '#9fe8ff', bg: 'rgba(8,14,24,0.85)' });
    org.position.y = label.position.y - 0.34;
    g.add(org);

    g.userData.portal = p;
    V.world.group.add(g);
    V.world.portals.push({ def: p, group: g, center: new THREE.Vector3(p.position[0], (p.position[1] || 0) + 1.1, p.position[2]), radius: Math.max(0.95, w * 0.62) });
  };

  /* portal proximity + animation */
  Viewer.prototype._tickPortals = function (dt) {
    var V = this;
    if (!V.world) return;
    if (V._portalCooldown > 0) V._portalCooldown -= dt;
    var pp = V.rig.position;
    var nearest = null, nd = 1e9;
    for (var i = 0; i < V.world.portals.length; i++) {
      var P = V.world.portals[i];
      if (P.group.userData._disc) P.group.userData._disc.rotation.z += dt * 0.9;
      if (P.group.userData._torus) P.group.userData._torus.rotation.z -= dt * 0.22;
      var dx = pp.x - P.center.x, dz = pp.z - P.center.z;
      var d = Math.sqrt(dx * dx + dz * dz);
      if (d < nd) { nd = d; nearest = P; }
    }
    if (!nearest) return;
    if (nd < 2.4 && V._nearPortal !== nearest) { V._nearPortal = nearest; V.emit('portalnear', { portal: nearest.def, distance: nd }); }
    else if (nd >= 2.6 && V._nearPortal) { V._nearPortal = null; V.emit('portalfar', {}); }
    if (nd < nearest.radius && V._portalCooldown <= 0 && !V._traversing) {
      var def = nearest.def;
      var href = def.href;
      if (def.branch) href += (href.indexOf('#') >= 0 ? '&' : '#') + 'branch=' + encodeURIComponent(def.branch);
      V.goto(href).catch(function () { V._portalCooldown = 2.0; });
    }
  };

  /* ── controls: touch / mouse / keyboard / XR sticks ── */
  Viewer.prototype._installControls = function () {
    var V = this, el = V.renderer.domElement;
    var onKey = function (e, down) {
      var k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'q', 'e'].indexOf(k) >= 0) {
        V._keys[k] = down;
        if (down && (k === 'q' || k === 'e')) V._snapTurn(k === 'q' ? 30 : -30);
        if (e.key.indexOf('Arrow') === 0) e.preventDefault();
      }
    };
    V._onKeyDown = function (e) { onKey(e, true); };
    V._onKeyUp = function (e) { onKey(e, false); };
    global.addEventListener('keydown', V._onKeyDown);
    global.addEventListener('keyup', V._onKeyUp);

    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('pointerdown', function (e) {
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      var isTouch = e.pointerType === 'touch';
      var leftZone = e.clientX < V.container.clientWidth * 0.42;
      if (isTouch && leftZone && !V._stick.active) {
        V._stick.active = true; V._stick.id = e.pointerId;
        V._stick.ox = e.clientX; V._stick.oy = e.clientY; V._stick.x = 0; V._stick.y = 0;
        V._showStick(e.clientX, e.clientY);
      } else if (V._drag.id == null) {
        V._drag.id = e.pointerId; V._drag.lx = e.clientX; V._drag.ly = e.clientY;
      }
    });
    el.addEventListener('pointermove', function (e) {
      if (V._stick.active && e.pointerId === V._stick.id) {
        var dx = e.clientX - V._stick.ox, dy = e.clientY - V._stick.oy;
        var len = Math.hypot(dx, dy), max = 52;
        if (len > max) { dx *= max / len; dy *= max / len; }
        V._stick.x = dx / max; V._stick.y = dy / max;
        V._moveStickUI(dx, dy);
      } else if (e.pointerId === V._drag.id) {
        var mx = e.clientX - V._drag.lx, my = e.clientY - V._drag.ly;
        V._drag.lx = e.clientX; V._drag.ly = e.clientY;
        var s = (e.pointerType === 'touch') ? 0.0042 : 0.0032;
        V.rig.rotation.y -= mx * s;
        V._look.pitch = clamp(V._look.pitch - my * s, -1.45, 1.45);
        V.camera.rotation.x = V._look.pitch;
      }
    });
    var end = function (e) {
      if (e.pointerId === V._stick.id) { V._stick.active = false; V._stick.id = null; V._stick.x = 0; V._stick.y = 0; V._hideStick(); }
      if (e.pointerId === V._drag.id) V._drag.id = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };

  Viewer.prototype._snapTurn = function (degrees) {
    // pivot the rig around the traveler's head, not the rig origin
    var V = this;
    var head = new THREE.Vector3();
    V.camera.getWorldPosition(head);
    var ang = deg(degrees);
    var s = Math.sin(ang), c = Math.cos(ang);
    var px = V.rig.position.x - head.x, pz = V.rig.position.z - head.z;
    V.rig.position.x = head.x + px * c - pz * s;
    V.rig.position.z = head.z + px * s + pz * c;
    V.rig.rotation.y += ang;
  };

  Viewer.prototype._tickControls = function (dt) {
    var V = this;
    if (!V.world) return;
    var fwd = 0, str = 0;
    var K = V._keys;
    if (K['w'] || K['arrowup']) fwd += 1;
    if (K['s'] || K['arrowdown']) fwd -= 1;
    if (K['a'] || K['arrowleft']) str -= 1;
    if (K['d'] || K['arrowright']) str += 1;
    if (V._stick.active) { fwd += -V._stick.y; str += V._stick.x; }

    var headYaw = V.rig.rotation.y;

    // XR thumbsticks: left = move (head-relative), right = snap turn
    if (V.renderer.xr.isPresenting) {
      var session = V.renderer.xr.getSession();
      if (session) {
        var xrCam = V.renderer.xr.getCamera(V.camera);
        var e = new THREE.Euler().setFromRotationMatrix(xrCam.matrixWorld, 'YXZ');
        headYaw = e.y;
        session.inputSources.forEach(function (isrc) {
          if (!isrc.gamepad) return;
          var ax = isrc.gamepad.axes;
          var x = ax[2] != null ? ax[2] : ax[0] || 0;
          var y = ax[3] != null ? ax[3] : ax[1] || 0;
          if (isrc.handedness === 'left') { str += Math.abs(x) > 0.12 ? x : 0; fwd += Math.abs(y) > 0.12 ? -y : 0; }
          else if (isrc.handedness === 'right') {
            if (Math.abs(x) > 0.6 && V._snapReady) { V._snapTurn(x > 0 ? -30 : 30); V._snapReady = false; }
            else if (Math.abs(x) < 0.25) V._snapReady = true;
          }
        });
      }
    }

    var len = Math.hypot(fwd, str);
    if (len > 1) { fwd /= len; str /= len; }
    var speed = (K['shift'] ? 4.6 : 2.8);
    var target = new THREE.Vector3(
      (str * Math.cos(headYaw) - fwd * Math.sin(headYaw)) * speed,
      0,
      (-fwd * Math.cos(headYaw) - str * Math.sin(headYaw)) * speed
    );
    V._vel.lerp(target, 1 - Math.pow(0.0001, dt)); // critically-damped-ish
    V.rig.position.x += V._vel.x * dt;
    V.rig.position.z += V._vel.z * dt;

    // soft bounds: the chart has an edge; the atlas continues through portals
    if (V.world.bounds && V.world.bounds.type === 'rect') {
      V.rig.position.x = clamp(V.rig.position.x, -V.world.bounds.halfW, V.world.bounds.halfW);
      V.rig.position.z = clamp(V.rig.position.z, -V.world.bounds.halfD, V.world.bounds.halfD);
    } else {
      var r = Math.hypot(V.rig.position.x, V.rig.position.z);
      var R = V.world.boundsRadius;
      if (r > R) { V.rig.position.x *= R / r; V.rig.position.z *= R / r; }
    }
    V.rig.position.y = V.world.floorY;
  };

  /* virtual joystick UI (touch) */
  Viewer.prototype._installStickUI = function () {
    var V = this;
    var base = document.createElement('div');
    base.style.cssText = 'position:absolute;width:104px;height:104px;border-radius:50%;border:2px solid rgba(126,224,255,.5);background:rgba(10,14,24,.35);display:none;pointer-events:none;z-index:30;backdrop-filter:blur(2px);';
    var nub = document.createElement('div');
    nub.style.cssText = 'position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(126,224,255,.75);box-shadow:0 2px 14px rgba(126,224,255,.5);';
    base.appendChild(nub);
    V.container.appendChild(base);
    V._stickEl = { base: base, nub: nub };
  };
  Viewer.prototype._showStick = function (x, y) {
    if (!this._stickEl) return;
    var r = this.container.getBoundingClientRect();
    this._stickEl.base.style.display = 'block';
    this._stickEl.base.style.left = (x - r.left - 52) + 'px';
    this._stickEl.base.style.top = (y - r.top - 52) + 'px';
  };
  Viewer.prototype._moveStickUI = function (dx, dy) {
    if (!this._stickEl) return;
    this._stickEl.nub.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  };
  Viewer.prototype._hideStick = function () {
    if (!this._stickEl) return;
    this._stickEl.base.style.display = 'none';
    this._stickEl.nub.style.transform = '';
  };

  /* ── WebXR (L3) ── */
  Viewer.prototype.vrSupported = function () {
    return (navigator.xr && navigator.xr.isSessionSupported)
      ? navigator.xr.isSessionSupported('immersive-vr').catch(function () { return false; })
      : Promise.resolve(false);
  };
  Viewer.prototype.enterVR = function () {
    var V = this;
    if (!navigator.xr) return Promise.reject(new Error('WebXR not available in this browser'));
    return navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] })
      .then(function (session) {
        V.renderer.xr.setReferenceSpaceType('local-floor');
        session.addEventListener('end', function () {
          if (V.css) V.css.domElement.style.display = '';
          V.emit('xrend', {});
        });
        if (V.css) V.css.domElement.style.display = 'none'; // DOM cannot composite in XR (spec §7.1)
        V.emit('xrstart', {});
        return V.renderer.xr.setSession(session);
      });
  };

  /* ── teardown ── */
  Viewer.prototype._disposeWorld = function () {
    var V = this, w = V.world;
    if (!w) return;
    w.group.traverse(function (n) {
      if (n.element && n.element.nodeType === 1 && n.element.parentNode) n.element.parentNode.removeChild(n.element);
    });
    V.scene.remove(w.group);
    w.disposables.forEach(function (d) { try { d.dispose && d.dispose(); } catch (e) {} });
    V.world = null;
  };
  Viewer.prototype.dispose = function () {
    var V = this;
    V._disposeWorld();
    V.renderer.setAnimationLoop(null);
    global.removeEventListener('resize', V._onResize);
    global.removeEventListener('keydown', V._onKeyDown);
    global.removeEventListener('keyup', V._onKeyUp);
    if (V._onHash) global.removeEventListener('hashchange', V._onHash);
    V.renderer.dispose();
    if (V.renderer.domElement.parentNode) V.renderer.domElement.parentNode.removeChild(V.renderer.domElement);
    if (V.css && V.css.domElement.parentNode) V.css.domElement.parentNode.removeChild(V.css.domElement);
  };

  /* ─────────────────── registry, discovery, public API ─────────────────── */

  var registry = {}; // embedded worlds: id → manifest (resolved via world:<id>)

  function register(id, manifest) {
    manifest._href = 'world:' + id;
    registry[id] = manifest;
    return manifest;
  }

  // Serialize a manifest as the smallest possible web host: a data: URL.
  function dataUrlFor(manifest) {
    var json = JSON.stringify(manifest);
    return 'data:application/world+json;base64,' + btoa(unescape(encodeURIComponent(json)));
  }

  // Discovery (spec §3.1): find this page's world declaration.
  function discover() {
    var link = document.querySelector('link[rel="world"]');
    return link ? link.getAttribute('href') : null;
  }

  // One-call progressive enhancement: overlay a viewer on the current page.
  function enter(opts) {
    opts = opts || {};
    var href = opts.href || discover();
    if (!href) { console.warn('[hyperspace] no <link rel="world"> found on this page'); return null; }
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#05070d;';
    var close = document.createElement('button');
    close.textContent = '✕ back to flatland';
    close.style.cssText = 'position:absolute;top:12px;right:12px;z-index:40;padding:9px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(10,14,24,.7);color:#eef;cursor:pointer;font:600 13px system-ui;';
    document.body.appendChild(wrap);
    var viewer = new Viewer(wrap, assign({ touchUI: true }, opts.viewer || {}));
    wrap.appendChild(close);
    close.addEventListener('click', function () { viewer.dispose(); wrap.remove(); });
    viewer.goto(href);
    return viewer;
  }

  function embed(container, source, opts) {
    var viewer = new Viewer(container, opts || {});
    viewer.goto(source);
    return viewer;
  }

  global.Hyperspace = {
    VERSION: VERSION,
    Viewer: Viewer,
    generators: generators,
    registry: registry,
    register: register,
    dataUrlFor: dataUrlFor,
    discover: discover,
    enter: enter,
    embed: embed,
    parseHTML: parseHTML,
    synthesize: synthesize,
    fetchPage: fetchPage,
    corsProxies: corsProxies,
    cardFor: cardFor,
    normalize: normalize,
    originLabel: originLabel,
    _utils: { rngFrom: rngFrom, gradientTexture: gradientTexture, canvasTexture: canvasTexture, makeCanvas: makeCanvas, wrapText: wrapText, Helpers: Helpers, localized: localized }
  };

})(typeof window !== 'undefined' ? window : this);
