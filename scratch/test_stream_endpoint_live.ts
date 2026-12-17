async function testLiveStreamRoute() {
  console.log('Testing /api/chat/stream with attached text content...');

  const payload = {
    chatId: 'test-chat-stream-123',
    messages: [
      {
        role: 'user',
        content: 'What is my favorite framework?',
      },
    ],
    providerId: 'nvidia',
    modelId: 'openai/gpt-oss-20b',
    attachments: [
      {
        id: 'att-live-1',
        name: 'favorite_tech.txt',
        mimeType: 'text/plain',
        size: 32,
        kind: 'file',
        status: 'ready',
        content: 'My favorite framework is React. I build AI agent interfaces with it.',
        processing: { status: 'ready', extracted: true },
      },
    ],
  };

  try {
    const res = await fetch('http://localhost:3000/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    console.log(`HTTP Status: ${res.status} ${res.statusText}`);

    if (!res.ok) {
      const err = await res.text();
      console.log('Response body:', err);
    } else {
      console.log('Stream opened successfully! Reading first chunks...');
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let chunksReceived = 0;
      if (reader) {
        while (chunksReceived < 5) {
          const { value, done } = await reader.read();
          if (done) break;
          const text = decoder.decode(value);
          console.log(`Chunk ${++chunksReceived}:`, text.slice(0, 150));
        }
      }
    }
  } catch (err: any) {
    console.error('Fetch error:', err.message);
  }
}

testLiveStreamRoute();
