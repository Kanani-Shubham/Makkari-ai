import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/server-auth';
import { ChatAttachment } from '@/lib/ai/types';
import { randomUUID } from 'node:crypto';

export const runtime = 'nodejs';

interface PersistImageItem {
  index: number;
  url?: string;
  data?: string; // base64
  mimeType?: string;
  altText?: string;
  width?: number;
  height?: number;
}

interface PersistImagesRequestBody {
  images: PersistImageItem[];
  chatId: string;
  turnId: string;
  attemptId?: string;
}

const MAX_IMAGE_BYTES = 50 * 1024 * 1024; // 50 MB limit

/**
 * Downloads a remote image URL on the server (following redirects, e.g. Together AI short URLs),
 * validates content, and returns binary buffer with detected MIME type.
 */
async function downloadRemoteImageServerSide(rawUrl: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  finalUrl: string;
} | null> {
  const parsedUrl = new URL(rawUrl);
  console.log(`[IMAGE_STORAGE] source=remote remoteHost=${parsedUrl.hostname} downloadStarted=true`);

  try {
    const response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow', // Follow 3xx redirects (essential for Together short URLs like api.together.ai/shrt/*)
      headers: {
        'User-Agent': 'Makkari-AI-ImagePersistence/1.0',
        Accept: 'image/webp,image/png,image/jpeg,image/*,*/*',
      },
      signal: AbortSignal.timeout(20000), // 20-second timeout
    });

    console.log(
      `[IMAGE_STORAGE] responseStatus=${response.status} finalUrlHost=${new URL(response.url).hostname}`
    );

    if (!response.ok) {
      console.warn(
        `[IMAGE_STORAGE] Remote image fetch failed: HTTP ${response.status} ${response.statusText} for URL: ${rawUrl}`
      );
      return null;
    }

    let contentType = response.headers.get('content-type') || '';
    const arrayBuf = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    if (buffer.length > MAX_IMAGE_BYTES) {
      console.warn(`[IMAGE_STORAGE] Remote image exceeds max allowed size (${buffer.length} bytes)`);
      return null;
    }

    // Detect MIME type from Content-Type or magic bytes
    let mimeType = 'image/png';
    if (contentType.includes('image/jpeg') || contentType.includes('image/jpg')) {
      mimeType = 'image/jpeg';
    } else if (contentType.includes('image/webp')) {
      mimeType = 'image/webp';
    } else if (contentType.includes('image/gif')) {
      mimeType = 'image/gif';
    } else if (contentType.includes('image/png')) {
      mimeType = 'image/png';
    } else if (buffer.length >= 4) {
      // Magic number fallback detection
      if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        mimeType = 'image/jpeg';
      } else if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      ) {
        mimeType = 'image/png';
      } else if (
        buffer[0] === 0x52 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x46
      ) {
        mimeType = 'image/webp';
      }
    }

    console.log(
      `[IMAGE_STORAGE] contentType=${mimeType} contentLength=${buffer.length} downloadSuccess=true`
    );

    return {
      buffer,
      mimeType,
      finalUrl: response.url,
    };
  } catch (err: any) {
    console.error(`[IMAGE_STORAGE] Failed to download remote image (${rawUrl}):`, err.message || err);
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    const userId = user?.id || 'anonymous';

    const body: PersistImagesRequestBody = await req.json();
    const { images = [], chatId, turnId, attemptId = 'attempt-1' } = body;

    if (!Array.isArray(images) || images.length === 0) {
      return NextResponse.json({ success: false, error: 'No images provided for persistence' }, { status: 400 });
    }

    const bucket = 'chat-attachments';
    const attachments: ChatAttachment[] = [];

    for (const img of images) {
      let byteData: Buffer | null = null;
      let detectedMime = img.mimeType || 'image/png';
      let originalUrl = img.url || '';

      if (img.data) {
        // Base64 data URL handling
        console.log(`[IMAGE_STORAGE] source=base64 decodeStarted=true`);
        const base64Data = img.data.includes('base64,')
          ? img.data.split('base64,')[1]
          : img.data;
        byteData = Buffer.from(base64Data, 'base64');
      } else if (img.url && img.url.startsWith('http')) {
        // Remote URL (e.g. Together AI short URL, xAI, Replicate) downloaded securely on the server
        const downloadResult = await downloadRemoteImageServerSide(img.url);
        if (downloadResult) {
          byteData = downloadResult.buffer;
          detectedMime = downloadResult.mimeType;
          originalUrl = downloadResult.finalUrl;
        }
      }

      const ext =
        detectedMime === 'image/jpeg'
          ? 'jpg'
          : detectedMime === 'image/webp'
            ? 'webp'
            : 'png';

      const storagePath = `${userId}/chats/${chatId}/${turnId}/${attemptId}/image-${img.index}.${ext}`;
      const attachmentId = randomUUID();
      let signedUrl = '';

      if (byteData && byteData.length > 0) {
        try {
          console.log(
            `[IMAGE_STORAGE] uploadStarted=true bucket="${bucket}" path="${storagePath}" bytes=${byteData.length}`
          );

          const { error: uploadError } = await supabase.storage
            .from(bucket)
            .upload(storagePath, byteData, {
              contentType: detectedMime,
              upsert: true,
            });

          if (uploadError) {
            console.error('[IMAGE_STORAGE] Supabase Storage upload error:', uploadError.message);
          } else {
            const { data: signedData, error: signedError } = await supabase.storage
              .from(bucket)
              .createSignedUrl(storagePath, 86400); // 24-hour signed URL

            if (!signedError && signedData?.signedUrl) {
              signedUrl = signedData.signedUrl;
              console.log(`[IMAGE_STORAGE] uploadSuccess=true persistedUrl=${signedUrl.slice(0, 60)}...`);
            }
          }
        } catch (storageErr: any) {
          console.error('[IMAGE_STORAGE] Storage upload exception:', storageErr.message || storageErr);
        }
      }

      // Fallback: If upload could not be completed, retain the provider's direct URL or data URL for display
      if (!signedUrl) {
        signedUrl = originalUrl || (img.data ? `data:${detectedMime};base64,${img.data}` : '');
      }

      const attachment: ChatAttachment = {
        id: attachmentId,
        name: `image-${img.index}.${ext}`,
        mimeType: detectedMime,
        size: byteData ? byteData.length : 0,
        storagePath: signedUrl.includes('supabase') ? storagePath : '',
        url: signedUrl,
        kind: 'image',
        status: 'uploaded',
        width: img.width || 1024,
        height: img.height || 1024,
        processing: {
          status: 'ready',
          extracted: false,
        },
      };

      if (img.altText) {
        (attachment as any).alt = img.altText;
      }

      attachments.push(attachment);
    }

    return NextResponse.json({
      success: true,
      attachments,
    });
  } catch (err: any) {
    console.error('[IMAGE_STORAGE] Persist route exception:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Internal server error during image persistence' },
      { status: 500 }
    );
  }
}
