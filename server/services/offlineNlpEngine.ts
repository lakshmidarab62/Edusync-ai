/**
 * 100% OFFLINE PDF STUDY & NLP ENGINE
 * Strictly local — NEVER makes any external network calls and requires zero external AI runtimes.
 * Built-in Deterministic Offline NLP & Local BM25 RAG Engine (fast, easy to deploy, works completely offline).
 */
import type { ExtractedPage, PdfChunkInput } from './offlinePdfService.ts';

export interface DetectedTopic {
  name: string;
  relevance: number;
  mentionCount: number;
  pages: number[];
  snippet: string;
}

export interface KeyPointItem {
  point: string;
  pageNumber: number;
  topic: string;
}

export interface ImportantQuestionItem {
  question: string;
  answer: string;
  topic: string;
  pageNumber: number;
}

export interface OfflineSummaryResult {
  summaryText: string;
  keyPoints: KeyPointItem[];
  topics: DetectedTopic[];
  importantQuestions: ImportantQuestionItem[];
  engineUsed: string;
}

export interface GeneratedQuizQuestion {
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  sourcePage: number;
}

export interface GeneratedFlashcard {
  topic: string;
  front: string;
  back: string;
  sourcePage: number;
}

export interface PdfQaCitation {
  pageNumber: number;
  excerpt: string;
  relevance: number;
}

export interface OfflineQaResult {
  answer: string;
  citations: PdfQaCitation[];
  engineUsed: string;
}

const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and', 'any',
  'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both',
  'but', 'by', 'can', 'cannot', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each',
  'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers',
  'herself', 'him', 'himself', 'his', 'how', 'however', 'i', 'if', 'in', 'into', 'is', 'it',
  'its', 'itself', 'just', 'may', 'me', 'might', 'more', 'most', 'must', 'my', 'myself', 'no',
  'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'our', 'ours', 'out',
  'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their',
  'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through',
  'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours',
  'page', 'chapter', 'section', 'figure', 'table', 'using', 'used', 'use', 'within', 'across',
  'without', 'upon', 'often', 'usually', 'commonly', 'many', 'one', 'two', 'three', 'first',
  'second', 'third', 'new', 'well', 'even', 'still', 'every', 'single', 'multiple', 'different',
]);

interface ParsedSentence {
  text: string;
  pageNumber: number;
  index: number;
  tokens: string[];
  score: number;
}

interface ExtractedConceptFact {
  term: string;
  definition: string;
  fullSentence: string;
  pageNumber: number;
  topic: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

function splitIntoSentences(pages: ExtractedPage[]): ParsedSentence[] {
  const sentences: ParsedSentence[] = [];
  let idx = 0;

  for (const page of pages) {
    const normalized = page.text
      .replace(/\r\n/g, '\n')
      .replace(/([a-z0-9])\n([a-z])/g, '$1 $2')
      .replace(/\n+/g, '. ');

    const rawParts = normalized.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    for (const part of rawParts) {
      const cleaned = part.replace(/\s+/g, ' ').replace(/^\.\s*/, '').trim();
      const words = cleaned.split(/\s+/).filter(Boolean);
      if (words.length >= 6 && words.length <= 75) {
        sentences.push({
          text: cleaned.endsWith('.') || cleaned.endsWith('?') || cleaned.endsWith('!') ? cleaned : `${cleaned}.`,
          pageNumber: page.pageNumber,
          index: idx++,
          tokens: tokenize(cleaned),
          score: 0,
        });
      }
    }
  }
  return sentences;
}

function computeTfIdf(sentences: ParsedSentence[]): Map<string, number> {
  const df = new Map<string, number>();
  const tf = new Map<string, number>();
  const n = Math.max(1, sentences.length);

  for (const s of sentences) {
    const seen = new Set<string>();
    for (const t of s.tokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
      if (!seen.has(t)) {
        seen.add(t);
        df.set(t, (df.get(t) || 0) + 1);
      }
    }
  }

  const weights = new Map<string, number>();
  for (const [term, count] of tf.entries()) {
    const idf = Math.log(1 + n / (1 + (df.get(term) || 1)));
    weights.set(term, (1 + Math.log(count)) * idf);
  }
  return weights;
}

function sentenceSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter++;
  }
  return inter / (Math.sqrt(setA.size * setB.size) || 1);
}

