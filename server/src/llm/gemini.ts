import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { comparisonOutputSchema, extractedFactsSchema } from './output';
import {
  COMPARE_SYSTEM,
  comparePrompt,
  EXTRACT_SYSTEM,
  extractPrompt,
  feedbackPrompt,
} from './prompts';
import { LlmError, type LlmProvider } from './provider';

interface GeminiOptions {
  apiKey: string;
  /** The first is preferred. The others are used when it is busy or used up. */
  models: string[];
  /** Replaced in tests. */
  pause?: (milliseconds: number) => Promise<unknown>;
}

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 90_000;
/** How long to wait before each new attempt when Gemini is busy, which is common. */
const RETRY_DELAYS_MS = [1_500, 4_000, 8_000, 12_000];

export function createGeminiProvider({ apiKey, models, pause = wait }: GeminiOptions): LlmProvider {
  async function ask(system: string, prompt: string, schema: z.ZodType, feedback?: string) {
    const parts = [{ text: prompt }, ...(feedback ? [{ text: feedbackPrompt(feedback) }] : [])];
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: z.toJSONSchema(schema),
      },
    });
    let usable = models;
    let attempt = 0;
    for (;;) {
      const model = usable[attempt % usable.length];
      if (model === undefined) throw new LlmError('No Gemini model is set on the server.');
      const response = await send(model, body);
      if (response.ok) return readAnswer(await response.json().catch(() => undefined));

      const { scope, message } = await readFailure(response, model);
      if (scope === 'request') throw new LlmError(message);
      if (scope === 'model') {
        usable = usable.filter((other) => other !== model);
        if (usable.length === 0) throw new LlmError(message);
        continue;
      }
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) throw new LlmError(message);
      await pause(delay);
      attempt += 1;
    }
  }

  async function send(model: string, body: string): Promise<Response> {
    try {
      return await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        // In a header, because addresses end up in logs.
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new LlmError('Gemini took too long to answer. Please try again.');
      }
      throw new LlmError('Gemini could not be reached. Please try again.');
    }
  }

  return {
    name: 'gemini',
    extractFacts(input, feedback) {
      const schema = extractedFactsSchema(new Set(input.chunks.map(({ id }) => id)));
      return ask(EXTRACT_SYSTEM, extractPrompt(input), schema, feedback);
    },
    compareFacts(input, feedback) {
      return ask(COMPARE_SYSTEM, comparePrompt(input), comparisonOutputSchema, feedback);
    },
  };
}

const answerSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

/** The parsed JSON, or the plain text if it is not JSON. The caller checks it. */
function readAnswer(body: unknown): unknown {
  const parsed = answerSchema.safeParse(body);
  const candidate = parsed.data?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new LlmError('This document has more facts than Gemini can return in one answer.');
  }
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');
  if (text === '') {
    const blocked = parsed.data?.promptFeedback?.blockReason ?? candidate?.finishReason;
    throw new LlmError(
      blocked && blocked !== 'STOP'
        ? 'Gemini declined to answer for this content.'
        : 'Gemini gave an empty answer. Please try again.',
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const errorSchema = z.object({
  error: z.object({
    details: z
      .array(
        z.object({
          reason: z.string().optional(),
          violations: z.array(z.object({ quotaId: z.string().optional() })).optional(),
        }),
      )
      .optional(),
  }),
});

interface Failure {
  /**
   * busy: worth another try. model: only another model can help.
   * request: nothing will help.
   */
  scope: 'busy' | 'model' | 'request';
  /** Safe to show to users. */
  message: string;
}

async function readFailure(response: Response, model: string): Promise<Failure> {
  const { status } = response;
  const parsed = errorSchema.safeParse(await response.json().catch(() => undefined));
  const details = parsed.data?.error.details ?? [];

  if (status >= 500) {
    const message = 'Gemini is very busy right now. Try again later, or use demo mode.';
    return { scope: 'busy', message };
  }
  if (status === 429) {
    const quotas = details.flatMap(({ violations }) => violations ?? []);
    if (quotas.some(({ quotaId }) => quotaId?.includes('PerDay'))) {
      const message =
        "Gemini's free limit for today has been used up. Try again tomorrow, or use demo mode.";
      return { scope: 'model', message };
    }
    const message = 'Too many requests to Gemini. Wait a minute and try again, or use demo mode.';
    return { scope: 'busy', message };
  }

  // The rest are setup mistakes. The status is logged for whoever runs the server.
  const badKey = details.some(({ reason }) => reason === 'API_KEY_INVALID');
  const hint = badKey ? ' (invalid key)' : '';
  console.error(`Gemini refused a request to ${model} with status ${status}${hint}.`);
  if (badKey || status === 401 || status === 403) {
    return { scope: 'request', message: 'The Gemini key on the server was not accepted.' };
  }
  if (status === 404) {
    return { scope: 'model', message: 'The Gemini model set on the server is not available.' };
  }
  return { scope: 'request', message: 'Gemini could not process this request.' };
}
