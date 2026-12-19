import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectImageRuntime } from '../../src/lib/imageRuntime.ts';

test('unknown browser hardware is reported honestly', () => {
  const result = inspectImageRuntime({});
  assert.equal(result.tier, 'unknown');
  assert.match(result.recommendation, /connected engine host|CPU generation/i);
});

test('low resource browser is assigned lightweight client guidance', () => {
  const result = inspectImageRuntime({ hardwareConcurrency: 2, deviceMemory: 2, webglAvailable: false });
  assert.equal(result.tier, 'limited');
  assert.equal(result.logicalCores, 2);
  assert.equal(result.deviceMemoryGb, 2);
});

test('browser client with reported resources is not misrepresented as a local AI engine', () => {
  const result = inspectImageRuntime({ hardwareConcurrency: 8, deviceMemory: 8, webglAvailable: true });
  assert.equal(result.tier, 'capable');
  assert.match(result.recommendation, /actual AI generation speed depends on the connected engine host/i);
});
