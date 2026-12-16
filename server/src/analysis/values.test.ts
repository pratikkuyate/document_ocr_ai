import { describe, expect, it } from 'vitest';
import { toNumber, valuesMatch } from './values';

describe('valuesMatch', () => {
  it.each([
    ['5,000,000', '5000000'],
    ['5,000,000.00', '5 000 000'],
    ['50,00,000', '5,000,000'],
    ['5.000.000,50', '5,000,000.5'],
    ['USD 5,000,000', '5000000'],
    ['£1,200', 'GBP 1200'],
    ['$1,200', 'USD 1200'],
    ['0', '0.00'],
    ['12 March 2024', '2024-03-12'],
    ['March 12, 2024', '12th Mar 2024'],
    ['25/12/2024', '12/25/2024'],
    ['1 Sept 2024', '2024/9/1'],
    ['Bluefern Ltd.', 'BLUEFERN  LTD'],
    ['14 Quayside Road, Port Ellery', '14 Quayside Road\nPort Ellery'],
  ])('%j matches %j', (a, b) => {
    expect(valuesMatch(a, b)).toBe(true);
    expect(valuesMatch(b, a)).toBe(true);
  });

  it.each([
    ['5,000,000', '4650000'],
    ['5000', '-5000'],
    ['USD 5,000', 'EUR 5,000'],
    ['5%', '5'],
    ['5% fee', '5 fee'],
    ['(5,000)', '5,000'],
    ['007', '7'],
    ['12 March 2024', '2024-12-03'],
    ['31 February 2024', '2 March 2024'],
    ['Bluefern Ltd', 'Bluefern Limited'],
    ['14 Quayside Road', '41 Quayside Road'],
    // Could be the same day or not, so it is shown instead of hidden.
    ['03/04/2024', '2024-04-03'],
  ])('%j does not match %j', (a, b) => {
    expect(valuesMatch(a, b)).toBe(false);
    expect(valuesMatch(b, a)).toBe(false);
  });
});

describe('toNumber', () => {
  it('reads amounts and nothing else', () => {
    expect(toNumber('USD 1,250.50')).toBe(1250.5);
    expect(toNumber('TL-482913')).toBeUndefined();
    expect(toNumber('12 March 2024')).toBeUndefined();
  });
});
