import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  FileText,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { api, extractErrorMessage } from '../lib/api';
import type { PdfListItem } from '../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MyPdfsPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pdfs, setPdfs] = useState<PdfListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadPdfs = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<{ pdfs: PdfListItem[] }>('/pdfs');
      setPdfs(data.pdfs);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load your offline PDF library.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPdfs();
  }, []);

  const uploadFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Invalid file format. Please choose a .pdf document.');
      return;
    }
    if (file.size === 0) {
      setError('The selected PDF file is empty.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('File exceeds the 50MB local upload limit.');
      return;
    }

    setUploading(true);
    setUploadStage('Reading your PDF locally & extracting pages...');

    const formData = new FormData();
    formData.append('file', file);
    if (customTitle.trim()) {
      formData.append('title', customTitle.trim());
    }

    try {
      const stageTimer = setTimeout(() => {
        setUploadStage('Chunking text, detecting topics & building offline summary...');
      }, 900);

      const { data } = await api.post<{ pdf: PdfListItem }>('/pdfs/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      clearTimeout(stageTimer);
      setCustomTitle('');
      navigate(`/pdfs/${data.pdf.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to process this PDF locally.'));
    } finally {
      setUploading(false);
      setUploadStage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadSample = async () => {
    setError(null);
    setUploading(true);
    setUploadStage('Generating & indexing sample study PDF locally...');
    try {
      const { data } = await api.post<{ pdf: PdfListItem }>('/pdfs/load-sample');
      navigate(`/pdfs/${data.pdf.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not load sample PDF.'));
    } finally {
      setUploading(false);
      setUploadStage('');
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.delete(`/pdfs/${encodeURIComponent(id)}`);
      setPdfs((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete PDF.'));
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = pdfs.filter(
    (p) =>
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.original_filename.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Offline Privacy Banner */}
      <section className="rounded-2xl border border-teal-500/30 bg-gradient-to-r from-teal-500/10 via-sky-500/5 to-transparent p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-600 dark:text-teal-400">
            <WifiOff className="w-4 h-4" />
            <span>Offline PDF Study System · 100% Local Processing</span>
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Your private offline study library
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Every PDF is extracted directly inside your browser via Mozilla PDF.js and analyzed
            instantaneously with our built-in Offline NLP &amp; BM25 engine—working even with Wi-Fi
            completely turned off. Your documents never leave your device.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
          <ShieldCheck className="w-4 h-4 text-teal-500" />
          <span>Zero Cloud PDF Uploads</span>
        </div>
      </section>

      {/* Upload Dropzone */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void uploadFile(file);
            }}
            className={`lg:col-span-8 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
              dragActive
                ? 'border-teal-400 bg-teal-500/10'
                : 'border-slate-300 dark:border-slate-700 hover:border-sky-500/70'
            }`}
          >
            {uploading ? (
              <div className="py-4 flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-teal-500" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {uploadStage || 'Reading your PDF...'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Running 100% locally inside your browser (IndexedDB) — works with Wi-Fi off
                </p>
              </div>
            ) : (
              <>
                <Upload className="w-9 h-9 text-sky-500 mx-auto mb-3" />
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  Drop a study PDF here, or browse from your device
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Text-based PDFs up to 50 MB · Extracts pages, summary, topics, key points &amp; Q&amp;A index offline
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadFile(file);
                  }}
                />
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-teal-500 hover:brightness-110 transition-all whitespace-nowrap shrink-0"
                  >
                    Select PDF File
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadSample()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-4 h-4 text-teal-500" />
                    <span>Load Sample Study PDF</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-4 space-y-3">
            <label htmlFor="customPdfTitle" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Optional Custom Document Title
            </label>
            <input
              id="customPdfTitle"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              disabled={uploading}
              placeholder="e.g., Operating Systems — Lecture 4"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B18] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Leave blank to use the PDF&apos;s filename automatically. Once uploaded, you can
              disconnect from Wi-Fi and study completely offline.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Library Listing */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Uploaded Documents ({pdfs.length})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter your PDFs..."
              className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-48 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] py-14 px-6 text-center">
            <BookOpen className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {pdfs.length === 0 ? 'Your offline PDF library is empty' : 'No matching PDFs found'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              {pdfs.length === 0
                ? 'Upload any textbook PDF or click "Load Sample Study PDF" above to explore offline summaries, MCQ quizzes, flashcards, and local Q&A.'
                : 'Try adjusting your search query.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((pdf) => (
              <div
                key={pdf.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1326] p-5 flex flex-col justify-between hover:border-sky-500/50 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(pdf.id)}
                      disabled={deletingId === pdf.id}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      title="Delete PDF"
                      aria-label={`Delete ${pdf.title}`}
                    >
                      {deletingId === pdf.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <h4 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {pdf.title}
                  </h4>

                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {pdf.page_count} pages · {pdf.word_count.toLocaleString()} words · {formatBytes(pdf.file_size)}
                  </p>

                  {pdf.topics && pdf.topics.length > 0 && (
                    <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      <span className="text-slate-400">Topics: </span>
                      {pdf.topics.map((t) => t.name).join(' · ')}
                    </p>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {pdf.quiz_count ?? 0} quizzes · {pdf.flashcard_count ?? 0} cards
                  </span>
                  <Link
                    to={`/pdfs/${pdf.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-500 whitespace-nowrap shrink-0"
                  >
                    <span>Study Offline</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
