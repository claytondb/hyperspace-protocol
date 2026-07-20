/* Hyperspace demo — four linked worlds + a pocket Atlas.
 * Everything here uses the public library API: this file is "a site using the protocol,"
 * hyperspace.js is "the browser." MIT.
 */
(function () {
  'use strict';
  var HS = window.Hyperspace;
  var $ = function (s) { return document.querySelector(s); };

  /* ══════════════════ the article (source for the reading room) ══════════════════
     This is a REAL html document parsed by Hyperspace.parseHTML at boot —
     the exact pipeline a spatial browser would run on any blog post. */
  var ARTICLE_HTML = [
    '<article>',
    '<h1>Hypertext → Hyperspace</h1>',
    '<p>The metaverse did not fail because nobody wanted it. It failed because everyone who built one built a destination — an app to download, an account to make, a land rush to join. The web never worked that way. The web won because anything could link to anything, and the viewer was already on your machine.</p>',
    '<h2>A layer, not a place</h2>',
    '<p>Hyperspace adds one static file to any website: world.json. That file says what this address looks like as a place. No server changes, no plugin, no company in the middle. A page that has one becomes a room. A site that has one becomes a building. The room you are standing in right now was generated from this very article.</p>',
    '<h2>Links are portals</h2>',
    '<p>Every door in this room is just a hyperlink with a position. Walking through one is the same act as clicking it. Your back button still works. Your bookmarks still work. Nothing about the web had to change for space to happen to it.</p>',
    '<h2>Nobody owns a protocol</h2>',
    '<p>The spec is public domain. The reference code is MIT. There is no token, no registry, no rent. If someone builds a better viewer, the worlds come along for free — the same way every browser inherits the web.</p>',
    '<h2>Where the physics comes in</h2>',
    '<p>The vocabulary is borrowed honestly: portals are wormholes, instances are many-worlds branches, the 2D card every world must publish is its holographic boundary, and lazy loading is just the observer effect with a render budget. Physics solved these shapes first; we only translated them into JSON.</p>',
    '<p><a href="world:atrium">Return to the Atrium</a> <a href="world:gallery">Visit the Flatland Gallery</a> <a href="world:observatory">Climb to the Observatory</a></p>',
    '</article>'
  ].join('\n');

  /* ══════════════════ shared painters ══════════════════ */

  // Miniature "webpage" painter — what a native spatial browser would composite live.
  function paintSite(kind, title, url) {
    var c = document.createElement('canvas'); c.width = 768; c.height = 560;
    var x = c.getContext('2d');
    var P = {
      blog:   { bg: '#fbf7f0', ink: '#2a2622', acc: '#c05621', soft: '#e8ddcc' },
      shop:   { bg: '#ffffff', ink: '#141419', acc: '#0f9d63', soft: '#eef1f6' },
      wiki:   { bg: '#f8fafc', ink: '#1a2230', acc: '#3567c9', soft: '#e3e9f2' },
      news:   { bg: '#101318', ink: '#e8ecf4', acc: '#e04b4b', soft: '#1d2330' },
      recipe: { bg: '#fff9f2', ink: '#33261c', acc: '#d97b29', soft: '#f3e4d0' },
      folio:  { bg: '#0d0f16', ink: '#e8ecf4', acc: '#8c7bff', soft: '#181c2a' }
    }[kind];
    x.fillStyle = P.bg; x.fillRect(0, 0, 768, 560);
    // browser chrome
    x.fillStyle = P.soft; x.fillRect(0, 0, 768, 54);
    x.fillStyle = P.acc; x.beginPath(); x.arc(30, 27, 9, 0, 7); x.fill();
    x.fillStyle = P.ink; x.font = '600 22px system-ui'; x.fillText(title, 52, 35);
    x.fillStyle = P.bg === '#101318' || P.bg === '#0d0f16' ? '#2a3040' : '#ffffff';
    x.fillRect(420, 12, 330, 30);
    x.fillStyle = P.ink; x.globalAlpha = 0.55; x.font = '400 16px system-ui';
    x.fillText(url, 434, 33); x.globalAlpha = 1;
    var y = 78;
    function bar(w, h, color, alpha) {
      x.globalAlpha = alpha || 1; x.fillStyle = color;
      x.beginPath();
      if (x.roundRect) { x.roundRect(36, y, w, h, 7); x.fill(); } else x.fillRect(36, y, w, h);
      x.globalAlpha = 1; y += h + 14;
    }
    if (kind === 'news') {
      bar(700, 60, P.acc, 0.9); bar(700, 180, P.soft); bar(460, 16, P.ink, 0.7);
      bar(700, 16, P.ink, 0.35); bar(650, 16, P.ink, 0.35); bar(690, 16, P.ink, 0.35); bar(400, 16, P.ink, 0.35);
    } else if (kind === 'shop') {
      // product grid
      for (var r = 0; r < 2; r++) for (var col = 0; col < 3; col++) {
        x.fillStyle = P.soft; x.fillRect(36 + col * 240, 78 + r * 220, 216, 150);
        x.fillStyle = P.acc; x.fillRect(36 + col * 240, 246 + r * 220, 90, 20);
        x.fillStyle = P.ink; x.globalAlpha = 0.6;
        x.fillRect(36 + col * 240, 232 + r * 220, 150, 10); x.globalAlpha = 1;
      }
    } else if (kind === 'folio') {
      bar(700, 230, P.soft); bar(340, 26, P.acc, 0.95); bar(560, 16, P.ink, 0.4); bar(500, 16, P.ink, 0.4);
      x.fillStyle = P.acc; x.fillRect(36, y, 150, 42);
    } else {
      bar(520, 30, P.ink, 0.85);
      bar(700, 150, P.soft);
      bar(690, 15, P.ink, 0.4); bar(700, 15, P.ink, 0.4); bar(620, 15, P.ink, 0.4);
      bar(660, 15, P.ink, 0.4); bar(690, 15, P.ink, 0.4); bar(300, 15, P.acc, 0.8);
    }
    return c;
  }

  function glyphOf(name) { return (String(name).replace(/^the\s+/i, '')[0] || '?').toUpperCase(); }

  // A world's holographic card, painted (used on atlas stands + observatory plaque)
  function paintCard(card, portals) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 620;
    var x = c.getContext('2d');
    x.fillStyle = '#0d1120'; x.fillRect(0, 0, 512, 620);
    var g = x.createLinearGradient(0, 0, 0, 240);
    g.addColorStop(0, card.color || '#233'); g.addColorStop(1, '#0d1120');
    x.fillStyle = g; x.fillRect(0, 0, 512, 240);
    x.strokeStyle = 'rgba(126,224,255,0.4)'; x.lineWidth = 4; x.strokeRect(4, 4, 504, 612);
    x.fillStyle = '#7ee0ff'; x.beginPath(); x.arc(70, 200, 40, 0, 7); x.fill();
    x.fillStyle = '#061018'; x.font = '800 44px system-ui';
    x.fillText(glyphOf(card.name), 56, 216);
    x.fillStyle = '#f2f6ff'; x.font = '700 34px system-ui';
    x.fillText(card.name.slice(0, 24), 36, 300);
    x.font = '400 21px system-ui'; x.fillStyle = '#aab8d4';
    var words = (card.description || '').split(' '), line = '', yy = 345;
    for (var i = 0; i < words.length && yy < 520; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (x.measureText(t).width > 440) { x.fillText(line, 36, yy); yy += 32; line = words[i]; } else line = t;
    }
    if (line) x.fillText(line, 36, yy);
    x.fillStyle = '#7ee0ff'; x.font = '600 18px system-ui';
    x.fillText('◈ ' + (portals || 0) + ' portals · card = 2D boundary of a world', 36, 570);
    x.fillStyle = '#5d6b88'; x.font = '400 16px system-ui';
    x.fillText(HS.originLabel(card.href), 36, 598);
    return c;
  }

  function texMesh(THREE, canvas, wM, opts) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    var m = new THREE.Mesh(
      new THREE.PlaneGeometry(wM, wM * canvas.height / canvas.width),
      new THREE.MeshBasicMaterial({ map: tex, transparent: !!(opts && opts.transparent) })
    );
    return m;
  }

  /* ══════════════════ custom generators (extension namespace x-demo:*) ══════════════════ */

  // THE ATRIUM — hub court with ghosts and a live-web kiosk
  HS.generators['x-demo:atrium'] = function (ctx) {
    var THREE = ctx.THREE, H = ctx.H, m = ctx.manifest;
    ctx.boundsRadius = 14.4;
    H.ground(15, { base: '#151a26', ring: 'rgba(126,224,255,0.13)', checker: true });

    // Address obelisk
    var ob = H.cyl(0.7, 0.95, 4.4, { color: '#3a465e', roughness: 0.4, metalness: 0.45 }, [0, 2.2, 0], 0, 6);
    ob.userData.hyperAlt = 'The Address Obelisk — a monument to the URL.';
    var cap = H.cyl(0.2, 0.68, 0.5, { color: '#10141f', emissive: '#7ee0ff', emissiveIntensity: 0.9 }, [0, 4.6, 0], 0, 6);
    var chips = [];
    [['world.json', 0], ['<link rel="world">', 1], ['portals = links', 2], ['you are pseudonymous here', 3]].forEach(function (t, i) {
      var pivot = new THREE.Group();
      var chip = H.textPanel({ body: [t[0]], width: 1.5, bg: 'rgba(12,17,30,0.88)', border: 'rgba(126,224,255,0.45)' });
      chip.position.set(2.1, 2.0 + i * 0.62, 0);
      pivot.add(chip); ctx.group.add(pivot);
      pivot.rotation.y = (i / 4) * Math.PI * 2;
      chips.push({ pivot: pivot, chip: chip, speed: 0.16 + i * 0.045 });
    });

    // Welcome plinths
    var wel = H.textPanel({
      title: 'The Hyperspace Atrium',
      body: ['Every world here is an ordinary web resource. Walk into a glowing ring to traverse the link.',
        'This demo runs the same file on your phone, your laptop, and your headset.'],
      footer: 'hyperspace protocol · draft 0.1 · open + free (MIT / CC0)',
      width: 2.5
    });
    wel.position.set(-4.6, 1.85, -5.2); wel.rotation.y = deg(38); ctx.group.add(wel);

    var how = H.textPanel({
      heading: 'How a site joins the metaverse',
      body: ['1. Put world.json at your origin.\n2. Add <link rel="world" href="/world.json">.\n\nThat is the entire ask. Crawlers see a card, browsers see a place, links become portals.'],
      width: 2.2
    });
    how.position.set(4.6, 1.8, -5.2); how.rotation.y = deg(-38); ctx.group.add(how);

    // Ghost travelers — presence preview without a server (recorded, pseudonymous)
    var ghosts = [];
    [
      { name: 'wanderer-7f3a', color: '#7ee0ff', path: [[-7, 0, 1], [-4.5, 0, 5], [-8, 0, 6], [-9, 0, 2]], speed: 0.55 },
      { name: 'voyager-77c2', color: '#c9a7ff', path: [[7, 0, 2], [9, 0, -3], [4, 0, -7], [3.5, 0, 0]], speed: 0.42 },
      { name: 'drifter-b04e', color: '#8affc1', path: [[-5, 0, -6], [-2, 0, -8.5], [2, 0, -8.5], [5, 0, -6], [0, 0, -4.5]], speed: 0.65 }
    ].forEach(function (spec) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.72, 6, 14),
        H.mat({ color: '#0c101c', emissive: spec.color, emissiveIntensity: 0.4, opacity: 0.4 }));
      body.position.y = 1.05; g.add(body);
      var visor = H.mat({ color: '#05070d', emissive: '#ffffff', emissiveIntensity: 0.8 });
      var vz = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.1), visor);
      vz.position.set(0, 1.38, -0.2); g.add(vz);
      var tag = H.label(spec.name, { height: 0.22, color: spec.color });
      tag.position.y = 1.95; g.add(tag);
      g.position.set(spec.path[0][0], 0, spec.path[0][2]);
      ctx.group.add(g);
      ghosts.push({ g: g, path: spec.path, seg: 0, t: 0, speed: spec.speed });
    });

    ctx.group.userData.animate = function (dt, t) {
      chips.forEach(function (c) { c.pivot.rotation.y += dt * c.speed; c.chip.lookAt2 = null; });
      cap.rotation.y += dt * 0.4;
      ghosts.forEach(function (gh) {
        var a = gh.path[gh.seg], b = gh.path[(gh.seg + 1) % gh.path.length];
        var dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
        gh.t += (gh.speed * dt) / len;
        if (gh.t >= 1) { gh.t = 0; gh.seg = (gh.seg + 1) % gh.path.length; return; }
        var e = gh.t < 0.5 ? 2 * gh.t * gh.t : 1 - Math.pow(-2 * gh.t + 2, 2) / 2; // easeInOut
        gh.g.position.set(a[0] + dx * e, Math.sin(t * 2.2 + gh.seg) * 0.045, a[2] + dz * e);
        gh.g.rotation.y = Math.atan2(dx, dz);
      });
    };
    function deg(d) { return d * Math.PI / 180; }
  };

  // THE FLATLAND GALLERY — a hall of ordinary websites, framed
  HS.generators['x-demo:gallery'] = function (ctx) {
    var THREE = ctx.THREE, H = ctx.H;
    var HALF_W = 13, HALF_D = 8;
    ctx.bounds = { type: 'rect', halfW: HALF_W - 0.7, halfD: HALF_D - 0.7 };

    // wooden floor
    var fc = document.createElement('canvas'); fc.width = fc.height = 512;
    var fx = fc.getContext('2d');
    fx.fillStyle = '#8a6a48'; fx.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 16; i++) {
      fx.fillStyle = 'rgba(' + (60 + i * 2) + ',44,26,' + (0.12 + (i % 3) * 0.05) + ')';
      fx.fillRect(0, i * 32, 512, 30);
    }
    var ftex = new THREE.CanvasTexture(fc); ftex.encoding = THREE.sRGBEncoding;
    ftex.wrapS = ftex.wrapT = THREE.RepeatWrapping; ftex.repeat.set(6, 4);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2),
      new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.75 }));
    floor.rotation.x = -Math.PI / 2; ctx.group.add(floor);

    // walls
    var wallMat = { color: '#efe9df', roughness: 0.95 };
    H.box(HALF_W * 2, 4.4, 0.3, wallMat, [0, 2.2, -HALF_D]);
    H.box(HALF_W * 2, 4.4, 0.3, wallMat, [0, 2.2, HALF_D]);
    H.box(0.3, 4.4, HALF_D * 2, wallMat, [-HALF_W, 2.2, 0]);
    H.box(0.3, 4.4, HALF_D * 2, wallMat, [HALF_W, 2.2, 0]);
    // picture rail
    H.box(HALF_W * 2, 0.08, 0.06, { color: '#b9a98e' }, [0, 3.3, -HALF_D + 0.2]);
    H.box(HALF_W * 2, 0.08, 0.06, { color: '#b9a98e' }, [0, 3.3, HALF_D - 0.2]);

    // six framed "sites"
    var sites = [
      ['blog', 'The Daily Orbit', 'blog.example', -8.6, -HALF_D + 0.22, 0],
      ['shop', 'Analog Goods', 'shop.example', 0, -HALF_D + 0.22, 0],
      ['wiki', 'Encyclopedia Galactica', 'wiki.example', 8.6, -HALF_D + 0.22, 0],
      ['news', 'The Evening Signal', 'news.example', -8.6, HALF_D - 0.22, 180],
      ['recipe', 'Salt & Ember', 'recipes.example', 0, HALF_D - 0.22, 180],
      ['folio', 'Yuki Tanaka — Portfolio', 'yuki.example', 8.6, HALF_D - 0.22, 180]
    ];
    sites.forEach(function (s) {
      var g = new THREE.Group();
      g.position.set(s[3], 1.85, s[4]); g.rotation.y = s[5] * Math.PI / 180;
      var frame = H.box(2.6, 2.05, 0.09, { color: '#171b26', roughness: 0.4, metalness: 0.4 }, [0, 0, 0]);
      ctx.group.remove(frame); g.add(frame); frame.position.set(0, 0, 0);
      var page = texMesh(THREE, paintSite(s[0], s[1], 'https://' + s[2]), 2.42);
      page.position.z = 0.055; g.add(page);
      var plaque = H.textPanel({ body: ['https://' + s[2] + '\nAn ordinary flat website, framed the way a spatial browser presents 2D pages.'], width: 1.35, footer: 'flatland exhibit' });
      plaque.position.set(1.85, -0.55, 0.05); plaque.scale.setScalar(0.62); g.add(plaque);
      ctx.group.add(g);
    });

    // atlas table (center): four card stands
    var table = H.cyl(1.35, 1.6, 1.02, { color: '#1c2230', roughness: 0.45, metalness: 0.3 }, [0, 0.51, 0], 0, 12);
    table.userData.hyperAlt = 'The Atlas table: cards of nearby worlds.';
    var tableTop = H.cyl(1.45, 1.45, 0.06, { color: '#11151f', roughness: 0.3, metalness: 0.5 }, [0, 1.05, 0], 0, 24);
    var tableLab = H.label('the Atlas — anyone can index worlds', { height: 0.22, color: '#ffe9c4' });
    tableLab.position.set(0, 2.35, 0); ctx.group.add(tableLab);
    var cards = [
      ['atrium', 40], ['observatory', 130], ['reading-room', 220], ['nebula', 310]
    ];
    cards.forEach(function (spec) {
      var man = spec[0] === 'nebula' ? NEBULA : HS.registry[spec[0]];
      if (!man) return;
      var card = HS.cardFor(HS.normalize(man));
      var mesh = texMesh(THREE, paintCard(card, (man.portals || []).length), 0.66);
      var a = spec[1] * Math.PI / 180;
      mesh.position.set(Math.sin(a) * 1.28, 1.55, Math.cos(a) * 1.28);
      mesh.rotation.y = a + Math.PI;
      mesh.rotation.x = -0.3;
      ctx.group.add(mesh);
    });

    // honesty wall text (spec §7.1)
    var honest = H.textPanel({
      heading: 'Why these are paintings, not live pages',
      body: ['A webpage is not allowed to screenshot another site into 3D — that rule protects your logged-in tabs, and Hyperspace keeps it.',
        'Native spatial browsers composite real pages here as secure, interactive system panels. In this in-tab demo, the Atrium kiosk attempts a real embedded page where permitted; everything else is honest set-dressing.'],
      width: 3.1, footer: 'spec §7.1 — the 2D ⇄ 3D contract'
    });
    honest.position.set(-HALF_W + 0.25, 2.0, 0); honest.rotation.y = Math.PI / 2;
    ctx.group.add(honest);

    // skylight glow strips
    for (var k = -1; k <= 1; k++) {
      var strip = H.box(6.5, 0.06, 0.8, { color: '#0c0f16', emissive: '#fff6e0', emissiveIntensity: 1.6 }, [k * 8, 4.35, 0]);
    }
  };

  // THE CAUSAL PATCH OBSERVATORY — physics playground
  HS.generators['x-demo:observatory'] = function (ctx) {
    var THREE = ctx.THREE, H = ctx.H, rng = ctx.rng;
    ctx.boundsRadius = 15.2;

    // branch tint: same world content, different runtime "history" (spec §8)
    var branch = (ctx.viewer && ctx.viewer.branch) || 'alpha';
    var hueBase = { alpha: 205, beta: 285, gamma: 130 }[branch] != null ? { alpha: 205, beta: 285, gamma: 130 }[branch] : ((hashCode(branch) % 360 + 360) % 360);
    function hue(h, s, l) { return 'hsl(' + ((h % 360 + 360) % 360) + ',' + s + '%,' + l + '%)'; }
    function hashCode(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

    H.ground(16, { base: '#0d1017', ring: 'rgba(159,232,255,0.14)', rings: 7, gloss: true });

    var patchables = []; // meshes that decay outside your causal patch

    // orrery
    var orrery = new THREE.Group(); orrery.position.y = 2.7; ctx.group.add(orrery);
    var sun = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 18),
      H.mat({ color: '#1a0f05', emissive: hue(hueBase + 30, 95, 55), emissiveIntensity: 1.35 }));
    orrery.add(sun);
    var planets = [];
    for (var i = 0; i < 4; i++) {
      var orbitR = 1.35 + i * 0.85;
      var ring = new THREE.Mesh(new THREE.TorusGeometry(orbitR, 0.008, 6, 90),
        H.mat({ color: '#0c101c', emissive: '#9fe8ff', emissiveIntensity: 0.5, opacity: 0.35 }));
      ring.rotation.x = Math.PI / 2; orrery.add(ring);
      var pivot = new THREE.Group(); pivot.rotation.y = rng() * 6.28; orrery.add(pivot);
      var pl = new THREE.Mesh(new THREE.SphereGeometry(0.11 + rng() * 0.09, 18, 12),
        H.mat({ color: hue(hueBase + i * 42, 55, 52), roughness: 0.55 }));
      pl.position.x = orbitR; pivot.add(pl);
      planets.push({ pivot: pivot, speed: 0.5 / (i * 0.7 + 1) });
      patchables.push(pl);
    }
    // pedestal under orrery
    var ped = H.cyl(0.5, 0.72, 1.15, { color: '#1a1f2c', roughness: 0.4, metalness: 0.5 }, [0, 0.575, 0], 0, 8);

    // ── branch pads (walk on one to hop branches) ──
    var pads = [];
    [['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ']].forEach(function (b, i) {
      var a = Math.PI * 0.5 + (i - 1) * 0.42;
      var px = Math.sin(a) * 10.5, pz = Math.cos(a) * 10.5;
      var active = b[0] === branch;
      var pad = H.cyl(0.85, 0.95, 0.07, {
        color: '#10141f', emissive: active ? hue(hueBase, 80, 60) : '#22304a',
        emissiveIntensity: active ? 1.3 : 0.5
      }, [px, 0.035, pz], 0, 32);
      var lab = H.label('branch ' + b[1] + (active ? ' · you are here' : ''), { height: 0.24, color: active ? '#ffffff' : '#9fb4d8' });
      lab.position.set(px, 1.5, pz); ctx.group.add(lab);
      pads.push({ x: px, z: pz, branch: b[0], active: active });
    });
    var padSign = H.textPanel({
      heading: 'Many-worlds instancing',
      body: ['A URL names a world, not a room. Step on a pad to hop to a sibling branch: same content, different history. Share a #branch= link and friends collapse into YOUR branch — that\'s the entanglement token (spec §8).'],
      width: 2.3
    });
    padSign.position.set(0, 1.7, 12.2); padSign.rotation.y = Math.PI; ctx.group.add(padSign);
    ctx.group.userData.pads = pads;

    // ── causal patch lever pad ──
    var patchPad = H.cyl(0.85, 0.95, 0.07, { color: '#10141f', emissive: '#ffb37a', emissiveIntensity: 0.7 }, [-11, 0.035, -2], 0, 32);
    var patchLab = H.label('causal patch toggle', { height: 0.24, color: '#ffd9b0' });
    patchLab.position.set(-11, 1.5, -2); ctx.group.add(patchLab);
    var patchSign = H.textPanel({
      heading: 'The observer effect, as a render budget',
      body: ['Toggle the patch and look far away: unobserved objects decay into wireframe haze, and collapse back to solid as you approach. Physics calls it a causal patch; engines call it LOD. Hyperspace lets both be true.'],
      width: 2.2
    });
    patchSign.position.set(-12.6, 1.75, -4.6); patchSign.rotation.y = deg2(64); ctx.group.add(patchSign);
    ctx.group.userData.patchPad = { x: -11, z: -2 };

    // ── holographic principle exhibit ──
    var atriumCard = HS.registry['atrium'] ? HS.cardFor(HS.normalize(HS.registry['atrium'])) : { name: 'The Atrium', description: '', color: '#182036', href: 'world:atrium' };
    var holo = texMesh(THREE, paintCard(atriumCard, 4), 1.05, { transparent: true });
    holo.position.set(8.6, 1.75, 6.2); holo.rotation.y = deg2(-125);
    ctx.group.add(holo);
    var holoRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.02, 8, 48),
      H.mat({ color: '#0c101c', emissive: '#c9a7ff', emissiveIntensity: 1.1 }));
    holoRing.position.copy(holo.position); holoRing.rotation.y = holo.rotation.y;
    ctx.group.add(holoRing);
    var holoSign = H.textPanel({
      heading: 'The holographic principle',
      body: ['Every world must publish a 2D card — its complete summary on its own boundary. Cards are what search engines, chat apps and flat browsers see. The metaverse stays indexable because its bulk is encoded on its surface.'],
      width: 2.2
    });
    holoSign.position.set(10.8, 1.75, 3.4); holoSign.rotation.y = deg2(-115); ctx.group.add(holoSign);

    // wormhole plaque near the portals
    var worm = H.textPanel({
      heading: 'Wormholes with a href',
      body: ['The rings ahead are Einstein–Rosen bridges in the only sense that matters: two mouths, zero distance, and a URL. One of them fetches its destination world over the network at traversal time.'],
      width: 2.2
    });
    worm.position.set(-6.5, 1.75, -9.2); worm.rotation.y = deg2(28); ctx.group.add(worm);

    patchables.push(ped, holoRing, patchPad);

    ctx.group.userData.patchOn = false;
    ctx.group.userData.animate = function (dt, t) {
      planets.forEach(function (p) { p.pivot.rotation.y += dt * p.speed; });
      orrery.rotation.y += dt * 0.03;
      holo.position.y = 1.75 + Math.sin(t * 1.1) * 0.07;
      // causal patch decay
      var on = ctx.group.userData.patchOn;
      var vp = ctx.viewer.rig.position;
      patchables.forEach(function (mesh) {
        var wp = mesh.getWorldPosition ? mesh.getWorldPosition(new THREE.Vector3()) : mesh.position;
        var d = Math.hypot(wp.x - vp.x, wp.z - vp.z);
        var decayed = on && d > 8.5;
        if (mesh.material) {
          mesh.material.wireframe = decayed;
          mesh.material.transparent = true;
          mesh.material.opacity = decayed ? 0.35 + Math.sin(t * 3 + d) * 0.1 : 1.0;
        }
      });
    };
    function deg2(d) { return d * Math.PI / 180; }
  };

  /* ══════════════════ world manifests ══════════════════ */

  // The Data Nebula exists ONLY as a data: URL — the smallest possible web host.
  // Traversing to it exercises the real fetch → parse → validate → render pipeline.
  var NEBULA = {
    hyperspace: '0.1',
    name: 'The Data Nebula',
    description: 'This world was fetched from a URL at traversal time. Its entire existence is 1 KB of JSON — a world.json like any site could host.',
    card: { color: '#2a1a4a' },
    generator: { name: 'hyperspace:plaza', seed: 11, params: { theme: 'nebula', radius: 12 } },
    environment: {
      sky: { type: 'gradient', colors: ['#050112', '#1b0f38', '#4a2a6e'] },
      fog: { color: '#160d2c', near: 16, far: 70 },
      light: { preset: 'night' }, stars: true
    },
    spawn: [{ id: 'default', position: [0, 0, 7], yaw: 0 }],
    portals: [{ id: 'back', href: 'world:atrium', title: 'Back to the Atrium', position: [0, 0, -9], yaw: 0, shape: 'ring' }],
    branches: { policy: 'solo' },
    comfort: { motion: 'calm', flashing: false },
    author: { name: 'the demo itself' },
    license: 'CC0-1.0'
  };
  var NEBULA_URL = HS.dataUrlFor(NEBULA);

  HS.register('atrium', {
    hyperspace: '0.1',
    name: 'The Hyperspace Atrium',
    description: 'The hub court. Four portals, three ghosts, one obelisk, and the whole pitch: the metaverse as a layer on the web we already have.',
    card: { color: '#12304a' },
    generator: { name: 'x-demo:atrium', seed: 1 },
    environment: {
      sky: { type: 'gradient', colors: ['#04060f', '#0b1526', '#274468'] },
      fog: { color: '#0a1220', near: 22, far: 95 },
      light: { preset: 'night' }, stars: true
    },
    spawn: [{ id: 'default', position: [0, 0, 9], yaw: 0 }],
    portals: [
      { id: 'gallery', href: 'world:gallery', title: 'The Flatland Gallery', position: [-10.5, 0, -4.5], yaw: 66, shape: 'ring', color: '#ffd97a' },
      { id: 'observatory', href: 'world:observatory', title: 'The Causal Patch Observatory', position: [10.5, 0, -4.5], yaw: -66, shape: 'ring', color: '#9fe8ff' },
      { id: 'reading', href: 'world:reading-room', title: 'The Reading Room (auto-generated from HTML)', position: [-6.5, 0, -10.5], yaw: 31, shape: 'ring', color: '#ffb37a' },
      { id: 'nebula', href: NEBULA_URL, title: 'The Data Nebula (remote fetch)', position: [6.5, 0, -10.5], yaw: -31, shape: 'ring', color: '#c9a7ff' }
    ],
    panels: [
      { id: 'live', src: 'https://example.com/', title: 'A live flat website', position: [5.2, 1.7, 12.2], yaw: 205, size: [2.2, 1.5] }
    ],
    branches: { policy: 'open', capacity: 24 },
    presence: { providers: [{ type: 'webrtc-mesh', signal: 'wss://relay.invalid', max: 16 }] },
    comfort: { motion: 'calm', flashing: false },
    author: { name: 'Hyperspace kit' }, license: 'CC0-1.0', updated: '2026-07-17'
  });

  HS.register('gallery', {
    hyperspace: '0.1',
    name: 'The Flatland Gallery',
    description: 'Ordinary websites, hung like paintings — how the flat web appears inside the spatial one.',
    card: { color: '#6e5a3a' },
    generator: { name: 'x-demo:gallery', seed: 2 },
    environment: {
      sky: { type: 'gradient', colors: ['#dfe8f4', '#f2ead9', '#f7e9d2'] },
      light: { preset: 'studio' }
    },
    spawn: [{ id: 'default', position: [0, 0, 5.5], yaw: 0 }],
    portals: [
      { id: 'back', href: 'world:atrium', title: 'Back to the Atrium', position: [-11.8, 0, 5.5], yaw: 90, shape: 'door' },
      { id: 'obs', href: 'world:observatory', title: 'The Observatory', position: [11.8, 0, 5.5], yaw: -90, shape: 'arch', color: '#9fe8ff' }
    ],
    branches: { policy: 'solo' },
    comfort: { motion: 'calm', flashing: false },
    author: { name: 'Hyperspace kit' }, license: 'CC0-1.0', updated: '2026-07-17'
  });

  HS.register('observatory', {
    hyperspace: '0.1',
    name: 'The Causal Patch Observatory',
    description: 'Wormholes, many-worlds branch pads, a holographic card, and the observer effect with a render budget.',
    card: { color: '#0e2038' },
    generator: { name: 'x-demo:observatory', seed: 3 },
    environment: {
      sky: { type: 'gradient', colors: ['#020308', '#070c1a', '#122442'] },
      fog: { color: '#060a14', near: 26, far: 110 },
      light: { preset: 'night' }, stars: true
    },
    spawn: [{ id: 'default', position: [0, 0, 8], yaw: 0 }],
    portals: [
      { id: 'back', href: 'world:atrium', title: 'Back to the Atrium', position: [-3.4, 0, -11.5], yaw: 17, shape: 'ring' },
      { id: 'nebula', href: NEBULA_URL, title: 'The Data Nebula (remote fetch)', position: [3.4, 0, -11.5], yaw: -17, shape: 'ring', color: '#c9a7ff' }
    ],
    branches: { policy: 'open', capacity: 12 },
    comfort: { motion: 'calm', flashing: false },
    author: { name: 'Hyperspace kit' }, license: 'CC0-1.0', updated: '2026-07-17'
  });

  HS.register('reading-room', {
    hyperspace: '0.1',
    name: 'The Reading Room',
    description: 'A real HTML article, parsed and rebuilt as a room by the hyperspace:reading-room generator. Any blog post can be this.',
    card: { color: '#3a2414' },
    generator: { name: 'hyperspace:reading-room', seed: 4, content: HS.parseHTML(ARTICLE_HTML) },
    environment: {
      sky: { type: 'gradient', colors: ['#1a1006', '#33200e', '#5e3d1d'] },
      fog: { color: '#221507', near: 12, far: 55 },
      light: { preset: 'dusk' }
    },
    spawn: [{ id: 'default', position: [0, 0, 4.5], yaw: 0 }],
    portals: [],
    branches: { policy: 'solo' },
    comfort: { motion: 'calm', flashing: false },
    author: { name: 'Hyperspace kit' }, license: 'CC0-1.0', updated: '2026-07-17'
  });

  /* ══════════════════ viewer + HUD ══════════════════ */

  // Conformance wink: this demo page declares its own world (spec §3.1)
  var selfLink = document.createElement('link');
  selfLink.rel = 'world';
  selfLink.href = HS.dataUrlFor(HS.registry['atrium']);
  document.head.appendChild(selfLink);

  var viewer = new HS.Viewer('#app', { bindHash: true });
  window.__hyperspace = viewer; // debug/verification API

  var toastTimer = null, toastQueuedAt = 0;
  function toast(html, ms) {
    var el = $('#toast');
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 4200);
  }

  var veilTimer = null;
  viewer.on('traversestart', function (e) {
    veilTimer = setTimeout(function () {
      $('#veil .vname').textContent = 'Traversing…';
      $('#veil .vhref').textContent = e.origin || e.href;
      $('#veil').classList.add('show');
    }, 260);
  });

  viewer.on('worldchanged', function (e) {
    clearTimeout(veilTimer);
    setTimeout(function () { $('#veil').classList.remove('show'); }, 120);
    $('#chip .name').textContent = e.card.name;
    $('#chip .origin').textContent = viewer.originLabel(e.href) +
      (e.manifest && e.manifest._synthesized ? ' · auto-world' : '');
    var bp = $('#chip .branch');
    if (e.branch) { bp.style.display = 'inline-block'; bp.textContent = '⑂ ' + e.branch; }
    else bp.style.display = 'none';
    $('#btn-back').style.display = viewer.history.length > 1 ? 'inline-flex' : 'none';
    toast('◈ <b>' + e.card.name + '</b> · ' + viewer.originLabel(e.href), 3400);
    document.title = e.card.name + ' — Hyperspace';
    closeDrawer();
  });

  viewer.on('portalnear', function (e) {
    toast('Keep walking to traverse → <b>' + (e.portal.title || e.portal.href) + '</b>', 2600);
  });

  viewer.on('error', function (e) {
    clearTimeout(veilTimer);
    $('#veil').classList.remove('show');
    toast('⚠︎ ' + e.message, 5000);
  });

  /* observatory interactions: branch pads + causal patch pad */
  var padCooldown = 0;
  viewer.on('tick', function (e) {
    if (padCooldown > 0) padCooldown -= e.dt;
    var w = viewer.world;
    if (!w || !w.group.userData.pads) return;
    var p = viewer.rig.position;
    if (padCooldown <= 0) {
      var pads = w.group.userData.pads;
      for (var i = 0; i < pads.length; i++) {
        var d = Math.hypot(p.x - pads[i].x, p.z - pads[i].z);
        if (d < 0.95 && !pads[i].active) {
          padCooldown = 3;
          var b = pads[i].branch;
          toast('⑂ Hopping to branch <b>' + b + '</b> — same world, different history (spec §8)', 4200);
          viewer.goto('world:observatory#branch=' + b + '&pos=' + pads[i].x.toFixed(1) + ',0,' + (pads[i].z + 1.6).toFixed(1));
          return;
        }
      }
      var pp = w.group.userData.patchPad;
      if (pp && Math.hypot(p.x - pp.x, p.z - pp.z) < 0.95) {
        padCooldown = 2.2;
        w.group.userData.patchOn = !w.group.userData.patchOn;
        toast(w.group.userData.patchOn
          ? '☄ <b>Causal patch ON</b> — distant objects decay to haze until observed. LOD as physics.'
          : '☀︎ <b>Causal patch OFF</b> — everything renders, observed or not.', 4200);
      }
    }
  });

  /* drawer (pocket Atlas) */
  function openDrawer() { $('#drawer').classList.add('open'); }
  function closeDrawer() { $('#drawer').classList.remove('open'); }
  function buildDrawer() {
    var list = $('#drawer-list');
    list.innerHTML = '';
    var entries = [
      ['world:atrium', HS.registry['atrium']],
      ['world:gallery', HS.registry['gallery']],
      ['world:observatory', HS.registry['observatory']],
      ['world:reading-room', HS.registry['reading-room']],
      [NEBULA_URL, NEBULA]
    ];
    entries.forEach(function (ent) {
      var man = HS.normalize(ent[1]);
      var card = HS.cardFor(man);
      var el = document.createElement('div');
      el.className = 'wcard';
      el.innerHTML =
        '<div class="band" style="background:linear-gradient(160deg,' + (card.color || '#233') + ',#0d1120)">' +
        '<div class="glyph">' + glyphOf(card.name) + '</div></div>' +
        '<div class="meta"><div class="n"></div><div class="d"></div><div class="o"></div></div>';
      el.querySelector('.n').textContent = card.name;
      el.querySelector('.d').textContent = card.description;
      el.querySelector('.o').textContent = '◈ ' + (man.portals || []).length + ' portals · ' + viewer.originLabel(ent[0]);
      el.addEventListener('click', function () { viewer.goto(ent[0]); });
      list.appendChild(el);
    });
  }
  buildDrawer();

  $('#btn-worlds').addEventListener('click', function () {
    $('#drawer').classList.contains('open') ? closeDrawer() : openDrawer();
  });
  $('#btn-close-drawer').addEventListener('click', closeDrawer);
  $('#chip').addEventListener('click', openDrawer);
  $('#btn-go').addEventListener('click', function () {
    var v = $('#url-input').value.trim();
    if (!v) return;
    if (!/^(https?|data|blob|world):/i.test(v)) v = 'https://' + v;
    viewer.goto(v).catch(function () {});
  });
  $('#url-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('#btn-go').click();
  });

  /* help */
  $('#btn-help').addEventListener('click', function () { $('#help').classList.add('open'); });
  $('#btn-close-help').addEventListener('click', function () { $('#help').classList.remove('open'); });
  $('#help').addEventListener('click', function (e) { if (e.target === $('#help')) $('#help').classList.remove('open'); });

  /* back */
  $('#btn-back').addEventListener('click', function () { viewer.back(); });

  /* VR (L3 where WebXR exists) */
  viewer.vrSupported().then(function (ok) {
    if (!ok) return;
    var b = $('#btn-vr');
    b.style.display = 'inline-flex';
    b.addEventListener('click', function () {
      viewer.enterVR().catch(function (err) { toast('⚠︎ VR: ' + err.message, 4500); });
    });
  });
  viewer.on('xrstart', function () { toast('Entering immersive mode — left stick walks, right stick snap-turns.', 4200); });

  /* first-run hint */
  var isTouch = matchMedia('(pointer: coarse)').matches;
  setTimeout(function () {
    $('#hint').textContent = isTouch
      ? 'Left half = walk · drag right half = look'
      : 'WASD = walk · drag = look · Shift = run · Q/E = turn';
    $('#hint').classList.add('show');
    setTimeout(function () { $('#hint').classList.remove('show'); }, 7000);
  }, 1200);

  /* one-time kiosk note */
  var kioskNoted = false;
  viewer.on('worldchanged', function (e) {
    if (!kioskNoted && e.href === 'world:atrium') {
      kioskNoted = true;
      setTimeout(function () {
        toast('Turn around: that framed page behind the spawn is a <b>live website in your tab</b> (where embedding is allowed). In VR it degrades to a card — spec §7.1 says why.', 6000);
      }, 6500);
    }
  });

  /* Hyperview pedagogy: explain synthesized worlds on arrival */
  viewer.on('worldchanged', function (e) {
    var m = e.manifest;
    if (!m || !m._synthesized) return;
    setTimeout(function () {
      if (m._unreachable) {
        toast('That page couldn’t be fetched from inside a browser tab — this placeholder explains why (spec §7.1). A native spatial browser wouldn’t blink.', 5600);
      } else {
        toast('◈ <b>Auto-world:</b> generated live from the page’s own HTML — headings became panels, links became doors (spec §3.5)' +
          (m._via && m._via !== 'direct' ? ' · fetched via public relay “' + m._via + '”' : '') + '.', 6400);
      }
    }, 2200);
  });

  /* boot: honor deep links — #view=<any URL> (Hyperview) or #world=…&branch=… — else the Atrium */
  var bootView = (location.hash.match(/view=([^&]+)/) || [])[1];
  if (bootView) {
    viewer.goto(decodeURIComponent(bootView)).catch(function () { viewer.goto('world:atrium'); });
  } else {
    var boot = (location.hash.match(/world=([\w-]+)/) || [])[1];
    var bootBranch = (location.hash.match(/branch=([\w-]+)/) || [])[1];
    viewer.goto('world:' + (HS.registry[boot] ? boot : 'atrium') + (bootBranch ? '#branch=' + bootBranch : ''))
      .catch(function () { viewer.goto('world:atrium'); });
  }

})();
