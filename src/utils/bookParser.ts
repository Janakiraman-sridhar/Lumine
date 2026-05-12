import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import type { Book } from '../types';

// Set PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.9.155/pdf.worker.min.mjs`;

/**
 * Extract cover image directly from EPUB zip file.
 * This avoids blob URL issues by reading the raw image bytes.
 */
async function extractEpubCover(arrayBuffer: ArrayBuffer): Promise<Blob | undefined> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);

    // 1. Parse container.xml to find the OPF path
    const containerXml = await zip.file('META-INF/container.xml')?.async('text');
    if (!containerXml) return undefined;

    const opfPathMatch = containerXml.match(/full-path="([^"]+)"/);
    if (!opfPathMatch) return undefined;
    const opfPath = opfPathMatch[1];
    const opfDir = opfPath.substring(0, opfPath.lastIndexOf('/') + 1);

    // 2. Parse OPF to find cover image
    const opfXml = await zip.file(opfPath)?.async('text');
    if (!opfXml) return undefined;

    let coverHref: string | undefined;

    // Strategy A: Look for <meta name="cover" content="..."/> then find that item
    const coverMetaMatch = opfXml.match(/<meta[^>]+name\s*=\s*"cover"[^>]+content\s*=\s*"([^"]+)"/);
    if (coverMetaMatch) {
      const coverId = coverMetaMatch[1];
      // Find the manifest item with that id
      const itemRegex = new RegExp(`<item[^>]+id\\s*=\\s*"${coverId}"[^>]+href\\s*=\\s*"([^"]+)"`, 'i');
      const itemMatch = opfXml.match(itemRegex);
      if (itemMatch) {
        coverHref = itemMatch[1];
      }
      // Try reversed attribute order too
      if (!coverHref) {
        const itemRegex2 = new RegExp(`<item[^>]+href\\s*=\\s*"([^"]+)"[^>]+id\\s*=\\s*"${coverId}"`, 'i');
        const itemMatch2 = opfXml.match(itemRegex2);
        if (itemMatch2) coverHref = itemMatch2[1];
      }
    }

    // Strategy B: Look for item with properties="cover-image"
    if (!coverHref) {
      const coverPropMatch = opfXml.match(/<item[^>]+properties\s*=\s*"cover-image"[^>]+href\s*=\s*"([^"]+)"/);
      if (coverPropMatch) {
        coverHref = coverPropMatch[1];
      }
      // reversed
      if (!coverHref) {
        const coverPropMatch2 = opfXml.match(/<item[^>]+href\s*=\s*"([^"]+)"[^>]+properties\s*=\s*"cover-image"/);
        if (coverPropMatch2) coverHref = coverPropMatch2[1];
      }
    }

    // Strategy C: Look for any image file with "cover" in the name
    if (!coverHref) {
      const allItems = opfXml.matchAll(/<item[^>]+href\s*=\s*"([^"]+)"[^>]*/g);
      for (const m of allItems) {
        const href = m[1].toLowerCase();
        if (href.includes('cover') && (href.endsWith('.jpg') || href.endsWith('.jpeg') || href.endsWith('.png') || href.endsWith('.gif') || href.endsWith('.webp'))) {
          coverHref = m[1];
          break;
        }
      }
    }

    if (!coverHref) return undefined;

    // Decode URI-encoded paths
    coverHref = decodeURIComponent(coverHref);

    // Resolve the full path relative to OPF directory
    const coverPath = coverHref.startsWith('/') ? coverHref.slice(1) : opfDir + coverHref;

    // Read the image file from the zip
    const imageFile = zip.file(coverPath) || zip.file(coverHref);
    if (!imageFile) return undefined;

    const imageData = await imageFile.async('arraybuffer');

    // Determine MIME type
    const ext = coverHref.split('.').pop()?.toLowerCase() || 'jpeg';
    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
    };
    const mime = mimeMap[ext] || 'image/jpeg';

    return new Blob([imageData], { type: mime });
  } catch (e) {
    console.warn('Could not extract cover from EPUB zip:', e);
    return undefined;
  }
}

