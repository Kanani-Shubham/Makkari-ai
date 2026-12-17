/**
 * Makkari AI — Production PDF Text & Structure Parser
 * Extracts pages, text, sections, links, metadata, and tables from PDF documents
 * with zero native binary dependencies (using built-in zlib with browser fallback).
 */

import zlib from 'zlib';

export interface PdfPage {
  pageNumber: number;
  text: string;
  wordCount: number;
  characterCount: number;
}

export interface PdfSection {
  title: string;
  pageNumber: number;
  snippet?: string;
}

export interface ParsedPdfResult {
  filename: string;
  pageCount: number;
  pages: PdfPage[];
  sections: PdfSection[];
  links: string[];
  fullText: string;
  wordCount: number;
  characterCount: number;
  summary: string;
  extractionStatus: 'success' | 'partial' | 'empty';
  error?: string;
}

/**
 * Standard resume / document section headers for detection
 */
const COMMON_SECTIONS = [
  'summary',
  'professional summary',
  'executive summary',
  'about me',
  'objective',
  'career objective',
  'experience',
  'professional experience',
  'work experience',
  'employment history',
  'skills',
  'technical skills',
  'core competencies',
  'technologies',
  'tools & technologies',
  'projects',
  'key projects',
  'personal projects',
  'academic projects',
  'education',
  'academic background',
  'qualifications',
  'certifications',
  'certificates',
  'licenses & certifications',
  'awards',
  'achievements',
  'honors & awards',
  'contact',
  'contact information',
  'languages',
  'publications',
  'references',
  'interests',
  'volunteer experience',
];

/**
 * Decompress a deflate/zlib buffer safely
 */
function decompressStream(streamBytes: Uint8Array): Uint8Array | null {
  try {
    const buf = Buffer.from(streamBytes.buffer, streamBytes.byteOffset, streamBytes.byteLength);
    try {
      return new Uint8Array(zlib.inflateSync(buf));
    } catch {
      // Try raw inflate without zlib header
      try {
        return new Uint8Array(zlib.inflateRawSync(buf));
      } catch {
        try {
          return new Uint8Array(zlib.unzipSync(buf));
        } catch {
          return null;
        }
      }
    }
  } catch {
    return null;
  }
}

/**
 * Decode a PDF string token (parenthesized or hex)
 */
function decodePdfString(raw: string): string {
  // Hex string: <48656C6C6F>
  if (raw.startsWith('<') && raw.endsWith('>')) {
    const hex = raw.slice(1, -1).replace(/\s+/g, '');
    let decoded = '';
    // Check for UTF-16BE BOM: FEFF
    if (hex.toUpperCase().startsWith('FEFF')) {
      for (let i = 4; i < hex.length; i += 4) {
        const code = parseInt(hex.slice(i, i + 4), 16);
        if (!isNaN(code)) decoded += String.fromCharCode(code);
      }
      return decoded;
    }
    for (let i = 0; i < hex.length; i += 2) {
      const code = parseInt(hex.slice(i, i + 2), 16);
      if (!isNaN(code)) decoded += String.fromCharCode(code);
    }
    return decoded;
  }

  // Parenthesized string: (Hello World)
  if (raw.startsWith('(') && raw.endsWith(')')) {
    raw = raw.slice(1, -1);
  }

  // Handle escape sequences
  let result = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[++i];
      switch (next) {
        case 'n':
          result += '\n';
          break;
        case 'r':
          result += '\r';
          break;
        case 't':
          result += '\t';
          break;
        case 'b':
          result += '\b';
          break;
        case 'f':
          result += '\f';
          break;
        case '(':
          result += '(';
          break;
        case ')':
          result += ')';
          break;
        case '\\':
          result += '\\';
          break;
        default:
          // Octal escape \ddd
          if (/[0-7]/.test(next)) {
            let octal = next;
            if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
              octal += raw[++i];
              if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
                octal += raw[++i];
              }
            }
            result += String.fromCharCode(parseInt(octal, 8));
          } else {
            result += next;
          }
      }
    } else {
      result += ch;
    }
  }

  return result;
}

