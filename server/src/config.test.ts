import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('uses defaults when nothing is set', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      port: 3001,
      databaseUrl: undefined,
      maxFileSizeBytes: 4 * 1024 * 1024,
      maxFilesPerUpload: 10,
      maxPdfPages: 50,
      maxImageMegapixels: 40,
      maxDocumentCharacters: 300_000,
      maxUploadsPerDay: 100,
      maxAnalysesPerDay: 50,
      maxStoredBytes: 300 * 1024 * 1024,
      retentionHours: 24,
      gemini: undefined,
      onVercel: false,
    });
    expect(path.isAbsolute(config.dataDir)).toBe(true);
  });

  it('treats an empty value as unset', () => {
    expect(loadConfig({ PORT: '', DATABASE_URL: '' })).toEqual(loadConfig({}));
  });

  it('reads values from the environment', () => {
    expect(loadConfig({ PORT: '4000', MAX_FILE_SIZE_MB: '0.5' })).toMatchObject({
      port: 4000,
      maxFileSizeBytes: 512 * 1024,
    });
  });

  it.each([
    ['PORT', 'abc'],
    ['MAX_FILE_SIZE_MB', '0'],
    ['MAX_FILES_PER_UPLOAD', '1.5'],
    ['DATABASE_URL', 'mysql://example'],
  ])('names the setting when %s is invalid', (name, value) => {
    expect(() => loadConfig({ [name]: value })).toThrow(name);
  });

  it('does not repeat a bad DATABASE_URL, which may contain a password', () => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL: 'mysql://user:hunter2@example' });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('hunter2');
  });

  it('offers Gemini only when there is a key', () => {
    expect(loadConfig({ GEMINI_API_KEY: 'key' }).gemini).toEqual({
      apiKey: 'key',
      models: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    });
    expect(loadConfig({ GEMINI_MODEL: 'gemini-x' }).gemini).toBeUndefined();
    expect(() => loadConfig({ GEMINI_MODEL: '../x' })).toThrow('GEMINI_MODEL');
  });

  it('requires a database server on Vercel', () => {
    expect(() => loadConfig({ VERCEL: '1' })).toThrow('DATABASE_URL');
    expect(
      loadConfig({ VERCEL: '1', DATABASE_URL: 'postgresql://example/db' }).onVercel,
    ).toBe(true);
  });
});
