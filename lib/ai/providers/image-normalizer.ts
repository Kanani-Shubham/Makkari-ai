export interface NormalizedImage {
  index: number;
  data?: string; // Base64 data without data:image/xxx;base64, prefix
  url?: string;  // Public or signed URL
  mimeType: string;
  altText?: string;
  width?: number;
  height?: number;
}

export class ImageNormalizer {
  /**
   * Normalizes images returned in OpenRouter chunk (`images[]` or message payload)
   */
  public static fromOpenRouter(
    images: Array<{
      type?: string;
      image_url?: { url?: string; detail?: string } | string;
      url?: string;
      data?: string;
      b64_json?: string;
      mime_type?: string;
    }>,
    prompt?: string
  ): NormalizedImage[] {
    if (!Array.isArray(images) || images.length === 0) return [];

    return images.map((img, idx) => {
      let rawUrl = '';
      if (typeof img === 'string') {
        rawUrl = img;
      } else if (typeof img.image_url === 'string') {
        rawUrl = img.image_url;
      } else if (img.image_url?.url) {
        rawUrl = img.image_url.url;
      } else if (img.url) {
        rawUrl = img.url;
      }

      const b64 = img.b64_json || img.data;

      if (b64) {
        return {
          index: idx,
          data: b64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
          mimeType: img.mime_type || 'image/png',
          altText: prompt || 'Generated image',
        };
      }

      if (rawUrl) {
        return this.normalizeUrlOrData(rawUrl, idx, prompt);
      }

      return {
        index: idx,
        mimeType: 'image/png',
        altText: prompt || 'Generated image',
      };
    });
  }

  /**
   * Normalizes images returned from Google Gemini parts (inlineData / fileData)
   */
  public static fromGeminiParts(
    parts: Array<{
      inlineData?: { mimeType?: string; data?: string };
      inline_data?: { mime_type?: string; data?: string };
      fileData?: { mimeType?: string; fileUri?: string };
      text?: string;
    }>,
    prompt?: string
  ): NormalizedImage[] {
    if (!Array.isArray(parts) || parts.length === 0) return [];

    const results: NormalizedImage[] = [];

    parts.forEach((part) => {
      const inline = part.inlineData || part.inline_data;
      if (inline && inline.data) {
        const inlineObj = inline as Record<string, string | undefined>;
        const mimeType = inlineObj.mimeType || inlineObj.mime_type || 'image/png';
        if (mimeType.startsWith('image/')) {
          results.push({
            index: results.length,
            data: inline.data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
            mimeType,
            altText: prompt || 'Generated image',
          });
        }
      }

      if (part.fileData && part.fileData.fileUri) {
        results.push({
          index: results.length,
          url: part.fileData.fileUri,
          mimeType: part.fileData.mimeType || 'image/png',
          altText: prompt || 'Generated image',
        });
      }
    });

    return results;
  }

  /**
   * Normalizes a URL string or data URL
   */
  public static normalizeUrlOrData(
    raw: string,
    index: number = 0,
    altText?: string
  ): NormalizedImage {
    if (raw.startsWith('data:image/')) {
      const match = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        return {
          index,
          mimeType: match[1],
          data: match[2],
          altText: altText || 'Generated image',
        };
      }
    }

    // Determine extension/mimeType from URL if possible
    let mimeType = 'image/png';
    if (/\.jpe?g($|\?)/i.test(raw)) mimeType = 'image/jpeg';
    else if (/\.webp($|\?)/i.test(raw)) mimeType = 'image/webp';
    else if (/\.gif($|\?)/i.test(raw)) mimeType = 'image/gif';

    return {
      index,
      url: raw,
      mimeType,
      altText: altText || 'Generated image',
    };
  }

  /**
   * Extracts embedded images from Markdown text (e.g. ![alt](data:image/...) or ![alt](https://...))
   */
  public static fromMarkdown(markdown: string, prompt?: string): NormalizedImage[] {
    if (!markdown) return [];
    const results: NormalizedImage[] = [];
    const mdImageRegex = /!\[(.*?)\]\((data:image\/[^)]+|https?:\/\/[^)]+)\)/g;
    let match: RegExpExecArray | null;

    while ((match = mdImageRegex.exec(markdown)) !== null) {
      const alt = match[1] || prompt || 'Generated image';
      const src = match[2];
      results.push(this.normalizeUrlOrData(src, results.length, alt));
    }

    return results;
  }
}
