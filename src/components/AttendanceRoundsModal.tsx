import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bus,
  CheckCircle2,
  Clock,
  History,
  Home,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  LABELS,
  type AttendanceActiveRounds,
  type AttendancePhase,
  type AttendanceRoundArchive,
  type AttendanceScope,
  type AttendanceUser,
} from '../types/trip';
import { getAttendanceScopeLabel, resolveAllowedResetScopes } from '../utils/attendance';
import { normalizeArabicText } from '../utils/validation';

interface ResetAttendanceConfirmModalProps {
  isOpen: boolean;
  phase: AttendancePhase;
  user: AttendanceUser;
  activeRounds: AttendanceActiveRounds;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (input: { targetScope: AttendanceScope; label: string }) => Promise<void>;
}

const SCOPE_LABELS: Record<AttendanceScope, string> = {
  all: 'الباصين معاً (الكل)',
  bus1: 'الباص الأول فقط',
  bus2: 'الباص الثاني فقط',
};

export function ResetAttendanceConfirmModal({
  isOpen,
  phase,
  user,
  activeRounds,
  isSubmitting,
  onClose,
  onConfirm,
}: ResetAttendanceConfirmModalProps) {
  const allowedScopes = useMemo(() => resolveAllowedResetScopes(user), [user]);
  const [targetScope, setTargetScope] = useState<AttendanceScope>(allowedScopes[0] ?? 'all');
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTargetScope(allowedScopes[0] ?? 'all');
      setLabel('');
    }
  }, [isOpen, allowedScopes, phase]);

  if (!isOpen) return null;

  const phaseRounds = activeRounds[phase];
  const currentRoundNo =
    targetScope === 'bus1'
      ? phaseRounds.bus1
      : targetScope === 'bus2'
        ? phaseRounds.bus2
        : Math.max(phaseRounds.bus1, phaseRounds.bus2);
  const nextRoundNo = currentRoundNo + 1;
  const phaseLabel = phase === 'going' ? 'الذهاب (المشية)' : 'العودة (الرجعة)';

  const handleConfirmClick = async () => {
    await onConfirm({
      targetScope,
      label: label.trim().slice(0, 80),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-attendance-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E4DDD2] bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-3 border-b px-5 py-4 ${
            phase === 'going'
              ? 'border-[#0B7285]/20 bg-[#EDF8FA]'
              : 'border-[#9A5B25]/20 bg-[#FAF4EC]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg text-white ${
                phase === 'going' ? 'bg-[#0B7285]' : 'bg-[#9A5B25]'
              }`}
            >
              <RotateCcw className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3
                id="reset-attendance-modal-title"
                className="font-display text-base font-extrabold text-[#1E1A16]"
              >
                تفريغ حضور {phaseLabel} وبدء نداء جديد
              </h3>
              <p className="text-xs font-semibold text-[#5C5349]">
                حفظ النداء #{currentRoundNo} ← بدء النداء #{nextRoundNo}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4CBBF] bg-white text-[#5C5349] hover:bg-[#F5F1E9] cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {/* Permanent preservation guarantee */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950">
            <ShieldCheck className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <p className="font-extrabold">الحضور القديم محفوظ بالكامل ولن يضيع</p>
              <p className="leading-relaxed text-emerald-900">
                قبل التفريغ، يتم حفظ نسخة كاملة بأسماء الحاضرين والغائبين ووقت النداء داخل{' '}
                <strong>سجل النداءات السابقة</strong>، ثم تبدأ قائمة جديدة فارغة لأخذ الحضور من الأول (بلا عدد محدود من المرات).
              </p>
            </div>
          </div>

          {/* Scope selector (only selectable if user has 'all' or super_admin) */}
          <div>
            <p className="mb-2 text-xs font-extrabold text-[#1E1A16]">نطاق التفريغ:</p>
            {allowedScopes.length > 1 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {allowedScopes.map((sc) => {
                  const selected = targetScope === sc;
                  const scRound =
                    sc === 'bus1'
                      ? phaseRounds.bus1
                      : sc === 'bus2'
                        ? phaseRounds.bus2
                        : Math.max(phaseRounds.bus1, phaseRounds.bus2);
                  return (
                    <button
                      key={sc}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setTargetScope(sc)}
                      className={`rounded-xl border px-3 py-2.5 text-right transition-colors cursor-pointer ${
                        selected
                          ? phase === 'going'
                            ? 'border-[#0B7285] bg-[#EDF8FA] text-[#0B5D6B]'
                            : 'border-[#9A5B25] bg-[#FAF4EC] text-[#7C4518]'
                          : 'border-[#E4DDD2] bg-[#FAF8F4] text-[#4E463E] hover:bg-[#F5F1E9]'
                      }`}
                    >
                      <span className="block text-xs font-extrabold">{SCOPE_LABELS[sc]}</span>
                      <span className="mt-0.5 block font-mono-num text-[11px] opacity-80">
                        النداء #{scRound} ← #{scRound + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#0B7285]/30 bg-[#EDF8FA] px-3 py-2 text-xs font-bold text-[#0B5D6B]">
                <Bus className="h-3.5 w-3.5" />
                <span>{SCOPE_LABELS[targetScope]}</span>
                <span className="font-mono-num">
                  (النداء #{currentRoundNo} ← #{nextRoundNo})
                </span>
              </div>
            )}
          </div>

          {/* Optional stop / round note */}
          <div>
            <label
              htmlFor="reset-round-note"
              className="mb-1.5 block text-xs font-extrabold text-[#1E1A16]"
            >
              اسم الوقفة / ملاحظة للنداء المحفوظ{' '}
              <span className="font-normal text-[#7A6F63]">(اختياري)</span>
            </label>
            <input
              id="reset-round-note"
              type="text"
              maxLength={80}
              disabled={isSubmitting}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                phase === 'going'
                  ? 'مثال: التجمع الصباحي — أو استراحة الزعفرانة'
                  : 'مثال: قبل التحرك من الدير — أو استراحة العودة'
              }
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3.5 py-2.5 text-sm text-[#1E1A16] placeholder:text-[#9A8F82] focus:border-[#0B7285] focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-[#6B6155]">
            ملاحظة: تفريغ مرحلة <strong>{phaseLabel}</strong> لا يؤثر نهائياً على حضور المرحلة الأخرى (
            {phase === 'going' ? 'العودة' : 'الذهاب'}).
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#EFEAE1] bg-[#FAF8F4] px-5 py-3.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[#D4CBBF] bg-white px-4 py-2 text-xs font-bold text-[#4E463E] hover:bg-[#F5F1E9] cursor-pointer disabled:opacity-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleConfirmClick()}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer disabled:opacity-60 ${
              phase === 'going'
                ? 'bg-[#0B7285] hover:bg-[#095C6B]'
                : 'bg-[#9A5B25] hover:bg-[#7F4A1E]'
            }`}
          >
            <RotateCcw className={`h-3.5 w-3.5 ${isSubmitting ? 'animate-spin' : ''}`} />
            <span>
              {isSubmitting
                ? 'جارٍ الحفظ والتفريغ...'
                : `حفظ النداء #${currentRoundNo} وبدء النداء #${nextRoundNo}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface AttendanceRoundsModalProps {
  isOpen: boolean;
  rounds: AttendanceRoundArchive[];
  initialPhase?: AttendancePhase | 'all';
  onClose: () => void;
}

export function AttendanceRoundsModal({
  isOpen,
  rounds,
  initialPhase = 'all',
  onClose,
}: AttendanceRoundsModalProps) {
  const [phaseFilter, setPhaseFilter] = useState<'all' | AttendancePhase>(initialPhase);
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [entrySearch, setEntrySearch] = useState('');
  const [entryStatus, setEntryStatus] = useState<'all' | 'present' | 'absent'>('all');

  useEffect(() => {
    if (isOpen) {
      setPhaseFilter(initialPhase);
      setEntrySearch('');
      setEntryStatus('all');
    }
  }, [isOpen, initialPhase]);

  const filteredRounds = useMemo(() => {
    if (phaseFilter === 'all') return rounds;
    return rounds.filter((r) => r.phase === phaseFilter);
  }, [rounds, phaseFilter]);

  const activeRound = useMemo(() => {
    if (filteredRounds.length === 0) return null;
    if (selectedRoundId) {
      const found = filteredRounds.find((r) => r.id === selectedRoundId);
      if (found) return found;
    }
    return filteredRounds[0];
  }, [filteredRounds, selectedRoundId]);

  const filteredEntries = useMemo(() => {
    if (!activeRound) return [];
    const normQuery = normalizeArabicText(entrySearch.trim());
    return activeRound.entries.filter((e) => {
      if (entryStatus === 'present' && !e.present) return false;
      if (entryStatus === 'absent' && e.present) return false;
      if (normQuery && !normalizeArabicText(e.name).includes(normQuery)) return false;
      return true;
    });
  }, [activeRound, entrySearch, entryStatus]);

  if (!isOpen) return null;

  const goingCount = rounds.filter((r) => r.phase === 'going').length;
  const returningCount = rounds.filter((r) => r.phase === 'returning').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendance-rounds-history-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E4DDD2] bg-[#FAF8F4] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E4DDD2] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF8FA] text-[#0B7285]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="attendance-rounds-history-title"
                className="font-display text-lg font-extrabold text-[#1E1A16]"
              >
                سجل النداءات السابقة ({rounds.length})
              </h3>
              <p className="text-xs text-[#6B6155]">
                جميع جولات الحضور التي تم تفريغها محفوظة بشكل دائم لمراجعة الحاضرين والغائبين في كل وقفة.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق السجل"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4CBBF] bg-white text-[#5C5349] hover:bg-[#F5F1E9] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Phase Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E4DDD2] bg-[#FAF8F4] px-5 py-3">
          <button
            type="button"
            onClick={() => setPhaseFilter('all')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
              phaseFilter === 'all'
                ? 'border-[#1E1A16] bg-[#1E1A16] text-white'
                : 'border-[#D4CBBF] bg-white text-[#4E463E] hover:bg-[#F5F1E9]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            <span>الكل ({rounds.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setPhaseFilter('going')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
              phaseFilter === 'going'
                ? 'border-[#0B7285] bg-[#0B7285] text-white'
                : 'border-[#D4CBBF] bg-white text-[#4E463E] hover:bg-[#F5F1E9]'
            }`}
          >
            <Bus className="h-3.5 w-3.5" />
            <span>الذهاب — المشية ({goingCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setPhaseFilter('returning')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
              phaseFilter === 'returning'
                ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                : 'border-[#D4CBBF] bg-white text-[#4E463E] hover:bg-[#F5F1E9]'
            }`}
          >
            <Home className="h-3.5 w-3.5" />
            <span>العودة — الرجعة ({returningCount})</span>
          </button>
        </div>

        {/* Content */}
        {filteredRounds.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFEAE1] text-[#7A6F63]">
              <Archive className="h-6 w-6" />
            </div>
            <p className="mt-3 font-display text-base font-extrabold text-[#1E1A16]">
              لا توجد نداءات محفوظة بعد في هذا القسم
            </p>
            <p className="mt-1 max-w-md text-xs text-[#6B6155]">
              عند استخدام زر «تفريغ وبدء نداء جديد» في مرحلة الذهاب أو العودة، سيُحفظ سجل النداء السابق هنا تلقائياً بشكل دائم.
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
            {/* Rounds Sidebar List */}
            <div className="max-h-[32vh] overflow-y-auto border-b border-[#E4DDD2] bg-white p-3 lg:col-span-5 lg:max-h-none lg:border-b-0 lg:border-l">
              <div className="space-y-2">
                {filteredRounds.map((round) => {
                  const isSelected = activeRound?.id === round.id;
                  const isGoing = round.phase === 'going';
                  return (
                    <button
                      key={round.id}
                      type="button"
                      onClick={() => {
                        setSelectedRoundId(round.id);
                        setEntrySearch('');
                        setEntryStatus('all');
                      }}
                      className={`w-full rounded-xl border p-3.5 text-right transition-all cursor-pointer ${
                        isSelected
                          ? isGoing
                            ? 'border-[#0B7285] bg-[#EDF8FA]/70 shadow-xs'
                            : 'border-[#9A5B25] bg-[#FAF4EC]/80 shadow-xs'
                          : 'border-[#E4DDD2] bg-[#FAF8F4] hover:bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-extrabold text-white ${
                              isGoing ? 'bg-[#0B7285]' : 'bg-[#9A5B25]'
                            }`}
                          >
                            النداء #{round.roundNumber}
                          </span>
                          <span className="text-xs font-extrabold text-[#1E1A16]">
                            {isGoing ? 'الذهاب (المشية)' : 'العودة (الرجعة)'}
                          </span>
                        </div>
                        <span className="rounded-md border border-[#D4CBBF] bg-white px-2 py-0.5 text-[11px] font-bold text-[#5C5349]">
                          {getAttendanceScopeLabel(round.scope)}
                        </span>
                      </div>

                      {round.label && (
                        <p className="mt-1.5 text-xs font-bold text-[#1E1A16]">
                          وقفة: {round.label}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800 border border-emerald-200">
                          <UserCheck className="h-3 w-3" />
                          <span>حاضر: {round.presentCount}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-amber-900 border border-amber-200">
                          <UserX className="h-3 w-3" />
                          <span>غائب: {round.absentCount}</span>
                        </span>
                        <span className="text-[#6B6155]">من {round.totalCount}</span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#7A6F63]">
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Clock className="h-3 w-3" />
                          <span>{round.archivedAt || '—'}</span>
                        </span>
                        {round.archivedBy && <span>بواسطة: {round.archivedBy}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Round Details */}
            {activeRound && (
              <div className="flex min-h-0 flex-col overflow-hidden bg-[#FAF8F4] lg:col-span-7">
                <div className="border-b border-[#E4DDD2] bg-white px-4 py-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-extrabold text-[#1E1A16]">
                        تفاصيل النداء #{activeRound.roundNumber} —{' '}
                        {activeRound.phase === 'going' ? 'الذهاب (المشية)' : 'العودة (الرجعة)'}
                      </h4>
                      <p className="text-[11px] text-[#6B6155]">
                        {activeRound.label ? `الوقفة: ${activeRound.label} • ` : ''}
                        وقت الحفظ: <span className="font-mono-num">{activeRound.archivedAt || '—'}</span>
                        {activeRound.archivedBy ? ` • بواسطة: ${activeRound.archivedBy}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">
                        {activeRound.presentCount} حاضر
                      </span>
                      <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-900">
                        {activeRound.absentCount} غائب
                      </span>
                    </div>
                  </div>

                  {/* Search & Status filter inside round */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8175]" />
                      <input
                        type="text"
                        value={entrySearch}
                        onChange={(e) => setEntrySearch(e.target.value)}
                        placeholder="ابحث بالاسم داخل هذا النداء..."
                        className="w-full rounded-lg border border-[#D4CBBF] bg-[#FAF8F4] py-2 pr-9 pl-3 text-xs text-[#1E1A16] focus:border-[#0B7285] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'الكل' },
                          { id: 'present', label: 'الحاضرون' },
                          { id: 'absent', label: 'الغائبون' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setEntryStatus(tab.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                            entryStatus === tab.id
                              ? 'border-[#0B7285] bg-[#0B7285] text-white'
                              : 'border-[#D4CBBF] bg-white text-[#4E463E] hover:bg-[#F5F1E9]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Passenger rows */}
                <div className="flex-1 overflow-y-auto p-3.5">
                  {filteredEntries.length === 0 ? (
                    <p className="py-10 text-center text-xs font-semibold text-[#7A6F63]">
                      لا توجد أسماء مطابقة للبحث في هذا النداء.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredEntries.map((entry, idx) => {
                        const isCrossBus = Boolean(
                          entry.present &&
                            entry.boardedBus &&
                            entry.bus &&
                            entry.boardedBus !== entry.bus
                        );
                        return (
                          <div
                            key={`${entry.memberId || idx}`}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                              entry.present
                                ? 'border-emerald-200 bg-emerald-50/50'
                                : 'border-[#E4DDD2] bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-[#1E1A16]">{entry.name}</span>
                                {entry.isServant ? (
                                  <span className="rounded bg-[#FAF4EC] px-1.5 py-0.5 text-[10px] font-bold text-[#7C4518]">
                                    خادم
                                  </span>
                                ) : entry.bus ? (
                                  <span className="rounded bg-[#F5F1E9] px-1.5 py-0.5 text-[10px] font-semibold text-[#5C5349]">
                                    {LABELS.buses[entry.bus]}
                                  </span>
                                ) : null}
                                {isCrossBus && entry.boardedBus && (
                                  <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                                    حضر في {LABELS.buses[entry.boardedBus]}
                                  </span>
                                )}
                              </div>
                            </div>

                            {entry.present ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>حاضر</span>
                              </span>
                            ) : (
                              <span className="shrink-0 rounded-md border border-[#D4CBBF] bg-[#FAF8F4] px-2 py-0.5 text-[11px] font-semibold text-[#7A6F63]">
                                غائب
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
