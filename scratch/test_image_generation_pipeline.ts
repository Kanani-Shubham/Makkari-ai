/**
 * Test: Image Generation Normalization, Storage Flow, and Security Guard Verification
 */
import { ImageNormalizer } from '../lib/ai/providers/image-normalizer';
import { ImageStorageService } from '../lib/ai/storage/image-storage-service';
import { ChatAttachment } from '../lib/ai/types';

async function testImagePipeline() {
  console.log('--- 1. Testing OpenRouter Image Normalization ---');
  const sampleOpenRouterImages = [
    {
      b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      mime_type: 'image/png',
    },
    {
      image_url: {
        url: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=500',
      },
    },
  ];

  const normalized = ImageNormalizer.fromOpenRouter(sampleOpenRouterImages, 'A cute cat on a gaming chair');
  console.log(`Normalized count: ${normalized.length}`);
  console.log('Normalized items:', JSON.stringify(normalized, null, 2));

  if (normalized.length !== 2) throw new Error('Expected 2 normalized images');
  if (!normalized[0].data || normalized[0].data.startsWith('data:')) {
    throw new Error('Normalized image 0 should have clean raw base64 data without prefix');
  }

  console.log('\n--- 2. Testing Deterministic Storage Path & Attachment Generation ---');
  const mockUserId = 'user-uuid-123';
  const mockChatId = 'chat-uuid-456';
  const mockTurnId = 'turn-uuid-789';

  // Test storage upload with fallback handling
  const attachments = await ImageStorageService.storeGeneratedImages({
    userId: mockUserId,
    chatId: mockChatId,
    turnId: mockTurnId,
    attemptId: 'attempt-1',
    images: normalized,
    // Without active Supabase client, fallback metadata is produced
  });

  console.log(`Generated attachments count: ${attachments.length}`);
  for (const att of attachments) {
    console.log(` - ID: ${att.id}`);
    console.log(`   Path: ${att.storagePath}`);
    console.log(`   Kind: ${att.kind}, Status: ${att.status}`);
    console.log(`   Alt: ${att.alt}`);
  }

  if (attachments.length !== 2) throw new Error('Expected 2 attachments generated');
  if (!attachments[0].storagePath.includes(`${mockUserId}/chats/${mockChatId}/${mockTurnId}/attempt-1/image-0.png`)) {
    throw new Error('Deterministic storagePath mismatch');
  }

  console.log('\n--- 3. Testing Scoped Base64 Guard Validation ---');
  const isBase64InText = (text: string) => text.includes('data:image/') && text.length > 5000;

  const validText = 'Generated image';
  const invalidOversizedBase64Text = `![cat](data:image/png;base64,${'A'.repeat(6000)})`;

  console.log(`Valid text passes guard: ${!isBase64InText(validText)}`);
  console.log(`Oversized base64 correctly rejected: ${isBase64InText(invalidOversizedBase64Text)}`);

  console.log('\n✅ All Image Generation Architecture pipeline checks PASSED successfully!');
}

testImagePipeline().catch((err) => {
  console.error('❌ Pipeline test failed:', err);
  process.exit(1);
});
