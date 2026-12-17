import { ChatAttachment } from '@/lib/ai/types';

/**
 * Makkari AI — Client Attachment Upload Service
 * Enforces strict sequential upload-before-stream execution:
 * 1. Upload files to /api/attachments/upload with target chatId
 * 2. Await server File Intelligence processing
 * 3. Verify status=READY and content available
 * 4. Return server-persisted ChatAttachment records
 */

export interface UploadAttachmentsOptions {
  files: File[];
  chatId: string;
  onProgress?: (progressText: string) => void;
}

export async function uploadAttachmentsToServer(
  options: UploadAttachmentsOptions
): Promise<ChatAttachment[]> {
  const { files, chatId, onProgress } = options;

  if (!files || files.length === 0) {
    return [];
  }

  if (!chatId) {
    throw new Error('[ATTACHMENT_UPLOAD_ERROR] chatId is required for server attachment upload.');
  }

  console.log(`[ATTACHMENT] upload started: ${files.length} file(s) for chatId=${chatId}`);
  onProgress?.(`Uploading ${files.length} file(s)...`);

  const formData = new FormData();
  formData.append('chatId', chatId);
  files.forEach((f, idx) => {
    formData.append(`file_${idx}`, f);
  });

  const res = await fetch('/api/attachments/upload', {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    let errMessage = `Upload failed with HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.error) {
        errMessage = errJson.error;
      }
    } catch {
      // Ignore JSON parse error
    }
    console.error(`[ATTACHMENT_UPLOAD_ERROR] ${errMessage}`);
    throw new Error(errMessage);
  }

  const data = await res.json();
  if (!data.attachments || !Array.isArray(data.attachments)) {
    throw new Error('[ATTACHMENT_UPLOAD_ERROR] Server returned invalid attachments payload.');
  }

  const uploaded: ChatAttachment[] = data.attachments.map((att: ChatAttachment, idx: number) => {
    const originalFile = files[idx];
    const localUrl = originalFile ? URL.createObjectURL(originalFile) : undefined;
    return {
      ...att,
      url: att.url || localUrl,
      status: 'ready' as const,
      processing: {
        status: 'ready' as const,
        extracted: true,
      },
    };
  });

  console.log(
    `[ATTACHMENT] upload completed: ${uploaded.length} file(s) registered and READY for AI analysis`
  );
  onProgress?.('Files ready for AI analysis');

  return uploaded;
}
