#!/usr/bin/env node
/* Assemble docs/hyperspace-demo.html — one self-contained file, batteries included. */
const fs = require('fs');
const path = require('path');
const root = __dirname;

function read(p) { return fs.readFileSync(path.join(root, p), 'utf8'); }

const template = read('src/template.html');
const css = read('src/demo.css');
const three = read('node_modules/three/build/three.min.js');
const css3d = read('node_modules/three/examples/js/renderers/CSS3DRenderer.js');
const gltf = read('node_modules/three/examples/js/loaders/GLTFLoader.js');
const lib = read('hyperspace.js');
const demo = read('src/demo.js');

const banner = [
  '/*! Hyperspace demo bundle — https://… (put your repo here)',
  ' * Contains: three.js r147 (MIT, © 2010-2022 Three.js authors) + CSS3DRenderer + GLTFLoader (MIT),',
  ' * hyperspace.js v0.1 (MIT), demo worlds (CC0). Fully self-contained; no network required',
  ' * except the optional live-web kiosk and any remote worlds you traverse to. */'
].join('\n');

function inject(tpl, marker, code) {
  const token = '/*{{' + marker + '}}*/';
  const i = tpl.indexOf(token);
  if (i === -1) throw new Error('missing marker ' + marker);
  return tpl.slice(0, i) + code + tpl.slice(i + token.length);
}

let out = template;
out = inject(out, 'CSS', css);
out = inject(out, 'THREE', banner + '\n' + three);
out = inject(out, 'CSS3D', css3d);
out = inject(out, 'GLTF', gltf);
out = inject(out, 'HYPERSPACE', lib);
out = inject(out, 'DEMO', demo);

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/hyperspace-demo.html'), out);
console.log('docs/hyperspace-demo.html', (out.length / 1024).toFixed(0) + ' KB');
