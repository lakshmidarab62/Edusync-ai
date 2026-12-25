/**
 * 100% IN-BROWSER OFFLINE PDF EXTRACTOR
 * Uses Mozilla PDF.js (pdfjs-dist) with a locally bundled worker precached by the PWA Service Worker.
 * Runs completely inside the student's browser — works even with Wi-Fi / Internet completely disconnected.
 * Student PDFs NEVER leave the device or get sent to online AI APIs.
 */
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface BrowserExtractedPage {
  pageNumber: number;
  text: string;
  wordCount: number;
}

export interface BrowserPdfChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
  wordCount: number;
}

export interface BrowserExtractedPdfResult {
  pageCount: number;
  wordCount: number;
  fullText: string;
  pages: BrowserExtractedPage[];
  chunks: BrowserPdfChunk[];
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\u0000/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countWords(text: string): number {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  return tokens.length;
}

export function buildPdfChunks(pages: BrowserExtractedPage[]): BrowserPdfChunk[] {
  const chunks: BrowserPdfChunk[] = [];
  let globalIdx = 0;
  const maxWordsPerChunk = 180;
  const overlapWords = 35;

  for (const page of pages) {
    if (!page.text.trim()) continue;
    const words = page.text.split(/\s+/).filter(Boolean);
    if (words.length <= maxWordsPerChunk) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalIdx++,
        content: words.join(' '),
        wordCount: words.length,
      });
      continue;
    }

    let start = 0;
    while (start < words.length) {
      const slice = words.slice(start, start + maxWordsPerChunk);
      if (slice.length > 0) {
        chunks.push({
          pageNumber: page.pageNumber,
          chunkIndex: globalIdx++,
          content: slice.join(' '),
          wordCount: slice.length,
        });
      }
      if (start + maxWordsPerChunk >= words.length) break;
      start += maxWordsPerChunk - overlapWords;
    }
  }

  return chunks;
}

function findPdfMagicOffset(bytes: Uint8Array): number {
  if (bytes.length < 5) return -1;
  const checkLen = Math.min(bytes.length, 1024);
  let header = '';
  for (let i = 0; i < checkLen; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.indexOf('%PDF-');
}

function getErrorInfo(err: unknown): { name: string; message: string } {
  if (err && typeof err === 'object') {
    const record = err as { name?: unknown; message?: unknown };
    return {
      name: typeof record.name === 'string' ? record.name : '',
      message: typeof record.message === 'string' ? record.message : String(err),
    };
  }
  return { name: '', message: String(err) };
}

function isDefinitePdfContentError(name: string, message: string): boolean {
  const lowerMsg = message.toLowerCase();
  return (
    name === 'PasswordException' ||
    name === 'InvalidPDFException' ||
    name === 'MissingPDFException' ||
    lowerMsg.includes('password') ||
    lowerMsg.includes('invalid pdf structure')
  );
}

async function openPdfWithFallback(rawBytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  const baseOptions = {
    useSystemFonts: true,
    disableFontFace: true,
    stopAtErrors: false,
  };

  try {
    // Always pass a copy so a worker transfer cannot detach rawBytes before a fallback retry
    const loadingTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      ...baseOptions,
    });
    return await loadingTask.promise;
  } catch (firstErr) {
    const { name, message } = getErrorInfo(firstErr);
    if (isDefinitePdfContentError(name, message)) {
      throw firstErr;
    }

    // Fallback: load the exact same legacy worker module on the main thread
    // (handles strict CSP / sandboxed iframe / blocked Web Worker environments).
    console.warn('PDF.js Web Worker failed; retrying in-thread with legacy worker:', firstErr);
    const workerModule = (await import(/* @vite-ignore */ pdfWorkerUrl)) as {
      WorkerMessageHandler?: unknown;
    };
    if (workerModule?.WorkerMessageHandler) {
      (globalThis as Record<string, unknown>).pdfjsWorker = workerModule;
    }

    const retryTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      ...baseOptions,
    });
    return await retryTask.promise;
  }
}

