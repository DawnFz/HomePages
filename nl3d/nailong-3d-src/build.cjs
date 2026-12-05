'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const entry = path.resolve(__dirname, '..', 'nailong-coastal-ride-3d.html');
const sources = ['geometry.js', 'renderer.js', 'bicycle.js', 'rider.js', 'coast.js', 'laugh.js', 'studio.js'];
const cues = JSON.parse(read('laugh-cues.json'));
const audio = fs.readFileSync(path.join(__dirname, 'laugh.m4a'));
if (!Array.isArray(cues.frames) || cues.frames.length % 3 || !Number.isFinite(cues.duration) || cues.duration <= 0 || cues.fps <= 0 || cues.frames.length < 6 || cues.frames.some(v => !Number.isInteger(v) || v < 0 || v > 255)) throw new Error('Invalid laugh cue data.');
const script = `(() => {\n'use strict';\nconst laughCues = ${JSON.stringify(cues)};\n${sources.map(read).join('\n')}\n})();`;
if (/<\/script[\s>]/i.test(script)) throw new Error('Invalid inline-script boundary.');
new vm.Script(script, {filename: 'model-studio'});

/** Replace exactly one template slot, including when the inserted code contains dollar signs. */
function insertOnce(html, slot, value) {
  if (html.split(slot).length !== 2) throw new Error(`Expected exactly one ${slot}`);
  return html.replace(slot, () => value);
}
const page = insertOnce(read('studio.template.html'), '__INLINE_LAUGH_AUDIO__', `data:audio/mp4;base64,${audio.toString('base64')}`);
fs.writeFileSync(entry, insertOnce(page, '<!-- INLINE_MODEL -->', `<script>\n${script}\n</script>`), 'utf8');
console.log(`Bundled ${sources.length} local sources, ${audio.length} bytes of original audio and ${cues.frames.length / 3} motion samples. JavaScript syntax verified.\n${entry}`);
