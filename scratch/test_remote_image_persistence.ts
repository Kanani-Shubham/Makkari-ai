import { ImageStorageService } from '../lib/ai/storage/image-storage-service';
import { NormalizedImage } from '../lib/ai/providers/image-normalizer';

async function runPersistenceTests() {
  console.log('===============================================================');
  console.log('MAKKARI AI — SERVER-SIDE REMOTE IMAGE PERSISTENCE TESTS');
  console.log('===============================================================\n');

  // Test 1: Base64 data URL handling (e.g. OpenAI / Gemini)
  console.log('Test 1: Base64 Data URL Persistence');
  const dummyBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const base64Images: NormalizedImage[] = [
    {
      index: 0,
      data: dummyBase64,
      mimeType: 'image/png',
      altText: 'A cat sitting on a gaming chair',
    },
  ];

  const base64Attachments = await ImageStorageService.storeGeneratedImages({
    userId: 'test-user',
    chatId: 'test-chat-123',
    turnId: 'test-turn-456',
    images: base64Images,
    supabaseClient: {
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://supabase.local/storage/${path}` }, error: null }),
        }),
      },
    },
  });

  if (base64Attachments.length === 1 && base64Attachments[0].url) {
    console.log('✓ Test 1 Passed: Base64 image processed cleanly without browser fetch.');
  } else {
    throw new Error('Test 1 Failed: Base64 persistence failed.');
  }

  // Test 2: Remote HTTPS Image URL Handling (Server-Side)
  console.log('\nTest 2: Remote HTTPS URL with Redirect Handling');
  const remoteImages: NormalizedImage[] = [
    {
      index: 0,
      url: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=200&auto=format&fit=crop',
      mimeType: 'image/jpeg',
      altText: 'Ginger cat',
    },
  ];

  const remoteAttachments = await ImageStorageService.storeGeneratedImages({
    userId: 'test-user',
    chatId: 'test-chat-123',
    turnId: 'test-turn-789',
    images: remoteImages,
    supabaseClient: {
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://supabase.local/storage/${path}` }, error: null }),
        }),
      },
    },
  });

  if (remoteAttachments.length === 1 && remoteAttachments[0]?.url?.includes('supabase.local')) {
    console.log('✓ Test 2 Passed: Remote URL downloaded server-side and signed Supabase URL generated.');
  } else {
    throw new Error('Test 2 Failed: Remote URL persistence failed.');
  }

  // Test 3: Fallback when Storage is Offline
  console.log('\nTest 3: Resilient Fallback when Storage is Offline');
  const fallbackImages: NormalizedImage[] = [
    {
      index: 0,
      url: 'https://api.together.ai/shrt/5EYebuEMoAGu1PLE',
      mimeType: 'image/jpeg',
      altText: 'Qwen generated cat',
    },
  ];

  const offlineAttachments = await ImageStorageService.storeGeneratedImages({
    userId: 'test-user',
    chatId: 'test-chat-123',
    turnId: 'test-turn-offline',
    images: fallbackImages,
    supabaseClient: null, // offline
  });

  if (offlineAttachments.length === 1 && offlineAttachments[0].url === 'https://api.together.ai/shrt/5EYebuEMoAGu1PLE') {
    console.log('✓ Test 3 Passed: Direct provider URL safely preserved when storage is offline.');
  } else {
    throw new Error('Test 3 Failed: Offline fallback failed.');
  }

  console.log('\n===============================================================');
  console.log('ALL REMOTE IMAGE PERSISTENCE TESTS PASSED ✅');
  console.log('===============================================================');
}

runPersistenceTests().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