/** Parse OPF XML for title, creator, description, language; return spine item count. Used when epub.js fails (e.g. replaceCss on undefined). */
async function parseEpubMetadataFromZip(arrayBuffer: ArrayBuffer): Promise<{
  title?: string;
  creator?: string;
  description?: string;
  publisher?: string;
  language?: string;
  spineCount: number;
}> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const containerXml = await zip.file('META-INF/container.xml')?.async('text');
  if (!containerXml) return { spineCount: 0 };
  const opfPathMatch = containerXml.match(/full-path="([^"]+)"/);
  if (!opfPathMatch) return { spineCount: 0 };
  const opfXml = await zip.file(opfPathMatch[1])?.async('text');
  if (!opfXml) return { spineCount: 0 };

  const titleMatch = opfXml.match(/<dc:title[^>]*>([^<]+)</);
  const creatorMatch = opfXml.match(/<dc:creator[^>]*>([^<]+)</);
  const descMatch = opfXml.match(/<dc:description[^>]*>([^<]+)</);
  const publisherMatch = opfXml.match(/<dc:publisher[^>]*>([^<]+)</);
  const langMatch = opfXml.match(/<dc:language[^>]*>([^<]+)</);
  const spineItemRefs = opfXml.match(/<itemref[^/]+/g);

  return {
    title: titleMatch?.[1]?.trim(),
    creator: creatorMatch?.[1]?.trim(),
    description: descMatch?.[1]?.trim(),
    publisher: publisherMatch?.[1]?.trim(),
    language: langMatch?.[1]?.trim(),
    spineCount: spineItemRefs?.length ?? 0,
  };
}

export async function parseEpub(file: File): Promise<Partial<Book>> {
  const arrayBuffer = await file.arrayBuffer();

  // Parse metadata and spine from the EPUB zip (OPF). We do not use epub.js here
  // because it can throw (e.g. replaceCss on undefined) during book.ready or metadata access.
  const { title, creator, description, publisher, language, spineCount } =
    await parseEpubMetadataFromZip(arrayBuffer);
  const estimatedPages = spineCount > 0 ? spineCount * 10 : undefined;

  let coverBlob: Blob | undefined;
  let coverUrl: string | undefined;
  coverBlob = await extractEpubCover(arrayBuffer);
  if (coverBlob) coverUrl = URL.createObjectURL(coverBlob);

  return {
    title: title || file.name.replace(/\.epub$/i, ''),
    author: creator || 'Unknown Author',
    description: description || undefined,
    publisher: publisher || undefined,
    language: language || undefined,
    coverBlob,
    coverUrl,
    fileType: 'epub',
    fileBlob: new Blob([arrayBuffer], { type: 'application/epub+zip' }),
    fileSize: file.size,
    totalPages: estimatedPages,
  };
}

export async function parsePdf(file: File): Promise<Partial<Book>> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  const metadata = await pdf.getMetadata();
  const info = metadata?.info as any;

  let coverBlob: Blob | undefined;
  let coverUrl: string | undefined;

  // Render first page as cover
  try {
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: context,
      viewport,
    }).promise;

    coverBlob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.85);
    });
    coverUrl = URL.createObjectURL(coverBlob);
  } catch (e) {
    console.warn('Could not render PDF cover:', e);
  }

  return {
    title: info?.Title || file.name.replace(/\.pdf$/i, ''),
    author: info?.Author || 'Unknown Author',
    description: info?.Subject || undefined,
    publisher: info?.Producer || undefined,
    coverBlob,
    coverUrl,
    fileType: 'pdf',
    fileBlob: new Blob([arrayBuffer], { type: 'application/pdf' }),
    fileSize: file.size,
    totalPages: pdf.numPages,
  };
}

export async function parseBook(file: File): Promise<Partial<Book>> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'epub') {
    return parseEpub(file);
  } else if (ext === 'pdf') {
    return parsePdf(file);
  }
  throw new Error('Unsupported file type. Please upload an EPUB or PDF file.');
}
