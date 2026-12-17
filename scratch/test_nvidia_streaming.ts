import assert from 'assert';
import { NvidiaProviderAdapter } from '../lib/ai/providers/nvidia';
import { ChatChunk } from '../lib/ai/types';

async function runStreamingTests() {
  console.log('=== NVIDIA STREAMING & REASONING NORMALIZATION TEST SUITE ===\n');

  const adapter = new NvidiaProviderAdapter();

  // Test 1: Missing API Key Error Normalization
  console.log('Test 1: Missing API Key Stream Handling');
  const missingKeyChunks: ChatChunk[] = [];
  for await (const chunk of adapter.streamChat({
    chatId: 'test_chat',
    modelId: 'openai/gpt-oss-20b',
    messages: [{ role: 'user', content: 'hello' }],
  })) {
    missingKeyChunks.push(chunk);
  }

  assert.strictEqual(missingKeyChunks.length, 1, 'Should yield single error chunk');
  assert.strictEqual(missingKeyChunks[0].type, 'error');
  if (missingKeyChunks[0].type === 'error') {
    assert.strictEqual(missingKeyChunks[0].error.provider, 'nvidia');
    assert.strictEqual(missingKeyChunks[0].error.status, 401);
  }
  console.log('✓ Test 1 Passed: Missing key yields standardized 401 AIError without throwing.');

  // Test 2: Mocked SSE Stream with Provider Reasoning (reasoning_content)
  console.log('Test 2: Provider-Native Reasoning Separation (e.g. DeepSeek R1 / GPT-OSS)');
  const sseDataWithReasoning = [
    'data: {"choices":[{"delta":{"reasoning_content":"Step 1: Analyze user request\\n"}}]}\n\n',
    'data: {"choices":[{"delta":{"reasoning_content":"Step 2: Formulate greeting\\n"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"Hello! "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"How can I assist you today?"}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  // Temporarily mock fetch
  const originalFetch = global.fetch;
  global.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sseDataWithReasoning));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
    );

  try {
    const streamChunks: ChatChunk[] = [];
    for await (const chunk of adapter.streamChat({
      chatId: 'test_chat_2',
      modelId: 'openai/gpt-oss-20b',
      apiKey: 'nvapi-mock-key',
      messages: [{ role: 'user', content: 'Hi' }],
    })) {
      streamChunks.push(chunk);
    }

    const reasoningChunks = streamChunks.filter((c) => c.type === 'reasoning');
    const textChunks = streamChunks.filter((c) => c.type === 'text');
    const doneChunks = streamChunks.filter((c) => c.type === 'done');

    assert.strictEqual(reasoningChunks.length, 2, 'Should receive 2 distinct reasoning chunks');
    assert.strictEqual(textChunks.length, 2, 'Should receive 2 distinct text chunks');
    assert.strictEqual(doneChunks.length, 1, 'Should finish with done chunk');

    const totalReasoning = reasoningChunks.map((c) => (c as any).event.content).join('');
    const totalText = textChunks.map((c) => (c as any).content).join('');

    assert.strictEqual(totalReasoning, 'Step 1: Analyze user request\nStep 2: Formulate greeting\n');
    assert.strictEqual(totalText, 'Hello! How can I assist you today?');

    console.log('✓ Test 2 Passed: Native reasoning_content was completely isolated from text content.');
  } finally {
    global.fetch = originalFetch;
  }

  // Test 3: Inline <think> Tags Normalization
  console.log('Test 3: Inline <think> Normalization in Model Content');
  const sseDataWithThinkTags = [
    'data: {"choices":[{"delta":{"content":"<think>Internal deliberation about physics"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"</think>The answer is 42."}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  global.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sseDataWithThinkTags));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
    );

  try {
    const chunks: ChatChunk[] = [];
    for await (const chunk of adapter.streamChat({
      chatId: 'test_chat_3',
      modelId: 'openai/gpt-oss-20b',
      apiKey: 'nvapi-mock-key',
      messages: [{ role: 'user', content: 'What is the answer?' }],
    })) {
      chunks.push(chunk);
    }

    const reasoning = chunks.filter((c) => c.type === 'reasoning').map((c) => (c as any).event.content).join('');
    const text = chunks.filter((c) => c.type === 'text').map((c) => (c as any).content).join('');

    assert(reasoning.includes('Internal deliberation about physics'), 'Reasoning must capture content inside <think>');
    assert(!text.includes('<think>'), 'Text must NOT contain <think> tags');
    assert(!text.includes('</think>'), 'Text must NOT contain </think> tags');
    assert(text.includes('The answer is 42.'), 'Text must contain the visible answer');
    console.log('✓ Test 3 Passed: Inline <think> tags parsed and extracted from content cleanly.');
  } finally {
    global.fetch = originalFetch;
  }

  // Test 4: Native Tool Calls
  console.log('Test 4: Native Tool Calls Delta Handling');
  const sseDataWithTools = [
    'data: {"choices":[{"delta":{"tool_calls":[{"id":"call_123","function":{"name":"search_web","arguments":"{\\"query\\":\\"NVIDIA\\"}"}}]}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  global.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sseDataWithTools));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
    );

  try {
    const chunks: ChatChunk[] = [];
    for await (const chunk of adapter.streamChat({
      chatId: 'test_chat_4',
      modelId: 'openai/gpt-oss-20b',
      apiKey: 'nvapi-mock-key',
      messages: [{ role: 'user', content: 'Search for NVIDIA' }],
    })) {
      chunks.push(chunk);
    }

    const toolChunks = chunks.filter((c) => c.type === 'tool_call');
    assert.strictEqual(toolChunks.length, 1);
    const tcMeta = (toolChunks[0] as any).metadata;
    assert.strictEqual(tcMeta.id, 'call_123');
    assert.strictEqual(tcMeta.name, 'search_web');
    assert.strictEqual(tcMeta.provider, 'nvidia');
    console.log('✓ Test 4 Passed: Tool calls stream deltas emitted with provider="nvidia".');
  } finally {
    global.fetch = originalFetch;
  }

  // Test 5: Error Mapping
  console.log('Test 5: Error Mapping (404 / 429 / 500)');
  const statuses = [401, 403, 404, 429, 500];
  for (const status of statuses) {
    global.fetch = async () =>
      new Response(JSON.stringify({ error: { message: `Simulated error ${status}` } }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    try {
      const chunks: ChatChunk[] = [];
      for await (const chunk of adapter.streamChat({
        chatId: 'test_chat_err',
        modelId: 'openai/gpt-oss-20b',
        apiKey: 'nvapi-mock-key',
        messages: [{ role: 'user', content: 'test' }],
      })) {
        chunks.push(chunk);
      }

      assert.strictEqual(chunks.length, 1);
      assert.strictEqual(chunks[0].type, 'error');
      if (chunks[0].type === 'error') {
        assert.strictEqual(chunks[0].error.status, status);
        assert.strictEqual(chunks[0].error.provider, 'nvidia');
        if (status === 404) {
          assert.strictEqual(chunks[0].error.modelUnavailable, true);
        }
      }
    } finally {
      global.fetch = originalFetch;
    }
  }
  console.log('✓ Test 5 Passed: All HTTP error codes properly normalized.');

  console.log('\n=== ALL STREAMING & REASONING TESTS PASSED! ===');
}

runStreamingTests().catch((err) => {
  console.error('Streaming Test Failed:', err);
  process.exit(1);
});
