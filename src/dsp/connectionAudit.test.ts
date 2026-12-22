import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PARAMS, runSystemSimulation } from './simulator.ts';
import type { DemodulatorArchitecture, ModulationType, ModulatorArchitecture } from './types.ts';

test('Every analog and digital modulation configuration runs with valid finite signals and connections', () => {
  const cases: Array<{ mod: ModulationType; modArch: ModulatorArchitecture; demodArch: DemodulatorArchitecture }> = [
    { mod: 'AM', modArch: 'am-standard', demodArch: 'am-envelope' },
    { mod: 'AM', modArch: 'am-square-law', demodArch: 'am-square-law' },
    { mod: 'AM', modArch: 'am-switching', demodArch: 'am-synchronous' },
    { mod: 'DSB-SC', modArch: 'dsb-balanced', demodArch: 'dsb-coherent' },
    { mod: 'DSB-SC', modArch: 'dsb-ring', demodArch: 'dsb-costas' },
    { mod: 'DSB-SC', modArch: 'dsb-nonlinear', demodArch: 'dsb-costas' },
    { mod: 'SSB', modArch: 'ssb-filter', demodArch: 'ssb-coherent' },
    { mod: 'SSB', modArch: 'ssb-hartley', demodArch: 'ssb-coherent' },
    { mod: 'SSB', modArch: 'ssb-weaver', demodArch: 'ssb-coherent' },
    { mod: 'VSB', modArch: 'vsb-shaping', demodArch: 'vsb-coherent' },
    { mod: 'FM', modArch: 'fm-direct', demodArch: 'fm-slope' },
    { mod: 'FM', modArch: 'fm-armstrong', demodArch: 'fm-pll' },
    { mod: 'FM', modArch: 'fm-direct', demodArch: 'fm-zero-crossing' },
    { mod: 'PM', modArch: 'pm-direct', demodArch: 'pm-phase-detector' },
    { mod: 'PM', modArch: 'pm-direct', demodArch: 'pm-pll' },
    { mod: 'ASK', modArch: 'digital-ask', demodArch: 'digital-coherent' },
    { mod: 'FSK', modArch: 'digital-fsk', demodArch: 'digital-coherent' },
    { mod: 'BPSK', modArch: 'digital-bpsk', demodArch: 'digital-coherent' },
    { mod: 'QPSK', modArch: 'digital-qpsk', demodArch: 'digital-coherent' },
    { mod: 'QAM', modArch: 'digital-qam', demodArch: 'digital-coherent' },
  ];

  for (const c of cases) {
    const sim = runSystemSimulation({
      ...DEFAULT_PARAMS,
      modulationType: c.mod,
      modulatorArch: c.modArch,
      demodulatorArch: c.demodArch,
      matchTxModulation: true,
    });

    // Ensure every system connection points to a real non-empty finite signal
    for (const conn of sim.connections) {
      assert.ok(conn.signal, `Missing signal on connection ${conn.id} for ${c.mod}/${c.modArch}`);
      assert.ok(conn.signal.samples.length > 0, `Empty samples on ${conn.id} for ${c.mod}/${c.modArch}`);
      assert.ok(Number.isFinite(conn.signal.samples[0]), `Non-finite sample on ${conn.id}`);
    }

    // Ensure new audit-fixed intermediate signals exist
    if (c.modArch === 'dsb-nonlinear') {
      assert.ok(sim.signals.mod_nl_x1, 'Missing mod_nl_x1');
      assert.ok(sim.signals.mod_nl_x2, 'Missing mod_nl_x2');
      assert.ok(sim.signals.mod_nl_z, 'Missing mod_nl_z');
    }
    if (c.demodArch === 'am-synchronous' || c.demodArch === 'dsb-coherent' || c.demodArch === 'ssb-coherent') {
      assert.ok(sim.signals.rx_lo, `Missing rx_lo for ${c.demodArch}`);
    }
    if (c.demodArch === 'fm-slope') {
      assert.ok(sim.signals.demod_env, 'Missing demod_env for fm-slope');
    }
    if (c.demodArch === 'fm-pll' || c.demodArch === 'pm-pll') {
      assert.ok(sim.signals.pll_vco, `Missing pll_vco for ${c.demodArch}`);
    }
  }
});
