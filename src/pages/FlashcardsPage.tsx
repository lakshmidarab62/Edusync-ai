import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, extractErrorMessage } from '../lib/api';
import type { FlashcardItem, PdfListItem } from '../types';

export function FlashcardsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [pdfs, setPdfs] = useState<PdfListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pdfFilter, setPdfFilter] = useState(searchParams.get('pdfId') || 'all');
  const [masteryFilter, setMasteryFilter] = useState<'all' | 'review' | 'mastered'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Create custom card modal/drawer state
  const [showCreate, setShowCreate] = useState(false);
  const [frontInput, setFrontInput] = useState('');
  const [backInput, setBackInput] = useState('');
  const [topicInput, setTopicInput] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  // Generate from PDF state
  const [genPdfId, setGenPdfId] = useState('');
  const [generating, setGenerating] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, pRes] = await Promise.all([
        api.get<{ flashcards: FlashcardItem[] }>('/study/flashcards'),
        api.get<{ pdfs: PdfListItem[] }>('/pdfs'),
      ]);
      setCards(cRes.data.flashcards);
      setPdfs(pRes.data.pdfs);
      if (pRes.data.pdfs.length > 0 && !genPdfId) {
        setGenPdfId(pRes.data.pdfs[0].id);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load flashcards.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredCards = cards.filter((c) => {
    if (pdfFilter !== 'all' && c.pdf_id !== pdfFilter) return false;
    if (masteryFilter === 'mastered' && c.confidence_level < 3) return false;
    if (masteryFilter === 'review' && c.confidence_level >= 3) return false;
    return true;
  });

  const safeIndex = filteredCards.length > 0 ? Math.min(activeIndex, filteredCards.length - 1) : 0;
  const currentCard = filteredCards[safeIndex];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowRight' && filteredCards.length > 0) {
        setFlipped(false);
        setActiveIndex((i) => (i + 1) % filteredCards.length);
      } else if (e.code === 'ArrowLeft' && filteredCards.length > 0) {
        setFlipped(false);
        setActiveIndex((i) => (i - 1 + filteredCards.length) % filteredCards.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filteredCards.length]);

  const handleRateConfidence = async (cardId: string, confidence: 1 | 2 | 3) => {
    try {
      await api.patch(`/study/flashcards/${encodeURIComponent(cardId)}/review`, { confidence });
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? { ...c, confidence_level: confidence, review_count: c.review_count + 1 }
            : c
        )
      );
      setFlipped(false);
      if (filteredCards.length > 1) {
        setActiveIndex((i) => (i + 1) % filteredCards.length);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not save review progress.'));
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!frontInput.trim() || !backInput.trim()) return;
    setSavingCard(true);
    setError(null);
    try {
      const { data } = await api.post<{ flashcard: FlashcardItem }>('/study/flashcards', {
        front: frontInput.trim(),
        back: backInput.trim(),
        topic: topicInput.trim() || 'Custom Study',
        pdfId: pdfFilter !== 'all' ? pdfFilter : null,
      });
      setCards((prev) => [data.flashcard, ...prev]);
      setFrontInput('');
      setBackInput('');
      setTopicInput('');
      setShowCreate(false);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not create flashcard.'));
    } finally {
      setSavingCard(false);
    }
  };

  const handleGenerateFromPdf = async () => {
    if (!genPdfId || generating) return;
    setGenerating(true);
    setError(null);
    try {
      await api.post(`/pdfs/${encodeURIComponent(genPdfId)}/flashcards`, { count: 8 });
      await loadData();
      setPdfFilter(genPdfId);
      setSearchParams({ pdfId: genPdfId });
      setActiveIndex(0);
      setFlipped(false);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate flashcards from PDF.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    try {
      await api.delete(`/study/flashcards/${encodeURIComponent(cardId)}`);
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setFlipped(false);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete flashcard.'));
    }
  };

  const masteredCount = cards.filter((c) => c.confidence_level === 3).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header & Deck Controls */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Active Recall Flashcards
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {cards.length} total cards · {masteredCount} mastered · Press Space to flip, arrows to
            navigate
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {pdfs.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={genPdfId}
                onChange={(e) => setGenPdfId(e.target.value)}
                aria-label="Select PDF to generate flashcards"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-xs text-slate-900 dark:text-white max-w-[200px]"
              >
                {pdfs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleGenerateFromPdf()}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
              >
                {generating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Generate from PDF</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Custom Card</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Create Custom Flashcard Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateCustom}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6 space-y-4"
        >
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Create Custom Flashcard
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Topic</label>
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="e.g., Consensus Algorithms"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Front (Question)</label>
              <input
                type="text"
                required
                value={frontInput}
                onChange={(e) => setFrontInput(e.target.value)}
                placeholder="What guarantees does CAP theorem define?"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Back (Answer)</label>
              <input
                type="text"
                required
                value={backInput}
                onChange={(e) => setBackInput(e.target.value)}
                placeholder="Consistency, Availability, and Partition Tolerance."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCard}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
            >
              {savingCard ? 'Saving...' : 'Save Flashcard'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0B1326] border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'all', label: 'All Cards' },
              { id: 'review', label: 'Needs Review' },
              { id: 'mastered', label: 'Mastered' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMasteryFilter(tab.id);
                setActiveIndex(0);
                setFlipped(false);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                masteryFilter === tab.id
                  ? 'bg-white dark:bg-[#152445] text-indigo-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={pdfFilter}
          onChange={(e) => {
            setPdfFilter(e.target.value);
            if (e.target.value === 'all') setSearchParams({});
            else setSearchParams({ pdfId: e.target.value });
            setActiveIndex(0);
            setFlipped(false);
          }}
          aria-label="Filter flashcards by PDF deck"
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] text-xs text-slate-900 dark:text-white"
        >
          <option value="all">All PDF Decks</option>
          {pdfs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </div>

      {/* Interactive 3D Flashcard Stage */}
      {loading ? (
        <div className="h-80 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
      ) : !currentCard ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] py-16 px-6 text-center">
          <Layers className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            No flashcards in this view
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Generate flashcards directly from any uploaded PDF or create a custom card above.
          </p>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="perspective-1200">
            <div
              onClick={() => setFlipped((f) => !f)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setFlipped((f) => !f);
              }}
              className={`relative w-full min-h-[290px] cursor-pointer preserve-3d transition-transform duration-300 ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front Face */}
              <div className="absolute inset-0 backface-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-8 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {currentCard.topic} · {currentCard.pdf_title}
                  </span>
                  <span className="font-mono tabular-nums">
                    Card {safeIndex + 1} / {filteredCards.length}
                  </span>
                </div>

                <div className="py-6 text-center">
                  <p className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white leading-snug text-balance">
                    {currentCard.front}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Page {currentCard.source_page}</span>
                  <span className="text-sky-500 font-medium">Click or press Space to reveal answer</span>
                </div>
              </div>

              {/* Back Face */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border border-teal-500/40 bg-gradient-to-br from-[#0B1B34] to-[#08222C] text-white p-8 flex flex-col justify-between shadow-lg">
                <div className="flex items-center justify-between text-xs text-teal-300">
                  <span>Answer · {currentCard.topic}</span>
                  <span className="font-mono">Page {currentCard.source_page}</span>
                </div>

                <div className="py-6 text-center">
                  <p className="text-base sm:text-lg text-slate-100 leading-relaxed">
                    {currentCard.back}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Reviewed {currentCard.review_count} times</span>
                  <span>Rate your recall below</span>
                </div>
              </div>
            </div>
          </div>

          {/* Navigation & Spaced Repetition Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setActiveIndex((i) => (i - 1 + filteredCards.length) % filteredCards.length);
                }}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Previous card"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setActiveIndex((i) => (i + 1) % filteredCards.length);
                }}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Next card"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRateConfidence(currentCard.id, 1)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
              >
                Again
              </button>
              <button
                type="button"
                onClick={() => void handleRateConfidence(currentCard.id, 2)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
              >
                Good
              </button>
              <button
                type="button"
                onClick={() => void handleRateConfidence(currentCard.id, 3)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300 hover:bg-teal-500/20"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mastered</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCard(currentCard.id)}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
                title="Delete flashcard"
                aria-label="Delete flashcard"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
