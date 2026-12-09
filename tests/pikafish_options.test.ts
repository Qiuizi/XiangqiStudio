import { describe, expect, it } from 'vitest';
import { supportedPikafishOptions } from '../src/core/chess/pikafishOptions';

describe('desktop Pikafish options', () => {
  it('uses advertised ranges and never sends obsolete strength or repetition options to the latest release', () => {
    const latest = [
      { name: 'Threads', option_type: 'spin', min: 1, max: 1024, vars: [] },
      { name: 'Hash', option_type: 'spin', min: 1, max: 33554432, vars: [] },
      { name: 'MultiPV', option_type: 'spin', min: 1, max: 128, vars: [] },
      { name: 'EvalFile', option_type: 'string', vars: [] },
    ];
    expect(supportedPikafishOptions(latest, [
      ['Threads', '8'], ['Hash', '256'], ['MultiPV', '500'], ['Skill Level', '20'],
      ['UCI_LimitStrength', 'false'], ['Repetition Rule', 'AsianRule'], ['EvalFile', 'obsolete.nnue'],
    ])).toEqual([['Threads', '8'], ['Hash', '256'], ['MultiPV', '128']]);
  });

  it('retains a true maximum-skill preset for older compatible builds, without generic overrides', () => {
    expect(supportedPikafishOptions([
      { name: 'Skill Level', option_type: 'spin', min: 0, max: 20, vars: [] },
      { name: 'UCI_LimitStrength', option_type: 'check', vars: [] },
      { name: 'Repetition Rule', option_type: 'combo', vars: ['AsianRule'] },
      { name: 'NumaPolicy', option_type: 'string', vars: [] },
    ], [
      ['Skill Level', '20'], ['UCI_LimitStrength', 'false'], ['Skill Level', '0'],
      ['Repetition Rule', 'unsupported'], ['NumaPolicy', 'auto\nquit'],
    ])).toEqual([['Skill Level', '20'], ['UCI_LimitStrength', 'false']]);
  });
});
