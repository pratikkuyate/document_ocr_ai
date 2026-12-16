import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { askForValid } from './ask';
import { LlmError } from './provider';

const schema = z.object({ count: z.number() });

/** Gives each answer in turn and records the feedback it was sent. */
function answers(...values: unknown[]) {
  return vi.fn(async (_feedback?: string): Promise<unknown> => values.shift());
}

describe('askForValid', () => {
  it('asks once when the answer is valid', async () => {
    const call = answers({ count: 1 });
    expect(await askForValid(call, schema)).toEqual({ count: 1 });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('retries once with the validation error', async () => {
    const call = answers({ count: 'one' }, { count: 1 });
    expect(await askForValid(call, schema)).toEqual({ count: 1 });
    expect(call.mock.calls[0]?.[0]).toBeUndefined();
    expect(call.mock.calls[1]?.[0]).toMatch(/expected number.*\n.*count/);
  });

  it('fails with a clear message after the second invalid answer', async () => {
    const call = answers('not json', null, { count: 1 });
    await expect(askForValid(call, schema)).rejects.toThrow(
      new LlmError('The AI gave an answer that could not be used, twice. Please try again.'),
    );
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a call that failed outright', async () => {
    const call = vi.fn(() => Promise.reject(new LlmError('No connection.')));
    await expect(askForValid(call, schema)).rejects.toThrow('No connection.');
    expect(call).toHaveBeenCalledTimes(1);
  });
});