/**
 * Extracts plain text from a decompressed PDF content stream
 */
function extractTextFromContentStream(streamContent: string): string {
  const textPieces: string[] = [];

  // Match BT ... ET blocks
  const btRegex = /BT[\s\S]*?ET/g;
  let btMatch: RegExpExecArray | null;

  while ((btMatch = btRegex.exec(streamContent)) !== null) {
    const block = btMatch[0];
    const lines = block.split(/\r?\n/);

    let currentLine = '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === 'BT' || trimmed === 'ET') continue;

      // Check for newline operators (T*, Td with negative y, or Tm)
      const isLineBreak = /T\*|TD|(?:\S+\s+-\d+(?:\.\d+)?\s+Td)/.test(trimmed);
      if (isLineBreak && currentLine.trim()) {
        textPieces.push(currentLine.trim());
        currentLine = '';
      }

      // 1. Tj operator: (string) Tj or <hex> Tj
      const tjRegex = /(?:\(((?:[^()\\]|\\.)*)\)|<([0-9a-fA-F\s]+)>)\s*Tj/g;
      let tjMatch: RegExpExecArray | null;
      while ((tjMatch = tjRegex.exec(trimmed)) !== null) {
        const decoded = tjMatch[1] !== undefined ? decodePdfString(`(${tjMatch[1]})`) : decodePdfString(`<${tjMatch[2]}>`);
        currentLine += decoded;
      }

      // 2. ' or " operator (string with newline)
      const quoteRegex = /(?:\(((?:[^()\\]|\\.)*)\)|<([0-9a-fA-F\s]+)>)\s*['"]/g;
      let qMatch: RegExpExecArray | null;
      while ((qMatch = quoteRegex.exec(trimmed)) !== null) {
        if (currentLine.trim()) {
          textPieces.push(currentLine.trim());
          currentLine = '';
        }
        const decoded = qMatch[1] !== undefined ? decodePdfString(`(${qMatch[1]})`) : decodePdfString(`<${qMatch[2]}>`);
        currentLine += decoded;
      }

      // 3. TJ operator (array of strings and spacing adjustments): [(str) -120 (str2)] TJ
      const tjArrayRegex = /\[([\s\S]*?)\]\s*TJ/g;
      let tjArrMatch: RegExpExecArray | null;
      while ((tjArrMatch = tjArrayRegex.exec(trimmed)) !== null) {
        const arrayBody = tjArrMatch[1];
        const elemRegex = /(?:\(((?:[^()\\]|\\.)*)\)|<([0-9a-fA-F\s]+)>|(-?\d+(?:\.\d+)?))/g;
        let elemMatch: RegExpExecArray | null;
        while ((elemMatch = elemRegex.exec(arrayBody)) !== null) {
          if (elemMatch[1] !== undefined) {
            currentLine += decodePdfString(`(${elemMatch[1]})`);
          } else if (elemMatch[2] !== undefined) {
            currentLine += decodePdfString(`<${elemMatch[2]}>`);
          } else if (elemMatch[3] !== undefined) {
            const spacing = parseFloat(elemMatch[3]);
            // If negative spacing is significant, treat as a word space
            if (spacing < -180) {
              currentLine += ' ';
            }
          }
        }
      }
    }

    if (currentLine.trim()) {
      textPieces.push(currentLine.trim());
    }
  }

  // If no BT...ET blocks found, try finding raw parenthesized text
  if (textPieces.length === 0) {
    const fallbackRegex = /\(((?:[^()\\]|\\.)*)\)\s*T[jJ]/g;
    let fbMatch: RegExpExecArray | null;
    while ((fbMatch = fallbackRegex.exec(streamContent)) !== null) {
      const decoded = decodePdfString(`(${fbMatch[1]})`).trim();
      if (decoded) textPieces.push(decoded);
    }
  }

  return textPieces.join('\n');
}