function scoreSentences(sentences: ParsedSentence[], tfidf: Map<string, number>): ParsedSentence[] {
  const defPattern = /\b(is a|is an|is the|are|refers to|defined as|states that|means|ensures that|guarantees that|enables|consists of|maps|prevents|provides)\b/i;

  for (const s of sentences) {
    const uniqueTokens = Array.from(new Set(s.tokens));
    const lexicalScore =
      uniqueTokens.reduce((sum, t) => sum + (tfidf.get(t) || 0), 0) /
      Math.max(4, Math.sqrt(s.tokens.length));

    const defBoost = defPattern.test(s.text) ? 1.35 : 1.0;
    const positionBoost = s.index < 5 ? 1.15 : 1.0;
    const lengthPenalty = s.text.length > 340 ? 0.85 : 1.0;

    s.score = lexicalScore * defBoost * positionBoost * lengthPenalty;
  }

  // Light TextRank centrality boost (compare against up to 60 sentences for speed)
  const cap = Math.min(sentences.length, 80);
  for (let i = 0; i < cap; i++) {
    let centrality = 0;
    for (let j = 0; j < cap; j++) {
      if (i === j) continue;
      centrality += sentenceSimilarity(sentences[i].tokens, sentences[j].tokens);
    }
    sentences[i].score += centrality * 0.25;
  }

  return sentences;
}

