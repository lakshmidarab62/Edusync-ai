import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const ALLOWED_MODELS = new Set(['gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon']);

function getOnlineChatModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (configured && ALLOWED_MODELS.has(configured)) {
    return configured;
  }
  return 'gemini-3.1-flash-lite';
}

function getModelFallbackChain(): string[] {
  const primary = getOnlineChatModel();
  const fallbacks = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  return [primary, ...fallbacks.filter((m) => m !== primary)];
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota');
}

const SYSTEM_INSTRUCTION = `You are EduSync AI, an intelligent, encouraging, and rigorous academic tutor for university and high school students.
Guidelines:
- Give clear, structured, accurate educational explanations with concrete examples.
- Use clean Markdown formatting: headings, bullet lists, numbered steps, tables, and fenced code blocks with language identifiers (e.g., \`\`\`python, \`\`\`ts, \`\`\`sql) when showing code or equations.
- Break complex STEM, humanities, programming, and exam concepts into intuitive step-by-step explanations.
- When appropriate, end with a brief check-for-understanding question or a suggested follow-up direction.
- Keep responses concise, well-paced, and directly helpful to the student's question.`;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('ONLINE_AI_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isOnlineAiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export async function streamOnlineChatResponse(
  history: ChatTurn[],
  onChunk: (text: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const ai = getClient();
  const modelsToTry = getModelFallbackChain();

  // Map persisted history to Gemini multi-turn contents
  const contents = history.slice(-24).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const thinkingLevel =
      model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

    let fullText = '';
    try {
      const responseStream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: {
            thinkingLevel,
          },
        },
      });

      for await (const chunk of responseStream) {
        if (signal?.aborted) {
          break;
        }
        const piece = chunk.text ?? '';
        if (piece) {
          fullText += piece;
          onChunk(piece);
        }
      }

      return fullText;
    } catch (err) {
      lastError = err;
      const canFallback =
        !signal?.aborted &&
        fullText.length === 0 &&
        i < modelsToTry.length - 1 &&
        isQuotaOrRateLimitError(err);

      if (canFallback) {
        console.warn(`Model ${model} rate-limited/quota-exhausted; falling back to ${modelsToTry[i + 1]}`);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export function classifyOnlineAiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (raw === 'ONLINE_AI_KEY_MISSING') {
    return {
      status: 503,
      code: 'API_KEY_MISSING',
      message:
        'Online AI Chat is not configured with an API key yet. Offline PDF Study remains fully available.',
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      code: 'OFFLINE_OR_NETWORK',
      message:
        'Cannot reach the online AI service right now. You appear to be offline—your Offline PDF Study tools still work locally.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'The online AI service is temporarily rate-limited. Please wait a moment and try again.',
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      message:
        'Online AI credentials could not be verified. Please verify the configured Gemini API key in Settings > Secrets.',
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: `Online AI encountered an error: ${raw.slice(0, 180)}`,
  };
}

export function getOnlineChatEngineName(): string {
  return `Google Gemini (${getOnlineChatModel()})`;
}