export async function extractPdfInBrowser(file: File): Promise<BrowserExtractedPdfResult> {
  const arrayBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(arrayBuffer);

  const headerOffset = findPdfMagicOffset(rawBytes);
  if (headerOffset === -1) {
    throw new Error('INVALID_PDF_FORMAT');
  }

  const pdfBytes = headerOffset > 0 ? rawBytes.subarray(headerOffset) : rawBytes;

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    pdfDoc = await openPdfWithFallback(pdfBytes);
  } catch (err) {
    const { name, message } = getErrorInfo(err);
    const lowerMsg = message.toLowerCase();
    console.error('In-browser PDF extraction failed:', err);

    if (name === 'PasswordException' || lowerMsg.includes('password')) {
      throw new Error('PASSWORD_PROTECTED_PDF');
    }
    if (name === 'InvalidPDFException' || lowerMsg.includes('invalid pdf structure')) {
      throw new Error('CORRUPT_OR_ENCRYPTED_PDF');
    }
    throw new Error(`PDF_PARSE_ERROR:${message.slice(0, 180) || 'Unexpected PDF reader error.'}`);
  }

  if (!pdfDoc || pdfDoc.numPages === 0) {
    throw new Error('EMPTY_PDF');
  }

  const pages: BrowserExtractedPage[] = [];
  let totalWords = 0;

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();

      let lastY: number | null = null;
      const parts: string[] = [];

      for (const item of textContent.items) {
        if ('str' in item) {
          const currentY = Array.isArray(item.transform) ? item.transform[5] : null;
          if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 6) {
            parts.push('\n');
          } else if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
            parts.push(' ');
          }
          parts.push(item.str);
          if (currentY !== null) {
            lastY = currentY;
          }
        }
      }

      const cleaned = normalizeWhitespace(parts.join(''));
      const wc = countWords(cleaned);
      totalWords += wc;

      pages.push({
        pageNumber: pageNum,
        text: cleaned,
        wordCount: wc,
      });
    }
  } finally {
    await pdfDoc.cleanup();
  }

  const fullText = pages
    .map((p) => p.text)
    .filter(Boolean)
    .join('\n\n');

  if (totalWords < 5 || fullText.trim().length < 20) {
    throw new Error('EMPTY_TEXT_PDF');
  }

  const chunks = buildPdfChunks(pages);

  return {
    pageCount: pages.length,
    wordCount: totalWords,
    fullText,
    pages,
    chunks,
  };
}

/**
 * Built-in rich 3-page academic study guide for instant 100% offline testing (zero internet required).
 */
export function createSampleStudyPdfData(): BrowserExtractedPdfResult {
  const sampleTexts = [
    `Chapter 1: Foundations of Distributed Systems & Consensus

A distributed system is a collection of independent computing nodes that communicate over a network and appear to its users as a single coherent system. Modern cloud services, distributed databases, and collaborative web platforms rely on distributed architectures to achieve fault tolerance, horizontal scalability, and low geographic latency.

The CAP Theorem states that a distributed data store can simultaneously provide at most two of three guarantees: Consistency, Availability, and Partition Tolerance. Because network partitions are unavoidable in real-world distributed networks, system architects must choose between strong consistency (CP systems) and high availability with eventual consistency (AP systems) during a partition event.

Consensus protocols enable a cluster of nodes to agree on a single shared value or ordered sequence of operations even when individual machines crash or messages are delayed. Raft is a consensus algorithm designed specifically for understandability by decomposing consensus into three subproblems: leader election, log replication, and safety.

In Raft, every node operates in one of three states: Leader, Follower, or Candidate. Time is divided into logical terms numbered with monotonically increasing integers. If a follower receives no heartbeat from the current leader before its election timeout expires, it transitions to candidate state, increments its term, votes for itself, and requests votes from peers.`,

    `Chapter 2: Replication, Sharding, and Fault Tolerance

Replication maintains identical copies of data across multiple geographically distributed nodes to increase read throughput and survive hardware failures. Leader-follower replication routes all writes through a single leader node, which streams an ordered write-ahead log (WAL) to follower replicas.

Synchronous replication guarantees that a follower has durable copies of every committed write before acknowledging the client, preventing data loss during leader failover at the cost of higher write latency. Asynchronous replication returns immediately after the leader writes locally, delivering lower latency while risking recent write loss if the leader crashes.

Horizontal partitioning, commonly known as sharding, splits a large dataset across multiple independent database shards so that storage and query load scale linearly with cluster size. Consistent hashing maps both keys and storage nodes onto a logical hash ring, ensuring that adding or removing a node requires relocating only a small fraction of keys.

Quorum consensus uses three parameters: N total replicas, W write acknowledgments, and R read responses. Whenever W + R > N, every quorum read is guaranteed to overlap with at least one node holding the most recent write, enforcing strong read-after-write consistency.`,

    `Chapter 3: Vector Clocks, Idempotency, and Observability

Physical clocks across distributed servers drift due to quartz crystal variations and unpredictable NTP network delays. Therefore, distributed systems cannot rely solely on wall-clock timestamps to establish causal ordering of events.

Lamport Timestamps assign a monotonically increasing logical counter to every event such that if event A causally precedes event B, then timestamp(A) < timestamp(B). Vector Clocks extend this concept by maintaining an array of counters—one per node—allowing systems to detect both causal precedence and true concurrent conflicts.

Idempotency is the property of an operation whereby applying it multiple times produces the exact same system state as applying it once. Payment processors and message queues enforce idempotency using unique client-generated idempotency keys so that network retries never trigger duplicate charges.

Distributed Tracing follows a single user request across microservice boundaries by propagating a shared Trace ID and creating hierarchical Span records. Combined with structured metrics and centralized logs, tracing enables engineers to pinpoint tail-latency bottlenecks (such as p99 latency spikes) in production systems.`,
  ];

  const pages: BrowserExtractedPage[] = sampleTexts.map((text, idx) => {
    const cleaned = normalizeWhitespace(text);
    return {
      pageNumber: idx + 1,
      text: cleaned,
      wordCount: countWords(cleaned),
    };
  });

  const fullText = pages.map((p) => p.text).join('\n\n');
  const wordCount = pages.reduce((sum, p) => sum + p.wordCount, 0);
  const chunks = buildPdfChunks(pages);

  return {
    pageCount: pages.length,
    wordCount,
    fullText,
    pages,
    chunks,
  };
}