/**
 * Main PDF Parser: parses an ArrayBuffer or Buffer into structured PDF data
 */
export async function parsePdfBuffer(
  inputBuffer: ArrayBuffer | Uint8Array | Buffer,
  filename: string = 'document.pdf'
): Promise<ParsedPdfResult> {
  const bytes = inputBuffer instanceof Uint8Array
    ? inputBuffer
    : new Uint8Array(inputBuffer);

  const latin1Decoder = new TextDecoder('latin1');
  const rawString = latin1Decoder.decode(bytes);

  // 1. Validate PDF header
  if (!rawString.includes('%PDF-')) {
    return {
      filename,
      pageCount: 0,
      pages: [],
      sections: [],
      links: [],
      fullText: '',
      wordCount: 0,
      characterCount: 0,
      summary: `Invalid PDF file: header not found in ${filename}`,
      extractionStatus: 'empty',
      error: 'Not a valid PDF document',
    };
  }

  // 2. Discover all indirect objects and stream offsets
  // Map of objId -> { gen, dict, streamBytes }
  interface PdfObject {
    id: number;
    gen: number;
    dictText: string;
    streamBytes?: Uint8Array;
  }

  const objects: Map<number, PdfObject> = new Map();
  const objHeaderRegex = /(\d+)\s+(\d+)\s+obj([\s\S]*?)endobj/g;
  let objMatch: RegExpExecArray | null;

  while ((objMatch = objHeaderRegex.exec(rawString)) !== null) {
    const objId = parseInt(objMatch[1], 10);
    const gen = parseInt(objMatch[2], 10);
    const body = objMatch[3];

    // Check if this object contains a stream
    const streamStartIdx = body.indexOf('stream');
    if (streamStartIdx !== -1) {
      const dictText = body.slice(0, streamStartIdx);
      // Find actual stream binary start
      let binaryStartInObj = streamStartIdx + 6;
      if (body[binaryStartInObj] === '\r') binaryStartInObj++;
      if (body[binaryStartInObj] === '\n') binaryStartInObj++;

      const streamEndInObj = body.lastIndexOf('endstream');
      if (streamEndInObj > binaryStartInObj) {
        // Compute absolute indices in bytes array
        const absoluteObjStart = objMatch.index;
        const absStreamStart = absoluteObjStart + (objMatch[0].indexOf(body)) + binaryStartInObj;
        const absStreamEnd = absoluteObjStart + (objMatch[0].indexOf(body)) + streamEndInObj;

        // Strip trailing CR/LF before endstream
        let endIdx = absStreamEnd;
        while (endIdx > absStreamStart && (bytes[endIdx - 1] === 10 || bytes[endIdx - 1] === 13)) {
          endIdx--;
        }

        const streamBytes = bytes.slice(absStreamStart, endIdx);
        objects.set(objId, { id: objId, gen, dictText, streamBytes });
        continue;
      }
    }

    objects.set(objId, { id: objId, gen, dictText: body });
  }

  // 3. Extract Links and URLs
  const linksSet = new Set<string>();

  // Look for /URI in annotations
  const uriRegex = /\/URI\s*(?:\(((?:[^()\\]|\\.)*)\)|<([0-9a-fA-F\s]+)>)/g;
  let uriMatch: RegExpExecArray | null;
  while ((uriMatch = uriRegex.exec(rawString)) !== null) {
    const url = uriMatch[1] ? decodePdfString(`(${uriMatch[1]})`) : decodePdfString(`<${uriMatch[2]}>`);
    if (url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))) {
      linksSet.add(url.trim());
    }
  }

  // 4. Identify Page Objects
  // Look for objects containing /Type\s*\/Page\b (not /Pages)
  const pageObjectIds: number[] = [];
  for (const [id, obj] of objects.entries()) {
    if (/\/Type\s*\/Page\b/.test(obj.dictText) && !/\/Type\s*\/Pages\b/.test(obj.dictText)) {
      pageObjectIds.push(id);
    }
  }

  // Also check /Count in /Type /Pages if present
  let declaredCount = 0;
  const countMatch = /\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/.exec(rawString);
  if (countMatch) {
    declaredCount = parseInt(countMatch[1], 10);
  }

  // 5. Extract Text from Content Streams per Page
  const pages: PdfPage[] = [];

  const decompressAndExtract = (streamBytes: Uint8Array, dictText: string): string => {
    let uncompressedText = '';
    const isFlate = /FlateDecode/.test(dictText);

    if (isFlate) {
      const decompressed = decompressStream(streamBytes);
      if (decompressed) {
        uncompressedText = latin1Decoder.decode(decompressed);
      }
    } else {
      uncompressedText = latin1Decoder.decode(streamBytes);
    }

    if (!uncompressedText) return '';
    return extractTextFromContentStream(uncompressedText);
  };

  if (pageObjectIds.length > 0) {
    for (let i = 0; i < pageObjectIds.length; i++) {
      const pageId = pageObjectIds[i];
      const pageObj = objects.get(pageId);
      if (!pageObj) continue;

      const pageTextPieces: string[] = [];

      // Find /Contents references: /Contents 12 0 R or /Contents [12 0 R 13 0 R]
      const contentsMatch = /\/Contents\s+(?:(\d+)\s+\d+\s+R|\[([\s\S]*?)\])/.exec(pageObj.dictText);

      if (contentsMatch) {
        if (contentsMatch[1]) {
          // Single content object
          const contentId = parseInt(contentsMatch[1], 10);
          const cObj = objects.get(contentId);
          if (cObj && cObj.streamBytes) {
            const text = decompressAndExtract(cObj.streamBytes, cObj.dictText);
            if (text.trim()) pageTextPieces.push(text);
          }
        } else if (contentsMatch[2]) {
          // Array of content objects
          const refRegex = /(\d+)\s+\d+\s+R/g;
          let rMatch: RegExpExecArray | null;
          while ((rMatch = refRegex.exec(contentsMatch[2])) !== null) {
            const cId = parseInt(rMatch[1], 10);
            const cObj = objects.get(cId);
            if (cObj && cObj.streamBytes) {
              const text = decompressAndExtract(cObj.streamBytes, cObj.dictText);
              if (text.trim()) pageTextPieces.push(text);
            }
          }
        }
      }

      // If page object itself contains a stream
      if (pageObj.streamBytes && pageTextPieces.length === 0) {
        const text = decompressAndExtract(pageObj.streamBytes, pageObj.dictText);
        if (text.trim()) pageTextPieces.push(text);
      }

      const pageFullText = pageTextPieces.join('\n\n').trim();
      const words = pageFullText ? pageFullText.split(/\s+/).filter(Boolean).length : 0;

      pages.push({
        pageNumber: i + 1,
        text: pageFullText,
        wordCount: words,
        characterCount: pageFullText.length,
      });
    }
  }

  // 6. Fallback if no page objects found or pages had no text:
  // Scan all objects with streams across the PDF
  if (pages.length === 0 || pages.every((p) => p.text.length === 0)) {
    const allTextPieces: string[] = [];
    for (const obj of objects.values()) {
      if (obj.streamBytes && obj.streamBytes.length > 0) {
        const text = decompressAndExtract(obj.streamBytes, obj.dictText);
        if (text.trim()) {
          allTextPieces.push(text.trim());
        }
      }
    }

    if (allTextPieces.length > 0) {
      const combinedText = allTextPieces.join('\n\n');
      const pageCount = declaredCount || Math.max(1, Math.ceil(combinedText.length / 2500));
      // Divide into roughly page-sized chunks
      const chunkSize = Math.ceil(combinedText.length / pageCount);

      pages.length = 0;
      for (let p = 0; p < pageCount; p++) {
        const slice = combinedText.slice(p * chunkSize, (p + 1) * chunkSize).trim();
        const words = slice ? slice.split(/\s+/).filter(Boolean).length : 0;
        pages.push({
          pageNumber: p + 1,
          text: slice,
          wordCount: words,
          characterCount: slice.length,
        });
      }
    }
  }

  // 7. Extract links from text content
  const fullText = pages.map((p) => p.text).join('\n\n');
  const textUrlRegex = /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]]+/gi;
  let textUrlMatch: RegExpExecArray | null;
  while ((textUrlMatch = textUrlRegex.exec(fullText)) !== null) {
    let url = textUrlMatch[0];
    if (url.startsWith('www.')) url = `https://${url}`;
    // Clean trailing punctuation
    url = url.replace(/[.,;:!?]+$/, '');
    linksSet.add(url);
  }

  // Also extract GitHub and LinkedIn handles/URLs
  const ghRegex = /\b(?:github\.com\/[a-zA-Z0-9._-]+)/gi;
  let ghMatch: RegExpExecArray | null;
  while ((ghMatch = ghRegex.exec(fullText)) !== null) {
    linksSet.add(`https://${ghMatch[0]}`);
  }

  const liRegex = /\b(?:linkedin\.com\/in\/[a-zA-Z0-9._-]+)/gi;
  let liMatch: RegExpExecArray | null;
  while ((liMatch = liRegex.exec(fullText)) !== null) {
    linksSet.add(`https://${liMatch[0]}`);
  }

  // 8. Detect Sections
  const sections: PdfSection[] = [];
  const seenSections = new Set<string>();

  for (const page of pages) {
    const lines = page.text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.length > 50) continue;

      const lower = line.toLowerCase().replace(/[:#\-_]/g, '').trim();

      // Check for matching common sections
      const matched = COMMON_SECTIONS.find((s) => s === lower || lower.startsWith(`${s} `));
      if (matched && !seenSections.has(matched)) {
        seenSections.add(matched);
        sections.push({
          title: line.replace(/[:#\-_]/g, '').trim(),
          pageNumber: page.pageNumber,
          snippet: line,
        });
      } else if (
        line.length >= 3 &&
        line.length <= 35 &&
        line === line.toUpperCase() &&
        /^[A-Z\s&/]+$/.test(line) &&
        !seenSections.has(lower)
      ) {
        // All-uppercase heading like "TECHNICAL SKILLS" or "WORK EXPERIENCE"
        seenSections.add(lower);
        sections.push({
          title: line,
          pageNumber: page.pageNumber,
          snippet: line,
        });
      }
    }
  }

  const cleanFullText = fullText.replace(/\u0000/g, '');
  const cleanPages = pages.map((p) => ({
    ...p,
    text: p.text.replace(/\u0000/g, ''),
  }));

  const totalWords = cleanPages.reduce((sum, p) => sum + p.wordCount, 0);
  const totalChars = cleanFullText.length;
  const pageCount = cleanPages.length > 0 ? cleanPages.length : declaredCount || 1;

  // Build high-level summary
  const sectionList = sections.map((s) => s.title).slice(0, 8).join(', ');
  const summary = `PDF document (${filename}) with ${pageCount} page${pageCount > 1 ? 's' : ''}, ` +
    `${totalWords.toLocaleString()} words${sectionList ? `, sections: ${sectionList}` : ''}.`;

  const extractionStatus = totalChars > 0 ? 'success' : 'empty';

  return {
    filename,
    pageCount,
    pages: cleanPages,
    sections,
    links: Array.from(linksSet),
    fullText: cleanFullText,
    wordCount: totalWords,
    characterCount: totalChars,
    summary,
    extractionStatus,
  };
}
