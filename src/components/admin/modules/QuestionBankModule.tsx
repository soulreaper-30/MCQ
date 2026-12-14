import { useState, type ChangeEvent } from 'react';
import {
  Plus,
  Upload,
  Download,
  Copy,
  Trash2,
  Edit3,
  Image as ImageIcon,
  FolderPlus,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import {
  downloadQuestionTemplateXlsx,
  parseQuestionImportFile,
  type QuestionImportError,
  type ImportedQuestionRow,
} from '../../../lib/excelImport';
import { questionFormSchema } from '../../../lib/validation';
import type { ExaminationWithSettings, Question, QuestionSection } from '../../../types/database';

interface QuestionBankProps {
  selectedExam: ExaminationWithSettings | null;
  sections: QuestionSection[];
  questions: Question[];
  onRefresh: () => Promise<void>;
  adminUserId: string;
}

export function QuestionBankModule({
  selectedExam,
  sections,
  questions,
  onRefresh,
  adminUserId,
}: QuestionBankProps) {
  const [showEditor, setShowEditor] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [description, setDescription] = useState('');
  const [sectionId, setSectionId] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [marks, setMarks] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0);
  const [isRequired, setIsRequired] = useState(true);
  const [options, setOptions] = useState<Array<{ option_label: string; option_text: string; is_correct: boolean }>>([
    { option_label: 'A', option_text: '', is_correct: true },
    { option_label: 'B', option_text: '', is_correct: false },
    { option_label: 'C', option_text: '', is_correct: false },
    { option_label: 'D', option_text: '', is_correct: false },
  ]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionDesc, setNewSectionDesc] = useState('');
  const [importPreview, setImportPreview] = useState<{
    validRows: ImportedQuestionRow[];
    errors: QuestionImportError[];
  } | null>(null);
  const [importing, setImporting] = useState(false);

  if (!selectedExam) {
    return (
      <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center text-sm text-[#5F6368]">
        Select or create an examination first to manage its questions.
      </div>
    );
  }

  const openNewQuestion = () => {
    setEditingQuestion(null);
    setQuestionText('');
    setDescription('');
    setSectionId(sections[0]?.id ?? '');
    setImageUrl(null);
    setMarks(Number(selectedExam.marks_per_question));
    setNegativeMarks(Number(selectedExam.negative_marks_per_question));
    setIsRequired(true);
    setOptions([
      { option_label: 'A', option_text: '', is_correct: true },
      { option_label: 'B', option_text: '', is_correct: false },
      { option_label: 'C', option_text: '', is_correct: false },
      { option_label: 'D', option_text: '', is_correct: false },
    ]);
    setErrorMsg(null);
    setShowEditor(true);
  };

  const openEditQuestion = (q: Question) => {
    setEditingQuestion(q);
    setQuestionText(q.question_text);
    setDescription(q.description);
    setSectionId(q.section_id ?? '');
    setImageUrl(q.image_url);
    setMarks(Number(q.marks));
    setNegativeMarks(Number(q.negative_marks));
    setIsRequired(q.is_required);
    setOptions(
      (q.question_options ?? []).map((o, idx) => ({
        option_label: o.option_label || String.fromCharCode(65 + idx),
        option_text: o.option_text,
        is_correct: o.is_correct,
      })),
    );
    setErrorMsg(null);
    setShowEditor(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setErrorMsg(null);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const path = `${selectedExam.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('question-images').upload(path, file);
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from('question-images').getPublicUrl(path);
      setImageUrl(pub.publicUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveQuestion = async () => {
    setErrorMsg(null);
    const parsed = questionFormSchema.safeParse({
      section_id: sectionId || null,
      question_text: questionText,
      description,
      image_url: imageUrl,
      marks,
      negative_marks: negativeMarks,
      is_required: isRequired,
      options,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid question input');
      return;
    }

    setSaving(true);
    try {
      let qId = editingQuestion?.id;
      const qPayload = {
        examination_id: selectedExam.id,
        section_id: parsed.data.section_id || null,
        question_text: parsed.data.question_text,
        description: parsed.data.description,
        image_url: parsed.data.image_url ?? null,
        marks: parsed.data.marks,
        negative_marks: parsed.data.negative_marks,
        is_required: parsed.data.is_required,
        sort_order: editingQuestion ? editingQuestion.sort_order : questions.length + 1,
      };

      if (editingQuestion) {
        const { error } = await supabase.from('questions').update(qPayload).eq('id', editingQuestion.id);
        if (error) throw error;
        await supabase.from('question_options').delete().eq('question_id', editingQuestion.id);
      } else {
        const { data: created, error } = await supabase.from('questions').insert(qPayload).select('id').single();
        if (error || !created) throw error ?? new Error('Failed to insert question');
        qId = created.id;
      }

      const optionRows = parsed.data.options.map((opt, idx) => ({
        question_id: qId!,
        option_label: String.fromCharCode(65 + idx),
        option_text: opt.option_text,
        is_correct: opt.is_correct,
        sort_order: idx + 1,
      }));
      const { error: optErr } = await supabase.from('question_options').insert(optionRows);
      if (optErr) throw optErr;

      await supabase.from('admin_audit_logs').insert({
        admin_user_id: adminUserId,
        action: editingQuestion ? 'UPDATE_QUESTION' : 'CREATE_QUESTION',
        target_type: 'question',
        target_id: qId!,
        examination_id: selectedExam.id,
        details: { question_text: parsed.data.question_text.slice(0, 80) },
      });

      setShowEditor(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save question');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateQuestion = async (q: Question) => {
    const { data: created, error } = await supabase
      .from('questions')
      .insert({
        examination_id: selectedExam.id,
        section_id: q.section_id,
        question_text: `${q.question_text} (Copy)`,
        description: q.description,
        image_url: q.image_url,
        marks: q.marks,
        negative_marks: q.negative_marks,
        is_required: q.is_required,
        sort_order: questions.length + 1,
      })
      .select('id')
      .single();

    if (!error && created && q.question_options?.length) {
      await supabase.from('question_options').insert(
        q.question_options.map((o, idx) => ({
          question_id: created.id,
          option_label: o.option_label,
          option_text: o.option_text,
          is_correct: o.is_correct,
          sort_order: idx + 1,
        })),
      );
      await onRefresh();
    }
  };

  const handleDeleteQuestion = async (qId: string) => {
    await supabase.from('questions').delete().eq('id', qId);
    await onRefresh();
  };

  const handleAddSection = async () => {
    if (!newSectionTitle.trim()) return;
    await supabase.from('question_sections').insert({
      examination_id: selectedExam.id,
      title: newSectionTitle.trim(),
      description: newSectionDesc.trim(),
      sort_order: sections.length + 1,
    });
    setNewSectionTitle('');
    setNewSectionDesc('');
    await onRefresh();
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = await parseQuestionImportFile(file);
    setImportPreview(result);
    e.target.value = '';
  };

  const commitImportedQuestions = async () => {
    if (!importPreview || importPreview.validRows.length === 0) return;
    setImporting(true);
    try {
      const sectionMap = new Map(sections.map((s) => [s.title.toLowerCase(), s.id]));
      let nextOrder = questions.length + 1;

      for (const row of importPreview.validRows) {
        let targetSectionId: string | null = null;
        if (row.sectionTitle) {
          const existingId = sectionMap.get(row.sectionTitle.toLowerCase());
          if (existingId) {
            targetSectionId = existingId;
          } else {
            const { data: createdSec } = await supabase
              .from('question_sections')
              .insert({
                examination_id: selectedExam.id,
                title: row.sectionTitle,
                sort_order: sectionMap.size + 1,
              })
              .select('id')
              .single();
            if (createdSec) {
              targetSectionId = createdSec.id;
              sectionMap.set(row.sectionTitle.toLowerCase(), createdSec.id);
            }
          }
        }

        const { data: qCreated } = await supabase
          .from('questions')
          .insert({
            examination_id: selectedExam.id,
            section_id: targetSectionId,
            question_text: row.questionText,
            description: row.description,
            marks: row.marks,
            negative_marks: row.negativeMarks,
            is_required: row.isRequired,
            sort_order: nextOrder++,
          })
          .select('id')
          .single();

        if (qCreated) {
          await supabase.from('question_options').insert(
            row.options.map((o, idx) => ({
              question_id: qCreated.id,
              option_label: o.option_label,
              option_text: o.option_text,
              is_correct: o.is_correct,
              sort_order: idx + 1,
            })),
          );
        }
      }

      setImportPreview(null);
      await onRefresh();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Question Bank — {selectedExam.title}</h2>
          <p className="text-sm text-[#5F6368]">
            {questions.length} questions · Answer keys remain isolated on backend and hidden from student endpoints.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadQuestionTemplateXlsx}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-xs font-semibold text-[#3C4043] hover:bg-gray-50"
          >
            <Download className="h-4 w-4" /> Excel Template
          </button>
          <label className="fg-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-xs font-semibold text-[#3C4043] hover:bg-gray-50">
            <Upload className="h-4 w-4" /> Import Excel
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} className="hidden" />
          </label>
          <button
            type="button"
            onClick={openNewQuestion}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-lg bg-[#673AB7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#512DA8]"
          >
            <Plus className="h-4 w-4" /> Add Question
          </button>
        </div>
      </div>

      {/* Sections Builder */}
      <div className="rounded-xl border border-[#DADCE0] bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#202124]">
          <FolderPlus className="h-4 w-4 text-[#673AB7]" />
          <span>Question Sections ({sections.length})</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newSectionTitle}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            placeholder="New section title (e.g., Part A: Core Concepts)"
            className="fg-touch-target flex-1 rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={newSectionDesc}
            onChange={(e) => setNewSectionDesc(e.target.value)}
            placeholder="Section description (optional)"
            className="fg-touch-target flex-1 rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={handleAddSection}
            className="fg-touch-target rounded-lg bg-[#F0EBF8] px-4 py-2 text-xs font-semibold text-[#673AB7] hover:bg-[#E4DCF4]"
          >
            Add Section
          </button>
        </div>
        {sections.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {sections.map((sec) => (
              <span
                key={sec.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#DADCE0] bg-[#FAF9FC] px-3 py-1 text-xs font-medium text-[#3C4043]"
              >
                {sec.title}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Excel Import Validation Preview */}
      {importPreview && (
        <div className="rounded-xl border border-[#673AB7]/30 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#202124]">Excel Import Validation Summary</h3>
            <button
              type="button"
              onClick={() => setImportPreview(null)}
              className="text-xs text-[#5F6368] hover:text-[#202124]"
            >
              Dismiss
            </button>
          </div>

          {importPreview.errors.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
                <AlertCircle className="h-4 w-4" />
                <span>{importPreview.errors.length} row error(s) found:</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-red-700 space-y-0.5 max-h-40 overflow-y-auto">
                {importPreview.errors.map((err, i) => (
                  <li key={i}>
                    Row {err.rowNumber}: {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {importPreview.validRows.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>{importPreview.validRows.length} valid question(s) ready to import.</span>
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={commitImportedQuestions}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {importing ? 'Importing...' : `Confirm & Save ${importPreview.validRows.length} Questions`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Question Editor */}
      {showEditor && (
        <div className="rounded-xl border border-[#673AB7]/40 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#DADCE0] pb-2">
            <h3 className="text-sm font-bold text-[#202124]">
              {editingQuestion ? 'Edit Question' : 'Add MCQ Question'}
            </h3>
            <button type="button" onClick={() => setShowEditor(false)} className="text-xs text-[#5F6368]">
              Cancel
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorMsg}</div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Question Text *</label>
              <textarea
                rows={2}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                className="w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Description / Context (optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Section</label>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
              >
                <option value="">No Section</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Question Image (optional)</label>
              <div className="flex items-center gap-2">
                <label className="fg-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DADCE0] px-3 py-2 text-xs font-medium text-[#3C4043] hover:bg-gray-50">
                  <ImageIcon className="h-4 w-4" />
                  <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl(null)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              {imageUrl && <img src={imageUrl} alt="Question preview" className="mt-2 max-h-28 rounded border" />}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Marks</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={marks}
                onChange={(e) => setMarks(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Negative Marks</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={negativeMarks}
                onChange={(e) => setNegativeMarks(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#3C4043]">Answer Options (Select Correct Answer)</label>
              <button
                type="button"
                onClick={() =>
                  setOptions((prev) => [
                    ...prev,
                    {
                      option_label: String.fromCharCode(65 + prev.length),
                      option_text: '',
                      is_correct: false,
                    },
                  ])
                }
                className="text-xs font-semibold text-[#673AB7] hover:underline"
              >
                + Add Option
              </button>
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct-opt"
                  checked={opt.is_correct}
                  onChange={() =>
                    setOptions((prev) => prev.map((o, i) => ({ ...o, is_correct: i === idx })))
                  }
                  className="h-4 w-4 accent-[#673AB7]"
                  aria-label={`Mark Option ${String.fromCharCode(65 + idx)} correct`}
                />
                <span className="w-6 text-xs font-bold text-[#5F6368]">{String.fromCharCode(65 + idx)}.</span>
                <input
                  type="text"
                  value={opt.option_text}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, i) => (i === idx ? { ...o, option_text: e.target.value } : o)),
                    )
                  }
                  placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                  className="fg-touch-target flex-1 rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-[#3C4043]">
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(e) => setIsRequired(e.target.checked)}
              className="h-4 w-4 accent-[#673AB7]"
            />
            <span>Required question</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveQuestion}
              className="fg-touch-target rounded-lg bg-[#673AB7] px-5 py-2 text-xs font-semibold text-white hover:bg-[#512DA8] disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Question'}
            </button>
          </div>
        </div>
      )}

      {/* Question List */}
      <div className="space-y-3">
        {questions.map((q, index) => {
          const sec = sections.find((s) => s.id === q.section_id);
          return (
            <div key={q.id} className="rounded-xl border border-[#DADCE0] bg-white p-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#F0EBF8] px-2 py-0.5 text-xs font-bold text-[#673AB7]">
                      Q{index + 1}
                    </span>
                    {sec && (
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-[#5F6368]">
                        {sec.title}
                      </span>
                    )}
                    <span className="text-xs text-[#5F6368]">
                      {q.marks} mark(s){q.is_required ? ' · Required' : ''}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#202124]">{q.question_text}</p>
                  {q.description && <p className="text-xs text-[#5F6368]">{q.description}</p>}
                  {q.image_url && <img src={q.image_url} alt="" className="max-h-32 rounded border mt-2" />}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2">
                    {(q.question_options ?? []).map((opt) => (
                      <div
                        key={opt.id}
                        className={`rounded-lg border px-3 py-1.5 text-xs ${
                          opt.is_correct
                            ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                            : 'border-[#DADCE0] bg-[#FAF9FC] text-[#3C4043]'
                        }`}
                      >
                        {opt.option_label}. {opt.option_text}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex sm:flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditQuestion(q)}
                    className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1.5 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateQuestion(q)}
                    className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1.5 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                  >
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(q.id)}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
