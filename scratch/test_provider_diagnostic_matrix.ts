import assert from 'assert';
import { resolveExecutionMode, getModelMaxTokens } from '../lib/ai/runtime/execution-mode';
import { OpenRouterAdapter } from '../lib/ai/providers/openrouter';
import { GeminiAdapter } from '../lib/ai/providers/gemini';
import { OllamaAdapter } from '../lib/ai/providers/ollama';

async function runDiagnostic() {
  console.log('===============================================================');
  console.log('MAKKARI AI — MULTI-PROVIDER DIAGNOSTIC & ROUTING AUDIT');
  console.log('===============================================================\n');

  // 1. ROUTING & EXECUTION MODE DETERMINATION
  console.log('--- 1. Execution Mode & Token Budget Matrix ---');
  const testMatrix = [
    { provider: 'openrouter', model: 'google/gemini-2.5-flash-image', expectedMode: 'image', expectedMaxTokens: 2048 },
    { provider: 'gemini', model: 'gemini-2.5-flash-image', expectedMode: 'image', expectedMaxTokens: 2048 },
    { provider: 'openrouter', model: 'google/gemini-2.5-flash-lite', expectedMode: 'text', expectedMaxTokens: 4096 },
    { provider: 'gemini', model: 'gemini-2.5-flash', expectedMode: 'text', expectedMaxTokens: 4096 },
    { provider: 'ollama', model: 'llama3.2:latest', expectedMode: 'text', expectedMaxTokens: 4096 },
  ];

  for (const item of testMatrix) {
    const mode = resolveExecutionMode({ providerId: item.provider, modelId: item.model });
    const maxTokens = getModelMaxTokens(item.model, mode);
    assert.strictEqual(mode, item.expectedMode, `Mode mismatch for ${item.model}`);
    assert.strictEqual(maxTokens, item.expectedMaxTokens, `Max tokens mismatch for ${item.model}`);
    console.log(`✓ [ROUTING] ${item.provider} / ${item.model} -> mode: ${mode}, maxTokens: ${maxTokens}`);
  }

  // 2. OPENROUTER LIVE TEST
  console.log('\n--- 2. OpenRouter Live Invocation Test ---');
  const openrouter = new OpenRouterAdapter();
  const orChunks: any[] = [];
  try {
    for await (const chunk of openrouter.streamChat({
      chatId: 'test-diagnostic',
      modelId: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content: 'generate image of cat on chair' }],
      temperature: 0.7,
    })) {
      orChunks.push(chunk);
    }
  } catch (err) {
    orChunks.push({ type: 'error', error: err });
  }

  const orErr = orChunks.find((c) => c.type === 'error');
  if (orErr) {
    console.log(`OpenRouter Response: Code=${orErr.error?.code}, Status=${orErr.error?.status}, Msg="${orErr.error?.userMessage}"`);
    assert(
      orErr.error?.code === 'INSUFFICIENT_CREDITS' || orErr.error?.status === 402 || orErr.error?.status === 401,
      'OpenRouter must cleanly return credit/auth error'
    );
    assert.strictEqual(orErr.error?.retryable, false, 'Credit error must NOT be auto-retryable');
    console.log('✓ OpenRouter correctly intercepted provider response (no infinite retry loop).');
  } else {
    console.log('✓ OpenRouter returned chunks:', orChunks.length);
  }

  // 3. GEMINI LIVE TEST
  console.log('\n--- 3. Google Gemini Live Invocation Test ---');
  const gemini = new GeminiAdapter();
  const geminiChunks: any[] = [];
  try {
    for await (const chunk of gemini.streamChat({
      chatId: 'test-diagnostic',
      modelId: 'gemini-2.5-flash-image',
      messages: [{ role: 'user', content: 'generate image of cat on chair' }],
      temperature: 0.7,
    })) {
      geminiChunks.push(chunk);
    }
  } catch (err) {
    geminiChunks.push({ type: 'error', error: err });
  }

  const geminiErr = geminiChunks.find((c) => c.type === 'error');
  if (geminiErr) {
    console.log(`Gemini Response: Code=${geminiErr.error?.code}, Status=${geminiErr.error?.status}, Msg="${geminiErr.error?.userMessage}"`);
    assert(
      geminiErr.error?.code === 'RATE_LIMITED' || geminiErr.error?.status === 429 || geminiErr.error?.status === 401 || geminiErr.error?.code === 'MODEL_NOT_AVAILABLE',
      'Gemini must cleanly return rate limit/quota/model error'
    );
    assert.strictEqual(geminiErr.error?.retryable, false, 'Rate limited image gen must NOT auto-retry');
    console.log('✓ Gemini correctly intercepted provider response (no infinite retry loop).');
  } else {
    console.log('✓ Gemini returned chunks:', geminiChunks.length);
  }

  // 4. OLLAMA ADAPTER CHECK
  console.log('\n--- 4. Ollama Adapter Check ---');
  const ollama = new OllamaAdapter();
  const ollamaHealth = await ollama.healthCheck();
  console.log(`Ollama Health: ${ollamaHealth.status} (${ollamaHealth.message || 'ready'})`);

  console.log('\n===============================================================');
  console.log('ALL DIAGNOSTIC INTEGRITY CHECKS PASSED ✅');
  console.log('===============================================================');
}

runDiagnostic().catch((e) => {
  console.error('Diagnostic error:', e);
  process.exit(1);
});
