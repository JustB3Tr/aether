import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import manifest from '../public/sounds/manifest.js';

const root = resolve(import.meta.dirname, '..');

test('soundboard bundles 12-16 original local clips', () => {
  assert.ok(Array.isArray(manifest));
  assert.ok(manifest.length >= 12 && manifest.length <= 16, `expected 12-16 clips, got ${manifest.length}`);
  assert.equal(new Set(manifest.map(sound => sound.id)).size, manifest.length, 'ids are unique');
  assert.deepEqual([...new Set(manifest.map(sound => sound.group))].sort(), ['Cartoon', 'Farts', 'Reactions']);
  let total = 0;
  for (const sound of manifest) {
    assert.match(sound.id, /^[a-z0-9-]+$/);
    assert.ok(sound.name.length > 0);
    assert.match(sound.file, /^\/sounds\/[a-z0-9-]+\.wav$/, 'audio is bundled locally, never hotlinked');
    assert.ok(sound.duration > 0 && sound.duration < 5, 'clips are short');
    const path = join(root, 'public', ...sound.file.split('/').filter(Boolean));
    assert.ok(existsSync(path), `${sound.file} exists`);
    const bytes = readFileSync(path);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WAVE');
    assert.ok(bytes.length > 44);
    // Not silence: mean square energy of the PCM payload.
    let energy = 0;
    for (let index = 44; index + 1 < bytes.length; index += 2) { const value = bytes.readInt16LE(index) / 32768; energy += value * value; }
    assert.ok(energy / ((bytes.length - 44) / 2) > 1e-4, `${sound.name} contains audible signal`);
    total += bytes.length;
  }
  assert.ok(total < 1024 * 1024, 'the whole board stays under 1 MB');
});

test('soundboard has no remote audio references', () => {
  const source = readFileSync(join(root, 'public', 'soundboard.js'), 'utf8');
  assert.ok(!/https?:\/\//.test(source), 'no remote URLs in the soundboard client');
  assert.ok(!/setInputFiles|soundFileInput|indexedDB/.test(source), 'no upload/local-file pipeline remains');
});

test('soundboard pads carry cover art and can page through a long pack', () => {
  const source = readFileSync(join(root, 'public', 'soundboard.js'), 'utf8');
  assert.match(source, /class="sound-art"/, 'pads render cover art');
  assert.match(source, /\/sound-art\//, 'art comes from the deterministic Aether route');
  assert.match(source, /data-action="load-more-sounds"/, 'the meme pack offers a load-more control');
  assert.match(source, /state\.memeLimit \+= SOUND_PAGE/, 'load-more extends the visible window');
});

test('sound art is deterministic, distinct and safe to inline', async () => {
  const { soundArtSVG, soundArtETag } = await import('../server/sound-art.js');
  const first = soundArtSVG('airhorn');
  assert.equal(first, soundArtSVG('airhorn'), 'same id renders the same art');
  assert.notEqual(first, soundArtSVG('boing'), 'different ids render different art');
  assert.match(first, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(!/<script|onload=|href=/i.test(first), 'art carries no script or external reference');
  assert.match(soundArtETag('airhorn'), /^"sound-art-[a-f0-9]{24}"$/);
  assert.notEqual(soundArtETag('airhorn'), soundArtETag('boing'));
});
