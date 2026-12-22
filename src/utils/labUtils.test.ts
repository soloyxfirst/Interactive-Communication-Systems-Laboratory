import test from 'node:test';
import assert from 'node:assert/strict';
import { clampNumericValue, parseAndValidateNumericInput } from './numericInput';
import { getSignalFlowStages } from './signalFlowStages';
import { MAX_VIDEO_DURATION_SEC, validateVideoFileMeta } from './videoUpload';

test('validateVideoFileMeta enforces 30-second max duration and supported formats', () => {
  assert.equal(MAX_VIDEO_DURATION_SEC, 30);

  const okMp4 = validateVideoFileMeta({ name: 'demo.mp4', type: 'video/mp4', durationSec: 12.4 });
  assert.equal(okMp4.valid, true);

  const exactLimit = validateVideoFileMeta({ name: 'clip.webm', type: 'video/webm', durationSec: 30 });
  assert.equal(exactLimit.valid, true);

  const tooLong = validateVideoFileMeta({ name: 'lecture.mp4', type: 'video/mp4', durationSec: 30.2 });
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.error ?? '', /30-second maximum/i);

  const badFormat = validateVideoFileMeta({ name: 'notes.pdf', type: 'application/pdf', durationSec: 10 });
  assert.equal(badFormat.valid, false);
  assert.match(badFormat.error ?? '', /Unsupported file format/i);

  const invalidDuration = validateVideoFileMeta({ name: 'broken.mp4', type: 'video/mp4', durationSec: NaN });
  assert.equal(invalidDuration.valid, false);
});

test('numeric input parsing and clamping accept exact slider max without truncation', () => {
  assert.deepEqual(parseAndValidateNumericInput('80', 5, 80), { valid: true, value: 80 });
  assert.deepEqual(parseAndValidateNumericInput('3.0', 0.2, 3.0), { valid: true, value: 3.0 });
  assert.deepEqual(parseAndValidateNumericInput('900', 100, 900), { valid: true, value: 900 });
  assert.equal(parseAndValidateNumericInput('81', 5, 80).valid, false);
  assert.equal(parseAndValidateNumericInput('abc', 5, 80).valid, false);
  assert.equal(parseAndValidateNumericInput('', 5, 80).valid, false);

  assert.equal(clampNumericValue(95, 5, 80, 1), 80);
  assert.equal(clampNumericValue(1.5, 0.2, 3.0, 0.1), 1.5);
  assert.equal(clampNumericValue(-100, -90, 90, 5), -90);
});

test('getSignalFlowStages returns ordered stages for every signal-flow section', () => {
  const scopes = ['system', 'input', 'transmitter', 'modulator', 'channel', 'receiver', 'demodulator'] as const;
  for (const scope of scopes) {
    const stages = getSignalFlowStages(scope, 'AM');
    assert.ok(stages.length >= 3, `Expected >= 3 stages for ${scope}`);
    for (const st of stages) {
      assert.ok(st.signalId.length > 0);
      assert.ok(st.label.length > 0);
    }
  }
});
