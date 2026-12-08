import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRenderSettings } from '../../supabase/functions/_shared/render-input.mjs';

test('accepts safe render settings and normalizes defaults', () => {
  const r = validateRenderSettings({ transition: 'fade', aspect_ratio: '16:9', filter: { brightness: 0.1, contrast: 1.1, saturation: 1.2 }, audio_volume: 0.8 }, [
    { start: 0, end: 1.5, text: 'Hello' },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.value.settings.transition, 'fade');
  assert.equal(r.value.settings.filter.brightness, 0.1);
  assert.equal(r.value.captions[0].text, 'Hello');
});

test('rejects FFmpeg filter-graph injection through numeric settings', () => {
  for (const settings of [
    { filter: { brightness: '0;movie=/etc/passwd' } },
    { audio_volume: '1;amovie=/etc/passwd' },
    { music_volume: Infinity },
    { text_overlay: { text: 'x', font_size: 999 } },
  ]) assert.equal(validateRenderSettings(settings, []).ok, false);
});

test('rejects unsupported transition, color, position, and malformed captions', () => {
  assert.equal(validateRenderSettings({ transition: 'evil' }, []).ok, false);
  assert.equal(validateRenderSettings({ text_overlay: { text: 'x', color: 'red;movie=x' } }, []).ok, false);
  assert.equal(validateRenderSettings({ text_overlay: { text: 'x', position: 'x=1' } }, []).ok, false);
  assert.equal(validateRenderSettings({}, [{ start: 1, end: 1, text: 'bad' }]).ok, false);
  assert.equal(validateRenderSettings({}, [{ start: 0, end: 1, text: 'x'.repeat(501) }]).ok, false);
});