function extractDetectedTopics(
  pages: ExtractedPage[],
  sentences: ParsedSentence[],
  tfidf: Map<string, number>
): DetectedTopic[] {
  const candidateScores = new Map<string, { score: number; count: number; pages: Set<number>; snippet: string }>();

  const addCandidate = (rawName: string, weight: number, pageNumber: number, snippet: string) => {
    const cleaned = rawName
      .replace(/^[\d.\-:)\s]+/, '')
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length < 3 || cleaned.length > 42) return;
    const words = cleaned.split(' ');
    if (words.length > 4) return;
    const lowerWords = words.map((w) => w.toLowerCase());
    if (lowerWords.every((w) => STOPWORDS.has(w))) return;
    if (STOPWORDS.has(lowerWords[0]) || STOPWORDS.has(lowerWords[lowerWords.length - 1])) return;

    const key = cleaned.toLowerCase();
    const existing = candidateScores.get(key);
    if (existing) {
      existing.score += weight;
      existing.count += 1;
      existing.pages.add(pageNumber);
      if (!existing.snippet && snippet) existing.snippet = snippet;
    } else {
      candidateScores.set(key, {
        score: weight,
        count: 1,
        pages: new Set([pageNumber]),
        snippet,
      });
    }
  };

  // 1. Mine headings & chapter titles
  for (const page of pages) {
    const lines = page.text.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const headingMatch = line.match(/^(?:Chapter|Section|Unit|Module|Part)\s+\d+[:.\s-]+(.+)$/i);
      if (headingMatch && headingMatch[1]) {
        const parts = headingMatch[1].split(/[,&]|(?:\band\b)/i);
        for (const p of parts) {
          addCandidate(p.trim(), 7.5, page.pageNumber, line);
        }
      } else if (line.length >= 6 && line.length <= 52 && !/[.!?]$/.test(line) && /^[A-Z]/.test(line)) {
        addCandidate(line, 4.5, page.pageNumber, line);
      }
    }
  }

  // 2. Mine high-signal bigrams & definition subjects from sentences
  for (const s of sentences) {
    // Definition subject extraction
    const subjectMatch = s.text.match(
      /^(?:The\s+|A\s+|An\s+|In\s+a\s+)?([A-Z][A-Za-z0-9-]*(?:\s+[A-Za-z0-9-]+){0,2})(?:,\s+commonly called\s+([A-Za-z0-9-]+),)?\s+(?:is\s+(?:a|an|the)|are|states that|refers to|enables|ensures|guarantees|maps|stores|monitors|attaches|accelerates|splits|weakens)\b/
    );
    if (subjectMatch) {
      if (subjectMatch[1]) addCandidate(subjectMatch[1], 6.0, s.pageNumber, s.text);
      if (subjectMatch[2]) addCandidate(subjectMatch[2], 5.5, s.pageNumber, s.text);
    }

    // Bigrams with high TF-IDF
    const rawWords = s.text.replace(/[^A-Za-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean);
    for (let i = 0; i < rawWords.length - 1; i++) {
      const w1 = rawWords[i];
      const w2 = rawWords[i + 1];
      const l1 = w1.toLowerCase();
      const l2 = w2.toLowerCase();
      if (
        w1.length > 2 &&
        w2.length > 2 &&
        !STOPWORDS.has(l1) &&
        !STOPWORDS.has(l2) &&
        !/^\d+$/.test(l1) &&
        !/^\d+$/.test(l2)
      ) {
        const weight = ((tfidf.get(l1) || 1) + (tfidf.get(l2) || 1)) * 0.45;
        addCandidate(`${w1} ${w2}`, weight, s.pageNumber, s.text);
      }
    }
  }

  // 3. Fallback top TF-IDF single terms if needed
  const topUnigrams = Array.from(tfidf.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  for (const [term, score] of topUnigrams) {
    const matchSentence = sentences.find((s) => s.tokens.includes(term));
    if (matchSentence) {
      const titleCase = term.charAt(0).toUpperCase() + term.slice(1);
      addCandidate(titleCase, score * 0.65, matchSentence.pageNumber, matchSentence.text);
    }
  }

  // Deduplicate overlapping topics (avoid keeping both "raft" and "raft consensus" if one subsumes)
  const sorted = Array.from(candidateScores.entries()).sort((a, b) => b[1].score - a[1].score);
  const selected: DetectedTopic[] = [];
  const maxScore = sorted[0]?.[1].score || 1;

  for (const [key, data] of sorted) {
    if (selected.length >= 9) break;
    const isRedundant = selected.some((item) => {
      const existingLower = item.name.toLowerCase();
      return existingLower.includes(key) || key.includes(existingLower);
    });
    if (isRedundant) continue;

    const displayName = key
      .split(' ')
      .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');

    selected.push({
      name: displayName,
      relevance: Math.min(99, Math.max(45, Math.round((data.score / maxScore) * 100))),
      mentionCount: data.count,
      pages: Array.from(data.pages).sort((a, b) => a - b),
      snippet: data.snippet.slice(0, 180),
    });
  }

  if (selected.length === 0) {
    selected.push({
      name: 'Core Document Concepts',
      relevance: 100,
      mentionCount: 1,
      pages: [1],
      snippet: sentences[0]?.text.slice(0, 160) || '',
    });
  }

  return selected;
}

function assignTopicToSentence(sentence: ParsedSentence, topics: DetectedTopic[]): string {
  const lower = sentence.text.toLowerCase();
  let bestTopic = topics[0]?.name || 'Core Concepts';
  let bestHits = 0;

  for (const topic of topics) {
    const topicWords = topic.name.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    let hits = 0;
    if (lower.includes(topic.name.toLowerCase())) {
      hits += 5;
    } else {
      for (const w of topicWords) {
        if (lower.includes(w)) hits += 2;
      }
    }
    if (topic.pages.includes(sentence.pageNumber)) {
      hits += 0.5;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestTopic = topic.name;
    }
  }
  return bestTopic;
}

function extractConceptFacts(
  sentences: ParsedSentence[],
  topics: DetectedTopic[]
): ExtractedConceptFact[] {
  const facts: ExtractedConceptFact[] = [];
  const seenTerms = new Set<string>();

  const patterns: RegExp[] = [
    /^(?:The\s+|A\s+|An\s+)?([A-Z][A-Za-z0-9-]*(?:\s+[A-Za-z0-9-]+){0,3})\s+(is\s+(?:a|an|the)\s+.+)$/,
    /^(?:The\s+|A\s+|An\s+)?([A-Z][A-Za-z0-9-]*(?:\s+[A-Za-z0-9-]+){0,3})\s+(states that\s+.+|ensures that\s+.+|guarantees that\s+.+|refers to\s+.+|enables\s+.+|maps\s+.+|stores\s+.+|accelerates\s+.+|attaches\s+.+|monitors\s+.+|weakens\s+.+|splits\s+.+)$/,
    /^In\s+(?:a\s+|an\s+|the\s+)?([A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z0-9-]+){0,2}),\s+(.+)$/,
  ];

  for (const s of sentences) {
    for (const pat of patterns) {
      const m = s.text.match(pat);
      if (m && m[1] && m[2]) {
        const term = m[1].replace(/^(?:The|A|An)\s+/i, '').trim();
        const def = m[2].trim();
        const termKey = term.toLowerCase();
        if (
          term.length >= 3 &&
          term.length <= 40 &&
          def.length >= 25 &&
          !seenTerms.has(termKey) &&
          !STOPWORDS.has(termKey)
        ) {
          seenTerms.add(termKey);
          facts.push({
            term,
            definition: def,
            fullSentence: s.text,
            pageNumber: s.pageNumber,
            topic: assignTopicToSentence(s, topics),
          });
          break;
        }
      }
    }
  }

  return facts;
}

