import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUTSCENES } from '../src/data/cutscenes.js';
import { soundsBetween } from '../src/game/cutscene.js';
import { SFX_IDS } from '../src/audio/cues.js';

test('every scene has sounds, in order, inside its length and with a known id', () => {
  for (const [id, scene] of Object.entries(CUTSCENES)) {
    const total = scene.shots.reduce((sum, shot) => sum + shot.dur, 0);
    assert.ok(scene.sounds?.length > 0, id);
    let last = 0;
    for (const s of scene.sounds) {
      assert.ok(SFX_IDS.includes(s.id), `${id}: ${s.id}`);
      assert.ok(s.at >= last && s.at < total, `${id}: ${s.id} at ${s.at}`);
      last = s.at;
    }
  }
});

test('playing a scene in small steps sounds each cue once', () => {
  for (const [id, scene] of Object.entries(CUTSCENES)) {
    const heard = [];
    for (let i = 0; i < 60 * 30; i++) heard.push(...soundsBetween(id, i / 60, (i + 1) / 60));
    assert.deepEqual(heard, scene.sounds, id);
  }
});
