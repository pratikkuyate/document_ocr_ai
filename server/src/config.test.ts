import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('uses defaults when nothing is set or a value is empty', () => {
    expect(loadConfig({})).toEqual({ port: 3001 });
    expect(loadConfig({ PORT: '' })).toEqual({ port: 3001 });
  });

  it('reads values from the environment', () => {
    expect(loadConfig({ PORT: '4000' })).toEqual({ port: 4000 });
  });

  it('names the setting when a value is invalid', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
