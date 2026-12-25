/**
 * 100% OFFLINE PDF EXTRACTION & CHUNKING SERVICE
 * Strictly local: uses Mozilla pdfjs-dist (legacy Node build) to extract page-by-page text
 * directly on the local machine. NEVER sends any PDF bytes or text to any online API.
 */
import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { UPLOADS_ROOT } from '../db/database.ts';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  wordCount: number;
}

export interface PdfChunkInput {
  pageNumber: number;
  chunkIndex: number;
  content: string;
  wordCount: number;
}

export interface ExtractedPdfResult {
  pageCount: number;
  wordCount: number;
  fullText: string;
  pages: ExtractedPage[];
  chunks: PdfChunkInput[];
}

export function isPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  const header = buffer.subarray(0, 8).toString('ascii');
  return header.includes('%PDF-');
}

export function resolveSafeUserUploadPath(userId: string, filename: string): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  const userDir = path.resolve(UPLOADS_ROOT, safeUserId);
  if (!userDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Invalid upload directory boundary');
  }
  if (!fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true });
  }
  const target = path.resolve(userDir, safeName);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Invalid file path boundary');
  }
  return target;
}

export function deleteLocalPdfFile(filePath: string): void {
  try {
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Non-fatal cleanup
  }
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfLocally(buffer: Buffer): Promise<ExtractedPdfResult> {
  if (!isPdfBuffer(buffer)) {
    throw new Error('INVALID_PDF_FORMAT');
  }

  // Dynamically import Mozilla pdfjs-dist legacy Node build (100% local, offline)
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const uint8 = new Uint8Array(buffer);

  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdfDoc;
  try {
    pdfDoc = await loadingTask.promise;
  } catch {
    throw new Error('CORRUPT_OR_ENCRYPTED_PDF');
  }

  const pageCount = pdfDoc.numPages;
  if (pageCount === 0) {
    throw new Error('EMPTY_PDF');
  }

  const pages: ExtractedPage[] = [];
  let totalWords = 0;

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfDoc.getPage(p);
    const textContent = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const transform = item.transform;
      const y = Array.isArray(transform) ? Math.round(transform[5]) : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        if (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
          currentLine += ' ' + str;
        } else {
          currentLine += str;
        }
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const pageText = cleanExtractedText(lines.join('\n'));
    const words = pageText ? pageText.split(/\s+/).filter(Boolean).length : 0;
    totalWords += words;
    pages.push({
      pageNumber: p,
      text: pageText,
      wordCount: words,
    });
  }

  await pdfDoc.cleanup();

  if (totalWords < 10) {
    throw new Error('EMPTY_TEXT_PDF');
  }

  const fullText = pages
    .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
    .join('\n\n');

  const chunks = createOverlappingChunks(pages, 160, 35);

  return {
    pageCount,
    wordCount: totalWords,
    fullText,
    pages,
    chunks,
  };
}

function createOverlappingChunks(
  pages: ExtractedPage[],
  targetWords: number,
  overlapWords: number
): PdfChunkInput[] {
  const chunks: PdfChunkInput[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    if (!page.text) continue;
    const words = page.text.split(/\s+/).filter(Boolean);
    if (words.length <= targetWords) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalIndex++,
        content: page.text,
        wordCount: words.length,
      });
      continue;
    }

    let start = 0;
    while (start < words.length) {
      const end = Math.min(start + targetWords, words.length);
      const slice = words.slice(start, end).join(' ');
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalIndex++,
        content: slice,
        wordCount: end - start,
      });
      if (end >= words.length) break;
      start = Math.max(0, end - overlapWords);
    }
  }

  return chunks;
}

/**
 * Generates a real, multi-page educational PDF locally in memory using pdf-lib
 * so students can test the entire offline PDF study pipeline immediately if desired.
 */