export function generateOfflineSummary(
  pages: ExtractedPage[],
  _title: string
): OfflineSummaryResult {
  const sentences = splitIntoSentences(pages);
  const tfidf = computeTfIdf(sentences);
  scoreSentences(sentences, tfidf);

  const topics = extractDetectedTopics(pages, sentences, tfidf);
  const facts = extractConceptFacts(sentences, topics);

  // Pick top non-redundant sentences for summary
  const ranked = [...sentences].sort((a, b) => b.score - a.score);
  const selectedForSummary: ParsedSentence[] = [];
  const targetSummaryCount = Math.min(Math.max(4, Math.ceil(pages.length * 2.5)), 10);

  for (const cand of ranked) {
    if (selectedForSummary.length >= targetSummaryCount) break;
    const tooSimilar = selectedForSummary.some(
      (chosen) => sentenceSimilarity(chosen.tokens, cand.tokens) > 0.55
    );
    if (!tooSimilar) {
      selectedForSummary.push(cand);
    }
  }
  selectedForSummary.sort((a, b) => a.index - b.index);

  // Build readable structured summary
  const introBlock = selectedForSummary.slice(0, Math.ceil(selectedForSummary.length / 2)).map((s) => s.text).join(' ');
  const detailBlock = selectedForSummary.slice(Math.ceil(selectedForSummary.length / 2)).map((s) => s.text).join(' ');

  let summaryText = `### Executive Overview\n\n${introBlock}\n\n`;
  if (detailBlock) {
    summaryText += `### Core Concepts & Mechanisms\n\n${detailBlock}\n\n`;
  }
  summaryText += `### Document Scope\n\nThis ${pages.length}-page document covers ${topics
    .slice(0, 5)
    .map((t) => `**${t.name}**`)
    .join(', ')} across ${pages.reduce((acc, p) => acc + p.wordCount, 0).toLocaleString()} extracted words.`;

  const engineUsed = 'Built-in Offline NLP Engine (TF-IDF + TextRank)';

  // Extract Key Points (8-12 non-redundant high-value insights)
  const keyPoints: KeyPointItem[] = [];
  for (const s of ranked) {
    if (keyPoints.length >= 10) break;
    const tooClose = keyPoints.some(
      (kp) => sentenceSimilarity(tokenize(kp.point), s.tokens) > 0.52
    );
    if (!tooClose) {
      keyPoints.push({
        point: s.text,
        pageNumber: s.pageNumber,
        topic: assignTopicToSentence(s, topics),
      });
    }
  }

  // Generate Important Exam Questions grounded in actual facts & sentences
  const importantQuestions: ImportantQuestionItem[] = [];
  for (const fact of facts.slice(0, 6)) {
    const isTheoremOrModel = /theorem|model|algorithm|pattern|strategy|protocol|cache|hashing|replication/i.test(
      fact.term
    );
    const question = isTheoremOrModel
      ? `Explain ${fact.term} and describe how it works according to the document.`
      : `What is ${fact.term}, and why is it important in this context?`;
    importantQuestions.push({
      question,
      answer: fact.fullSentence,
      topic: fact.topic,
      pageNumber: fact.pageNumber,
    });
  }

  // Fill remaining important questions from top topics if fewer than 5 facts were mined
  for (const topic of topics) {
    if (importantQuestions.length >= 6) break;
    const alreadyCovered = importantQuestions.some((q) =>
      q.question.toLowerCase().includes(topic.name.toLowerCase())
    );
    if (alreadyCovered) continue;
    const supporting = ranked.find((s) => s.text.toLowerCase().includes(topic.name.toLowerCase()));
    if (supporting) {
      importantQuestions.push({
        question: `Summarize the key principles of ${topic.name} presented on page ${supporting.pageNumber}.`,
        answer: supporting.text,
        topic: topic.name,
        pageNumber: supporting.pageNumber,
      });
    }
  }

  return {
    summaryText,
    keyPoints,
    topics,
    importantQuestions,
    engineUsed,
  };
}

