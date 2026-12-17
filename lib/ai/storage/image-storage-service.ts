import { ChatAttachment } from '@/lib/ai/types';
import { NormalizedImage } from '../providers/image-normalizer';

export interface StoreGeneratedImagesParams {
  userId: string;
  chatId: string;
  turnId: string;
  attemptId?: string;
  images: NormalizedImage[];
  supabaseClient?: any;
}

/**
 * Universal browser- and server-safe UUID generator.
 */
function createAttachmentId(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Universal base64 to Uint8Array converter safe for browser and Node.js.
 */
function base64ToUint8Array(base64: string): Uint8Array {
  try {
    if (typeof atob === 'function') {
      const binaryString = atob(base64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return bytes;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(base64, 'base64'));
    }
  } catch (err) {
    console.warn('[IMAGE_STORAGE] base64ToUint8Array conversion warning:', err);
  }
  return new Uint8Array(0);
}

export class ImageStorageService {
  /**
   * Idempotently persists normalized generated images to permanent Supabase Storage.
   *
   * ARCHITECTURAL CONTRACT:
   * - In Browser: Calls POST /api/images/persist to execute remote downloads and Supabase uploads
   *   safely on the server, completely eliminating client-side CORS issues (e.g. Together AI short URLs, xAI).
   * - In Node.js: Directly uploads or downloads via server-side fetch with redirect following.
   * - Always non-blocking & resilient: If storage is offline, returns direct provider attachments so the UI never breaks.
   */
  public static async storeGeneratedImages(
    params: StoreGeneratedImagesParams
  ): Promise<ChatAttachment[]> {
    const {
      userId,
      chatId,
      turnId,
      attemptId = 'attempt-1',
      images,
      supabaseClient,
    } = params;

    if (!Array.isArray(images) || images.length === 0) {
      return [];
    }

    // 1. Browser Client Environment -> Delegate to server-side persist route
    if (typeof window !== 'undefined') {
      try {
        console.log(`[IMAGE_STORAGE] Delegating persistence of ${images.length} image(s) to /api/images/persist`);
        const res = await fetch('/api/images/persist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images,
            chatId,
            turnId,
            attemptId,
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.attachments) && json.attachments.length > 0) {
            console.log(`[IMAGE_STORAGE] Server persistence successful (${json.attachments.length} attachment(s) created)`);
            return json.attachments;
          }
        } else {
          console.warn(`[IMAGE_STORAGE] Server persist endpoint returned status ${res.status}`);
        }
      } catch (clientPersistErr) {
        console.warn('[IMAGE_STORAGE] Client-to-server persist error (falling back to direct URLs):', clientPersistErr);
      }

      // Fallback in browser if server route fails
      return images.map((img) => ({
        id: createAttachmentId(),
        name: `image-${img.index}.${img.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
        mimeType: img.mimeType || 'image/png',
        size: 0,
        storagePath: '',
        url: img.url || (img.data ? `data:${img.mimeType || 'image/png'};base64,${img.data}` : ''),
        kind: 'image',
        status: 'uploaded',
        width: img.width || 1024,
        height: img.height || 1024,
        processing: {
          status: 'ready',
          extracted: false,
        },
      }));
    }

    // 2. Server-side Node.js environment
    const attachments: ChatAttachment[] = [];
    const bucket = 'chat-attachments';

    for (const img of images) {
      const ext =
        img.mimeType === 'image/jpeg'
          ? 'jpg'
          : img.mimeType === 'image/webp'
            ? 'webp'
            : 'png';

      const storagePath = `${userId}/chats/${chatId}/${turnId}/${attemptId}/image-${img.index}.${ext}`;
      const attachmentId = createAttachmentId();
      let byteData: Uint8Array | null = null;
      let detectedMime = img.mimeType || 'image/png';

      if (img.data) {
        const base64Data = img.data.includes('base64,')
          ? img.data.split('base64,')[1]
          : img.data;
        byteData = base64ToUint8Array(base64Data);
      } else if (img.url && img.url.startsWith('http')) {
        try {
          const res = await fetch(img.url, {
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
          });
          if (res.ok) {
            const arr = await res.arrayBuffer();
            byteData = new Uint8Array(arr);
            const ct = res.headers.get('content-type');
            if (ct && ct.startsWith('image/')) detectedMime = ct;
          }
        } catch (fetchErr) {
          console.warn('[IMAGE_STORAGE] Server fetch of remote image failed:', fetchErr);
        }
      }

      let signedUrl = '';

      if (byteData && byteData.length > 0 && supabaseClient?.storage) {
        try {
          const { error: uploadError } = await supabaseClient.storage
            .from(bucket)
            .upload(storagePath, byteData, {
              contentType: detectedMime,
              upsert: true,
            });

          if (!uploadError) {
            const { data: signedData } = await supabaseClient.storage
              .from(bucket)
              .createSignedUrl(storagePath, 86400);

            if (signedData?.signedUrl) {
              signedUrl = signedData.signedUrl;
            }
          }
        } catch (storageErr) {
          console.error('[IMAGE_STORAGE] Server storage upload error:', storageErr);
        }
      }

      if (!signedUrl) {
        signedUrl = img.url || (img.data ? `data:${detectedMime};base64,${img.data}` : '');
      }

      attachments.push({
        id: attachmentId,
        name: `image-${img.index}.${ext}`,
        mimeType: detectedMime,
        size: byteData ? byteData.length : 0,
        storagePath: byteData ? storagePath : '',
        url: signedUrl,
        kind: 'image',
        status: 'uploaded',
        width: img.width || 1024,
        height: img.height || 1024,
        processing: {
          status: 'ready',
          extracted: false,
        },
      });
    }

    return attachments;
  }

  /**
   * Batch resolves fresh signed URLs for all image attachments in parallel.
   */
  public static async resolveAttachmentSignedUrls(
    attachments: ChatAttachment[],
    supabaseClient: any,
    expiresIn = 3600
  ): Promise<ChatAttachment[]> {
    if (!Array.isArray(attachments) || attachments.length === 0) {
      return [];
    }

    const bucket = 'chat-attachments';

    return Promise.all(
      attachments.map(async (att) => {
        if (att.kind === 'image' && att.storagePath && supabaseClient?.storage) {
          try {
            const { data, error } = await supabaseClient.storage
              .from(bucket)
              .createSignedUrl(att.storagePath, expiresIn);

            if (!error && data?.signedUrl) {
              return {
                ...att,
                url: data.signedUrl,
              };
            }
          } catch (err) {
            console.warn(`[IMAGE_STORAGE] Failed to sign URL for ${att.storagePath}:`, err);
          }
        }
        return att;
      })
    );
  }
}
