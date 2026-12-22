import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_EXPERIMENTS } from '../data/experiments';
import { LAB_BLOCK_CATALOG } from '../lab/catalog';
import { buildReferenceSignalFromParams, compareSignals } from './experimentCompare';

test('BUILTIN_EXPERIMENTS contains exactly 24 templates (9 analog, 10 digital, 5 signal processing)', () => {
  assert.equal(BUILTIN_EXPERIMENTS.length, 24);
  const analog = BUILTIN_EXPERIMENTS.filter((e) => e.category === 'analog');
  const digital = BUILTIN_EXPERIMENTS.filter((e) => e.category === 'digital');
  const dsp = BUILTIN_EXPERIMENTS.filter((e) => e.category === 'signal-processing');

  assert.equal(analog.length, 9);
  assert.equal(digital.length, 10);
  assert.equal(dsp.length, 5);
});

test('Every experiment template includes all 12 educational fields and valid Lab block kinds', () => {
  const ids = new Set<string>();
  for (const exp of BUILTIN_EXPERIMENTS) {
    assert.ok(!ids.has(exp.id), `Duplicate experiment id ${exp.id}`);
    ids.add(exp.id);

    assert.ok(exp.title.trim().length > 0);
    assert.ok(exp.objective.trim().length > 0);
    assert.ok(exp.theory.trim().length > 0);
    assert.ok(exp.problemStatement.trim().length > 0);
    assert.ok(exp.givenParams.length > 0);
    assert.ok(exp.expectedBehavior.trim().length > 0);
    assert.ok(exp.observationsToMake.trim().length > 0);
    assert.ok(exp.requiredComponents.length > 0);
    assert.ok(exp.constructionInstructions.length > 0);
    assert.ok(exp.testingProcedure.length > 0);
    assert.ok(exp.resultsGuide.trim().length > 0);
    assert.ok(exp.conclusion.trim().length > 0);

    // Ensure starter circuits are partial (never pre-wire a completed solution!)
    assert.equal(exp.starterWires.length, 0, `${exp.id} should not reveal pre-wired solution`);
    assert.ok(exp.starterNodes.length >= 1 && exp.starterNodes.length <= 2);

    for (const kind of exp.recommendedBlockKinds) {
      assert.ok(LAB_BLOCK_CATALOG[kind], `Unknown recommendedBlockKind "${kind}" in ${exp.id}`);
    }
    for (const node of exp.starterNodes) {
      assert.ok(LAB_BLOCK_CATALOG[node.kind], `Unknown starterNode kind "${node.kind}" in ${exp.id}`);
    }
  }
});

test('compareSignals reports MSE=0 and correlation=1 for identical signals and flags frequency mismatch', () => {
  const fs = 100000;
  const n = 2048;
  const time = new Float64Array(n);
  for (let i = 0; i < n; i++) time[i] = i / fs;

  const ref = buildReferenceSignalFromParams('sine', time, fs, 2, 1000);
  const exact = compareSignals(ref, ref);
  assert.equal(exact.mse, 0);
  assert.equal(exact.rmse, 0);
  assert.ok(Math.abs(exact.correlation - 1) < 1e-9);
  assert.equal(exact.status, 'match');

  const wrongFreq = buildReferenceSignalFromParams('sine', time, fs, 1, 2500);
  const diff = compareSignals(wrongFreq, ref);
  assert.ok(diff.mse > 0.5);
  assert.ok(diff.dominantFreqDiffHz > 1000);
  assert.ok(diff.amplitudeDiffV > 0.8);
  assert.notEqual(diff.status, 'match');
});