function shuffleWithCorrectIndex<T>(items: T[], correctItem: T): { options: T[]; correctIndex: number } {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return {
    options: arr,
    correctIndex: arr.indexOf(correctItem),
  };
}

export async function generateOfflineQuiz(
  pages: ExtractedPage[],
  topics: DetectedTopic[],
  questionCount = 6,
  difficulty: 'easy' | 'medium' | 'hard' = 'medium'
): Promise<{ questions: GeneratedQuizQuestion[]; engineUsed: string }> {
  const sentences = splitIntoSentences(pages);
  const tfidf = computeTfIdf(sentences);
  scoreSentences(sentences, tfidf);

  const effectiveTopics = topics.length > 0 ? topics : extractDetectedTopics(pages, sentences, tfidf);
  const facts = extractConceptFacts(sentences, effectiveTopics);

  // Build pool of authentic domain terms from the PDF for plausible distractors
  const domainTerms: string[] = [];
  const seenTermLower = new Set<string>();
  const registerTerm = (t: string) => {
    const clean = t.trim();
    const low = clean.toLowerCase();
    if (clean.length >= 3 && clean.length <= 42 && !seenTermLower.has(low) && !STOPWORDS.has(low)) {
      seenTermLower.add(low);
      domainTerms.push(clean);
    }
  };

  for (const f of facts) registerTerm(f.term);
  for (const t of effectiveTopics) registerTerm(t.name);
  for (const [w] of Array.from(tfidf.entries()).sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    registerTerm(w.charAt(0).toUpperCase() + w.slice(1));
  }

  const questions: GeneratedQuizQuestion[] = [];
  const usedSentences = new Set<string>();

  // Strategy 1: Definition-to-Concept MCQs from actual extracted facts
  for (const fact of facts) {
    if (questions.length >= questionCount) break;
    if (usedSentences.has(fact.fullSentence)) continue;

    const distractors = domainTerms
      .filter(
        (t) =>
          t.toLowerCase() !== fact.term.toLowerCase() &&
          !fact.definition.toLowerCase().includes(t.toLowerCase())
      )
      .slice(0, 12);

    if (distractors.length < 3) continue;

    // Pick 3 distinct distractors
    const chosenDistractors = distractors
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    const trimmedDef = fact.definition.replace(/\.$/, '');
    const questionText =
      difficulty === 'hard'
        ? `Based on the document, which concept specifically ${trimmedDef.charAt(0).toLowerCase() + trimmedDef.slice(1)}?`
        : `According to page ${fact.pageNumber} of the PDF, which concept is described as follows: "${trimmedDef}"?`;

    const { options, correctIndex } = shuffleWithCorrectIndex(
      [fact.term, ...chosenDistractors],
      fact.term
    );

    questions.push({
      questionText,
      options,
      correctIndex,
      explanation: `From Page ${fact.pageNumber}: "${fact.fullSentence}"`,
      topic: fact.topic,
      sourcePage: fact.pageNumber,
    });
    usedSentences.add(fact.fullSentence);
  }

  // Strategy 2: Contextual Cloze MCQs from top-scored remaining sentences
  const rankedSentences = [...sentences].sort((a, b) => b.score - a.score);
  for (const s of rankedSentences) {
    if (questions.length >= questionCount) break;
    if (usedSentences.has(s.text)) continue;

    // Find a meaningful term present in this sentence
    const matchedTerm = domainTerms.find((term) => {
      const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return term.length >= 4 && re.test(s.text);
    });

    if (!matchedTerm) continue;

    const distractors = domainTerms
      .filter(
        (t) =>
          t.toLowerCase() !== matchedTerm.toLowerCase() &&
          !s.text.toLowerCase().includes(t.toLowerCase())
      )
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    if (distractors.length < 3) continue;

    const re = new RegExp(`\\b${matchedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const maskedSentence = s.text.replace(re, '________');

    const { options, correctIndex } = shuffleWithCorrectIndex(
      [matchedTerm, ...distractors],
      matchedTerm
    );

    questions.push({
      questionText: `Complete this statement from your study PDF (Page ${s.pageNumber}): "${maskedSentence}"`,
      options,
      correctIndex,
      explanation: `Source passage (Page ${s.pageNumber}): "${s.text}"`,
      topic: assignTopicToSentence(s, effectiveTopics),
      sourcePage: s.pageNumber,
    });
    usedSentences.add(s.text);
  }

  // Strategy 3: Statement Accuracy MCQs if document is short and we still need questions
  if (questions.length < Math.min(questionCount, rankedSentences.length)) {
    for (const s of rankedSentences) {
      if (questions.length >= questionCount) break;
      if (usedSentences.has(s.text)) continue;
      const topic = assignTopicToSentence(s, effectiveTopics);
      const otherSnippets = rankedSentences
        .filter((o) => o.index !== s.index && assignTopicToSentence(o, effectiveTopics) !== topic)
        .slice(0, 3)
        .map((o) => o.text.slice(0, 125) + (o.text.length > 125 ? '...' : ''));

      if (otherSnippets.length < 3) continue;
      const correctOpt = s.text.slice(0, 125) + (s.text.length > 125 ? '...' : '');
      const { options, correctIndex } = shuffleWithCorrectIndex(
        [correctOpt, ...otherSnippets],
        correctOpt
      );

      questions.push({
        questionText: `Which statement from the document directly relates to ${topic} (Page ${s.pageNumber})?`,
        options,
        correctIndex,
        explanation: `On Page ${s.pageNumber}, the document explains: "${s.text}"`,
        topic,
        sourcePage: s.pageNumber,
      });
      usedSentences.add(s.text);
    }
  }

  return {
    questions,
    engineUsed: 'Built-in Offline Quiz Synthesizer (Concept Mining + Contextual Cloze)',
  };
}

export function generateOfflineFlashcards(
  pages: ExtractedPage[],
  topics: DetectedTopic[],
  count = 10
): { flashcards: GeneratedFlashcard[]; engineUsed: string } {
  const sentences = splitIntoSentences(pages);
  const tfidf = computeTfIdf(sentences);
  scoreSentences(sentences, tfidf);

  const effectiveTopics = topics.length > 0 ? topics : extractDetectedTopics(pages, sentences, tfidf);
  const facts = extractConceptFacts(sentences, effectiveTopics);

  const flashcards: GeneratedFlashcard[] = [];
  const seenFronts = new Set<string>();

  for (const fact of facts) {
    if (flashcards.length >= count) break;
    const front = `What is ${fact.term}?`;
    if (seenFronts.has(front.toLowerCase())) continue;
    seenFronts.add(front.toLowerCase());

    flashcards.push({
      topic: fact.topic,
      front,
      back: fact.fullSentence,
      sourcePage: fact.pageNumber,
    });
  }

  const ranked = [...sentences].sort((a, b) => b.score - a.score);
  for (const topic of effectiveTopics) {
    if (flashcards.length >= count) break;
    const front = `Explain the key idea behind "${topic.name}" from this PDF.`;
    if (seenFronts.has(front.toLowerCase())) continue;

    const supporting = ranked.find((s) => s.text.toLowerCase().includes(topic.name.toLowerCase()));
    if (!supporting) continue;

    seenFronts.add(front.toLowerCase());
    flashcards.push({
      topic: topic.name,
      front,
      back: supporting.text,
      sourcePage: supporting.pageNumber,
    });
  }

  // Additional high-value recall cards if still below count
  for (const s of ranked) {
    if (flashcards.length >= count) break;
    const topic = assignTopicToSentence(s, effectiveTopics);
    const front = `Key Recall (${topic} · Page ${s.pageNumber}): What principle is established regarding ${s.tokens
      .slice(0, 3)
      .join(', ')}?`;
    if (seenFronts.has(front.toLowerCase())) continue;
    seenFronts.add(front.toLowerCase());
    flashcards.push({
      topic,
      front,
      back: s.text,
      sourcePage: s.pageNumber,
    });
  }

  return {
    flashcards,
    engineUsed: 'Built-in Offline Flashcard Extractor',
  };
}

export function answerOfflinePdfQuestion(
  question: string,
  chunks: PdfChunkInput[],
  pages: ExtractedPage[],
  title: string
): OfflineQaResult {
  const qTokens = tokenize(question);
  const qLower = question.toLowerCase().trim();

  // Compute IDF across chunks for BM25 ranking
  const n = Math.max(1, chunks.length);
  const avgLen =
    chunks.reduce((acc, c) => acc + Math.max(1, c.wordCount), 0) / Math.max(1, chunks.length);
  const df = new Map<string, number>();

  const tokenizedChunks = chunks.map((chunk) => {
    const tokens = tokenize(chunk.content);
    const unique = new Set(tokens);
    for (const t of unique) {
      df.set(t, (df.get(t) || 0) + 1);
    }
    return { chunk, tokens };
  });

  const k1 = 1.5;
  const b = 0.75;

  const scoredChunks = tokenizedChunks
    .map(({ chunk, tokens }) => {
      const freq = new Map<string, number>();
      for (const t of tokens) freq.set(t, (freq.get(t) || 0) + 1);

      let score = 0;
      for (const qt of qTokens) {
        const f = freq.get(qt) || 0;
        if (f === 0) continue;
        const docFreq = df.get(qt) || 1;
        const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * chunk.wordCount) / avgLen)));
      }

      // Bonus for exact phrase substring overlap
      const contentLower = chunk.content.toLowerCase();
      for (let i = 0; i < qTokens.length - 1; i++) {
        const bigram = `${qTokens[i]} ${qTokens[i + 1]}`;
        if (contentLower.includes(bigram)) {
          score += 2.8;
        }
      }
      if (qLower.length > 5 && contentLower.includes(qLower)) {
        score += 4.0;
      }

      return { chunk, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scoredChunks.length === 0) {
    const allSentences = splitIntoSentences(pages);
    const tfidf = computeTfIdf(allSentences);
    const detected = extractDetectedTopics(pages, allSentences, tfidf);
    return {
      answer: `I searched all ${pages.length} pages of **${title}** locally, but could not find passages directly matching "${question}".\n\nThis PDF primarily covers: **${detected
        .slice(0, 6)
        .map((t) => t.name)
        .join(', ')}**. Try asking about one of those topics or using keywords from the text.`,
      citations: [],
      engineUsed: 'Built-in Local BM25 RAG Engine (Offline)',
    };
  }

  const topChunks = scoredChunks.slice(0, 3);
  const topScore = topChunks[0].score || 1;

  const citations: PdfQaCitation[] = topChunks.map(({ chunk, score }) => ({
    pageNumber: chunk.pageNumber,
    excerpt: chunk.content.slice(0, 260) + (chunk.content.length > 260 ? '...' : ''),
    relevance: Math.min(99, Math.max(45, Math.round((score / topScore) * 96))),
  }));

  // Sentence-level grounded synthesis directly from matched chunks
  const candidateSentences: Array<{ text: string; pageNumber: number; score: number }> = [];
  for (const { chunk } of topChunks) {
    const rawParts = chunk.content.split(/(?<=[.!?])\s+/);
    for (const part of rawParts) {
      const cleaned = part.trim();
      if (cleaned.length < 25) continue;
      const tokens = tokenize(cleaned);
      let hits = 0;
      for (const qt of qTokens) {
        if (tokens.includes(qt)) hits += 2;
        else if (cleaned.toLowerCase().includes(qt)) hits += 1;
      }
      if (hits > 0) {
        candidateSentences.push({ text: cleaned, pageNumber: chunk.pageNumber, score: hits });
      }
    }
  }

  candidateSentences.sort((a, b) => b.score - a.score);
  const bestSentences = candidateSentences.slice(0, 4);

  const answerLines: string[] = [];
  if (bestSentences.length > 0) {
    answerLines.push(
      `Based on **${title}**, here is what your document explains:\n`
    );
    for (const item of bestSentences) {
      answerLines.push(`- ${item.text} *(Page ${item.pageNumber})*`);
    }
  } else {
    answerLines.push(
      `Here is the closest matching section from **${title}** *(Page ${topChunks[0].chunk.pageNumber})*:\n\n${topChunks[0].chunk.content}`
    );
  }

  return {
    answer: answerLines.join('\n'),
    citations,
    engineUsed: 'Built-in Local BM25 RAG Engine (Offline)',
  };
}
