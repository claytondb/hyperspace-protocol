/* Headless verification of the Hyperspace demo.
 * Software WebGL runs at a few fps, so every step waits on CONDITIONS, not timers. */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const DIST = 'file://' + path.resolve(__dirname, '../docs/hyperspace-demo.html');
const SHOTS = path.resolve(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const ALLOWED = [
  /example\.com/i, /relay\.invalid/i,
  /ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|CONNECTION|BLOCKED_BY|SOCKS|PROXY|TUNNEL)/i,
  /net::/i, /Failed to load resource/i,
  /x-frame-options|content security policy|refused to (frame|display|connect)/i,
  /WebGL|SwiftShader|GroupMarkerNotSet|swiftshader/i
];

const WORLD_NAME = `(() => {
  const v = window.__hyperspace;
  return v && v.world ? window.Hyperspace._utils.localized(v.world.manifest.name) : null;
})()`;

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PW_CHROMIUM || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-gpu-sandbox']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });

  const problems = [];
  page.on('pageerror', (e) => problems.push('PAGEERROR: ' + e.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const t = msg.text();
    if (!ALLOWED.some((re) => re.test(t))) problems.push('CONSOLE: ' + t);
  });

  const fails = [];
  const ok = (name, cond, extra) => {
    console.log((cond ? '  ✓ ' : '  ✗ ') + name + (extra ? '  — ' + extra : ''));
    if (!cond) fails.push(name);
  };
  async function waitWorld(name, ms) {
    try {
      await page.waitForFunction(`${WORLD_NAME} === ${JSON.stringify(name)}`, null, { timeout: ms || 25000, polling: 300 });
      return true;
    } catch (e) { return false; }
  }

  console.log('loading', DIST);
  await page.goto(DIST, { waitUntil: 'load' });
  ok('boot: atrium loads', await waitWorld('The Hyperspace Atrium'));

  const glInfo = await page.evaluate(() => {
    const v = window.__hyperspace;
    const gl = v.renderer.getContext();
    return { renderer: (gl.getParameter(gl.RENDERER) + '').slice(0, 48), portals: v.world.portals.length };
  });
  ok('atrium has 4 portals', glInfo.portals === 4, glInfo.renderer);
  await page.waitForTimeout(2500); // let a few frames paint
  await page.screenshot({ path: SHOTS + '/1-atrium.png' });

  // 1. keyboard locomotion
  const z0 = await page.evaluate(() => window.__hyperspace.rig.position.z);
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(`Math.abs(window.__hyperspace.rig.position.z - ${z0}) > 1.2`, null, { timeout: 15000, polling: 200 });
    ok('WASD locomotion moves the traveler', true);
  } catch (e) {
    ok('WASD locomotion moves the traveler', false, 'Δz=' + Math.abs(await page.evaluate(() => window.__hyperspace.rig.position.z) - z0).toFixed(2));
  }
  await page.keyboard.up('w');

  // 2. physical portal traversal: step into the Gallery ring
  await page.evaluate(() => {
    const v = window.__hyperspace;
    v._portalCooldown = 0;
    v.rig.position.set(-10.5, 0, -4.1); // inside the mouth radius of the gallery portal
  });
  ok('walking into a ring traverses (Atrium → Gallery)', await waitWorld('The Flatland Gallery'));
  await page.waitForTimeout(2000);
  await page.screenshot({ path: SHOTS + '/2-gallery.png' });

  // 3. drawer navigation → Observatory
  await page.click('#btn-worlds');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    [...document.querySelectorAll('.wcard .n')].find(n => /Observatory/.test(n.textContent)).closest('.wcard').click();
  });
  ok('Atlas drawer traverses (→ Observatory)', await waitWorld('The Causal Patch Observatory'));
  await page.waitForTimeout(2000);
  await page.screenshot({ path: SHOTS + '/3-observatory.png' });

  // 4. branch pad hop (many-worlds) — walk onto a non-active pad
  await page.evaluate(() => {
    const pads = window.__hyperspace.world.group.userData.pads;
    const t = pads.find(p => !p.active);
    window.__hyperspace.rig.position.set(t.x, 0, t.z);
  });
  let hopped = false;
  try {
    await page.waitForFunction(`window.__hyperspace.branch && window.__hyperspace.branch !== 'alpha'`, null, { timeout: 25000, polling: 300 });
    hopped = true;
  } catch (e) {}
  const branch = await page.evaluate(() => window.__hyperspace.branch);
  ok('branch pad hops to a sibling branch', hopped, 'branch=' + branch);
  await page.waitForFunction(`document.querySelector('#chip .branch').textContent.length > 0`, null, { timeout: 8000 }).catch(() => {});
  ok('branch shown in address chip', await page.evaluate(() => document.querySelector('#chip .branch').textContent.length > 0),
    await page.evaluate(() => document.querySelector('#chip .branch').textContent));

  // 5. remote-fetch world: data: URL nebula via the drawer (real fetch pipeline)
  await page.click('#btn-worlds');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    [...document.querySelectorAll('.wcard .n')].find(n => /Nebula/.test(n.textContent)).closest('.wcard').click();
  });
  ok('data: URL world fetched and rendered (remote pipeline)', await waitWorld('The Data Nebula'));
  const origin = await page.evaluate(() => document.querySelector('#chip .origin').textContent);
  ok('trust chip shows fetched origin', /data: URL/.test(origin), origin);
  ok('drawer auto-closes after traversal', await page.evaluate(() => !document.querySelector('#drawer').classList.contains('open')));
  await page.waitForTimeout(1600);
  await page.screenshot({ path: SHOTS + '/4-nebula.png' });

  // 6. reading room generated from a real HTML article
  await page.evaluate(() => window.__hyperspace.goto('world:reading-room'));
  ok('reading room generated from HTML article', await waitWorld('The Reading Room'));
  const doors = await page.evaluate(() => window.__hyperspace.world.portals.length);
  ok('article links became doors', doors === 3, doors + ' doors');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: SHOTS + '/5-reading-room.png' });

  // 7. deep link boot with branch
  await page.goto(DIST + '#world=observatory&branch=gamma', { waitUntil: 'load' });
  ok('deep link (#world=…&branch=…) boots into that branch',
    await waitWorld('The Causal Patch Observatory') &&
    (await page.evaluate(() => window.__hyperspace.branch)) === 'gamma',
    'branch=' + await page.evaluate(() => window.__hyperspace ? window.__hyperspace.branch : '?'));

  // 8. history: goto atrium then back()
  await page.evaluate(() => window.__hyperspace.goto('world:atrium'));
  ok('goto atrium', await waitWorld('The Hyperspace Atrium'));
  await page.evaluate(() => window.__hyperspace.back());
  ok('back() returns to previous world', await waitWorld('The Causal Patch Observatory'));

  // 9. Hyperview: a plain HTML page synthesizes into a world (hermetic data: URL)
  const PAGE = 'data:text/html,' + encodeURIComponent('<!doctype html><html><head><title>x</title>' +
    '<meta property="og:title" content="The Voyage of the Beagle">' +
    '<meta property="og:description" content="A naturalist voyage, synthesized.">' +
    '</head><body><article><h1>The Voyage of the Beagle</h1>' +
    '<p>' + 'When on board HMS Beagle as naturalist I was much struck with certain facts in the distribution of the inhabitants of South America. '.repeat(2) + '</p>' +
    '<h2>Chapter One</h2><p>' + 'These facts seemed to me to throw some light on the origin of species, that mystery of mysteries, as it has been called by our greatest philosophers. '.repeat(2) + '</p>' +
    '<h2>Chapter Two</h2><p>' + 'On my return home it occurred to me that something might be made out on this question by patiently accumulating and reflecting on all sorts of facts. '.repeat(2) + '</p>' +
    '<p><a href="world:atrium">Back to the Atrium</a> <a href="https://example.org/next-chapter">Next chapter</a></p>' +
    '</article></body></html>');
  await page.evaluate((u) => { window.__hyperspace.goto(u); }, PAGE);
  ok('hyperview: HTML page → synthesized world (og:title)', await waitWorld('The Voyage of the Beagle'));
  const synth = await page.evaluate(() => ({
    s: !!window.__hyperspace.world.manifest._synthesized,
    doors: window.__hyperspace.world.portals.length
  }));
  ok('hyperview: marked synthesized, links became doors', synth.s && synth.doors === 2, JSON.stringify(synth));
  ok('hyperview: chip shows auto-world tag', await page.evaluate(() =>
    /auto-world/.test(document.querySelector('#chip .origin').textContent)));
  await page.waitForTimeout(1800);
  await page.screenshot({ path: SHOTS + '/6-hyperview.png' });

  // 10. Hyperview: unreachable site → honest fallback world (sandbox is offline, exercising full degradation)
  await page.evaluate(() => { window.__hyperspace.goto('https://unreachable-host-e40412.example/'); });
  ok('hyperview: unreachable page → honest placeholder world',
    await waitWorld('unreachable-host-e40412.example', 90000));
  ok('hyperview: placeholder flagged unreachable', await page.evaluate(() =>
    !!window.__hyperspace.world.manifest._unreachable));

  // 11. Hyperview deep link: boot straight into #view=<url>
  await page.goto(DIST + '#view=' + encodeURIComponent(PAGE), { waitUntil: 'load' });
  ok('hyperview: #view= deep link boots into the synthesized world', await waitWorld('The Voyage of the Beagle'));

  console.log('');
  if (problems.length) {
    console.log('Unexpected console/page errors:');
    [...new Set(problems)].slice(0, 12).forEach(p => console.log('  · ' + p.slice(0, 220)));
  } else console.log('No unexpected console or page errors.');

  await browser.close();
  const pass = fails.length === 0 && problems.length === 0;
  console.log(pass ? '\nALL CHECKS PASSED' : '\nFAILURES: ' + (fails.join('; ') || '(console errors only)'));
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