export async function createSampleStudyPdfBuffer(): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const titleFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const bodyFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const samplePages = [
    {
      heading: 'Chapter 1: Foundations of Distributed Systems & Consensus',
      paragraphs: [
        'A distributed system is a collection of independent computing nodes that communicate over a network and appear to its users as a single coherent system. Modern cloud services, distributed databases, and collaborative web platforms rely on distributed architectures to achieve fault tolerance, horizontal scalability, and low geographic latency.',
        'The CAP Theorem states that a distributed data store can simultaneously provide at most two of three guarantees: Consistency, Availability, and Partition Tolerance. Because network partitions are unavoidable in real-world distributed networks, system architects must choose between strong consistency (CP systems) and high availability with eventual consistency (AP systems) during a partition event.',
        'Consensus protocols enable a cluster of nodes to agree on a single shared value or ordered sequence of operations even when individual machines crash or messages are delayed. Raft is a consensus algorithm designed specifically for understandability by decomposing consensus into three subproblems: leader election, log replication, and safety.',
        'In Raft, every node operates in one of three states: Leader, Follower, or Candidate. Time is divided into logical terms numbered with monotonically increasing integers. If a follower receives no heartbeat from the current leader before its election timeout expires, it transitions to candidate state, increments its term, votes for itself, and requests votes from peers.',
      ],
    },
    {
      heading: 'Chapter 2: Replication, Sharding, and Consistency Models',
      paragraphs: [
        'Data replication stores copies of the same dataset across multiple machines to improve read throughput and survive hardware failures. In single-leader replication, all write operations are routed to a designated primary node, which streams change logs to read replicas synchronously or asynchronously.',
        'Synchronous replication guarantees that a follower has an up-to-date copy before a write is acknowledged, which eliminates data loss upon primary failure at the cost of higher write latency. Asynchronous replication yields faster write responses, but recent committed writes may be lost if the leader crashes before propagating the replication log.',
        'Horizontal partitioning, commonly called sharding, splits a large dataset into smaller independent partitions distributed across separate nodes. Consistent hashing maps both data keys and storage nodes onto a circular hash ring so that adding or removing a node requires relocating only a minimal fraction of keys.',
        'Linearizability is the strongest single-object consistency model: once a write completes, every subsequent read across the entire cluster is guaranteed to observe that write or a newer value. Eventual consistency weakens this guarantee by promising only that if no new writes occur, all replicas will converge to the same state over time.',
      ],
    },
    {
      heading: 'Chapter 3: Fault Tolerance, Observability, and Caching Strategies',
      paragraphs: [
        'A circuit breaker is a resilience pattern that monitors remote service calls and temporarily stops sending requests to a failing dependency once its failure rate crosses a threshold. By failing fast during outages, circuit breakers prevent cascading thread exhaustion across upstream microservices.',
        'Idempotency ensures that executing the same operation multiple times produces the exact same system state as executing it once. Payment processors and message consumers use unique idempotency keys so network retries never create duplicate charges or corrupted ledger records.',
        'Caching accelerates read-heavy workloads by storing frequently accessed records in low-latency memory stores. In a write-through cache, updates are written synchronously to both the cache and the backing database, ensuring cache coherence. In a cache-aside strategy, the application checks the cache first, queries the database on a cache miss, and populates the cache before returning.',
        'Distributed tracing attaches a unique trace identifier to every incoming request and propagates span contexts across service boundaries. By measuring latency across each microservice hop, engineers can quickly pinpoint bottlenecks, tail-latency spikes, and retry storms in production environments.',
      ],
    },
  ];

  for (const pageSpec of samplePages) {
    const page = pdfDoc.addPage([612, 792]);
    const { height } = page.getSize();
    let y = height - 64;

    page.drawText(pageSpec.heading, {
      x: 50,
      y,
      size: 16,
      font: titleFont,
      color: rgb(0.08, 0.14, 0.32),
    });
    y -= 32;

    for (const para of pageSpec.paragraphs) {
      const words = para.split(' ');
      let line = '';
      const maxWidth = 510;

      for (const word of words) {
        const testLine = line ? `${line} ${word}` : word;
        const width = bodyFont.widthOfTextAtSize(testLine, 11);
        if (width > maxWidth) {
          page.drawText(line, {
            x: 50,
            y,
            size: 11,
            font: bodyFont,
            color: rgb(0.15, 0.18, 0.25),
          });
          y -= 16;
          line = word;
        } else {
          line = testLine;
        }
      }
      if (line) {
        page.drawText(line, {
          x: 50,
          y,
          size: 11,
          font: bodyFont,
          color: rgb(0.15, 0.18, 0.25),
        });
        y -= 28;
      }
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
