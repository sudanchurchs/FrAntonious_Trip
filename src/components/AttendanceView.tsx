import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Home,
  LogOut,
  Phone,
  RefreshCw,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_MARKS_STORAGE_KEY,
  COLOR_GROUP_LIST,
  LABELS,
  type AttendanceMember,
  type AttendancePhase,
  type AttendanceScope,
  type AttendanceSession,
  type AttendanceSummary,
  type AttendanceUser,
  type RegistrationRecord,
} from '../types/trip';
import { isValidGoogleScriptUrl } from '../config/sheets';
import { buildAttendanceUrl } from '../utils/viewRouting';
import {
  addAttendanceUserInSheets,
  attendanceLoginInSheets,
  attendanceLogoutInSheets,
  deleteAttendanceUserInSheets,
  fetchAttendanceDataFromSheets,
  toggleAttendanceInSheets,
  updateAttendanceUserInSheets,
} from '../services/sheetsApi';
import {
  applyOptimisticAttendanceToggle,
  buildLocalAttendanceMembers,
  canUserAccessBusFilter,
  canUserManageAttendanceUsers,
  computeAttendanceSummary,
  filterAttendanceMembers,
  getAttendanceRoleBadgeLabel,
  hashLocalPassword,
  loadLocalAttendanceMarks,
  loadLocalAttendanceUsers,
  saveLocalAttendanceMarks,
  saveLocalAttendanceUsers,
  toPublicAttendanceUser,
  type AttendanceBusFilter,
  type AttendanceMarksMap,
  type AttendanceStatusFilter,
} from '../utils/attendance';
import { AttendanceLoginGate } from './AttendanceLoginGate';
import { AttendanceUsersManager } from './AttendanceUsersManager';

interface AttendanceViewProps {
  googleScriptUrl: string;
  registrations: RegistrationRecord[];
  onExitToPublic: () => void;
}

const AUTO_REFRESH_INTERVAL_MS = 5000;

export function AttendanceView({
  googleScriptUrl,
  registrations,
  onExitToPublic,
}: AttendanceViewProps) {
  // Security: session & server-issued opaque authToken are held strictly in React memory (never localStorage/sessionStorage)
  const [session, setSession] = useState<AttendanceSession | null>(null);
  const [activeTab, setActiveTab] = useState<'attendance' | 'users'>('attendance');
  const [phase, setPhase] = useState<AttendancePhase>('going');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<AttendanceStatusFilter>('all');
  const [busFilter, setBusFilter] = useState<AttendanceBusFilter>('all');

  const [cloudMembers, setCloudMembers] = useState<AttendanceMember[]>([]);
  const [attendanceUsers, setAttendanceUsers] = useState<AttendanceUser[]>([]);
  const [localMarks, setLocalMarks] = useState<AttendanceMarksMap>(loadLocalAttendanceMarks);

  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [noticeError, setNoticeError] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [linkCopied, setLinkCopied] = useState(false);

  const isCloudConnected = isValidGoogleScriptUrl(googleScriptUrl);
  const inFlightToggleCountRef = useRef(0);
  const isPollingRef = useRef(false);
  const sessionRef = useRef<AttendanceSession | null>(session);
  sessionRef.current = session;

  const formatTimeNow = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')}`;
  };

  // Sync local attendance marks across tabs in local mode
  useEffect(() => {
    if (isCloudConnected) return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === ATTENDANCE_MARKS_STORAGE_KEY) {
        setLocalMarks(loadLocalAttendanceMarks());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isCloudConnected]);

  const fetchCloudAttendance = useCallback(
    async (authToken: string, silent = false) => {
      if (!isCloudConnected) return;
      if (silent && (inFlightToggleCountRef.current > 0 || isPollingRef.current)) return;

      isPollingRef.current = true;
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const res = await fetchAttendanceDataFromSheets(googleScriptUrl, authToken);
        if (sessionRef.current?.authToken !== authToken) return;

        if (!res.ok) {
          if (res.unauthorized) {
            setSession(null);
            setCloudMembers([]);
            setAttendanceUsers([]);
            setNoticeError('');
            return;
          }
          if (!silent) {
            setNoticeError(res.error || 'تعذر تحديث قائمة الحضور من Google Sheets.');
          }
          return;
        }

        if (res.user) {
          setSession((prev) => (prev ? { ...prev, user: res.user! } : prev));
        }
        if (Array.isArray(res.members) && inFlightToggleCountRef.current === 0) {
          setCloudMembers(res.members);
        }
        if (Array.isArray(res.attendanceUsers)) {
          setAttendanceUsers(res.attendanceUsers);
        }
        setNoticeError('');
        setLastSyncedAt(formatTimeNow());
      } catch {
        if (!silent) {
          setNoticeError('تعذر الاتصال بقاعدة البيانات لتحديث الحضور.');
        }
      } finally {
        isPollingRef.current = false;
        if (silent) {
          setIsRefreshing(false);
        } else {
          setIsLoading(false);
        }
      }
    },
    [googleScriptUrl, isCloudConnected]
  );

  // Automatic 5-second live polling in Cloud mode (ensures new registrations & sibling helper check-ins appear live)
  useEffect(() => {
    if (!session || !isCloudConnected) return;
    const token = session.authToken;

    const timerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchCloudAttendance(token, true);
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void fetchCloudAttendance(token, true);
      }
    };

    window.addEventListener('focus', handleResume);
    window.addEventListener('online', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      window.clearInterval(timerId);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('online', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [session, isCloudConnected, fetchCloudAttendance]);

  // Effective live members list:
  // - Cloud mode: server-authoritative members (polled every 5s + updated on every toggle)
  // - Local mode: computed directly from live `registrations` + `localMarks` (updates instantaneously!)
  const members = useMemo<AttendanceMember[]>(() => {
    if (!session) return [];
    if (isCloudConnected) return cloudMembers;
    return buildLocalAttendanceMembers(registrations, localMarks, session.user);
  }, [session, isCloudConnected, cloudMembers, registrations, localMarks]);

  const summary = useMemo<AttendanceSummary>(() => computeAttendanceSummary(members), [members]);

  const allowBusFilter = canUserAccessBusFilter(session?.user);
  const isSuperAdmin = canUserManageAttendanceUsers(session?.user);

  const filteredMembers = useMemo(() => {
    if (!session) return [];
    return filterAttendanceMembers(members, {
      user: session.user,
      phase,
      searchQuery: deferredSearch,
      statusFilter,
      busFilter,
    });
  }, [members, session, phase, deferredSearch, statusFilter, busFilter]);

  const colorMap = useMemo(() => {
    const map = new Map(COLOR_GROUP_LIST.map((item) => [item.key, item]));
    return map;
  }, []);

  const handleLogin = async (username: string, password: string): Promise<string | null> => {
    setNoticeError('');

    if (isCloudConnected) {
      const loginRes = await attendanceLoginInSheets(googleScriptUrl, username, password);
      if (!loginRes.ok || !loginRes.user || !loginRes.authToken) {
        const rawErr = loginRes.error || 'اسم المستخدم أو كلمة المرور غير صحيحة.';
        if (rawErr.includes('عملية غير معروفة: attendanceLogin')) {
          return 'يرجى تحديث كود Google Apps Script ونشر إصدار جديد (New version) لتفعيل نظام الحضور.';
        }
        return rawErr;
      }

      const nextSession: AttendanceSession = {
        user: loginRes.user,
        authToken: loginRes.authToken,
      };
      setSession(nextSession);
      setActiveTab('attendance');
      setPhase('going');
      setBusFilter('all');
      setStatusFilter('all');
      setSearchQuery('');
      await fetchCloudAttendance(loginRes.authToken, false);
      return null;
    }

    // Local preview / offline fallback mode
    const localUsers = await loadLocalAttendanceUsers();
    const enteredHash = await hashLocalPassword(password);
    const matched = localUsers.find(
      (u) =>
        u.username.toLowerCase() === username.toLowerCase() &&
        u.passwordHash === enteredHash &&
        u.active !== false
    );
    if (!matched) {
      return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    }

    const publicUser = toPublicAttendanceUser(matched);
    setSession({
      user: publicUser,
      authToken: `local_${matched.id}_${Date.now()}`,
    });
    if (publicUser.role === 'super_admin') {
      setAttendanceUsers(localUsers.map(toPublicAttendanceUser));
    } else {
      setAttendanceUsers([]);
    }
    setActiveTab('attendance');
    setPhase('going');
    setBusFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
    setLastSyncedAt(formatTimeNow());
    return null;
  };

  const handleLogout = async () => {
    const token = session?.authToken;
    setSession(null);
    setCloudMembers([]);
    setAttendanceUsers([]);
    setActiveTab('attendance');
    setPhase('going');
    setNoticeError('');
    if (isCloudConnected && token) {
      void attendanceLogoutInSheets(googleScriptUrl, token).catch(() => {});
    }
  };

  const handleToggleAttendance = async (member: AttendanceMember) => {
    if (!session) return;
    const currentVal = phase === 'going' ? member.going : member.returning;
    const nextPresent = !currentVal;
    const toggleKey = `${member.memberId}_${phase}`;

    setNoticeError('');

    if (!isCloudConnected) {
      setLocalMarks((prev) => {
        const existing = prev[member.memberId] ?? { going: false, returning: false };
        const updated: AttendanceMarksMap = {
          ...prev,
          [member.memberId]:
            phase === 'going'
              ? { ...existing, going: nextPresent }
              : { ...existing, returning: nextPresent },
        };
        saveLocalAttendanceMarks(updated);
        return updated;
      });
      setLastSyncedAt(formatTimeNow());
      return;
    }

    // Optimistic UI update for instant green highlight & counter refresh
    const previousMembers = cloudMembers;
    const optimistic = applyOptimisticAttendanceToggle(
      cloudMembers,
      member.memberId,
      phase,
      nextPresent
    );
    setCloudMembers(optimistic.members);
    setTogglingIds((prev) => ({ ...prev, [toggleKey]: true }));
    inFlightToggleCountRef.current += 1;

    try {
      const res = await toggleAttendanceInSheets(
        googleScriptUrl,
        session.authToken,
        member.memberId,
        phase,
        nextPresent
      );
      if (!res.ok) {
        if (res.unauthorized) {
          setSession(null);
          return;
        }
        setCloudMembers(previousMembers);
        setNoticeError(res.error || 'تعذر حفظ حالة الحضور — يرجى المحاولة مرة أخرى.');
        return;
      }

      if (Array.isArray(res.members)) {
        setCloudMembers(res.members);
      }
      if (Array.isArray(res.attendanceUsers)) {
        setAttendanceUsers(res.attendanceUsers);
      }
      setLastSyncedAt(formatTimeNow());
    } catch {
      setCloudMembers(previousMembers);
      setNoticeError('تعذر الاتصال بالسيرفر لحفظ الحضور.');
    } finally {
      inFlightToggleCountRef.current = Math.max(0, inFlightToggleCountRef.current - 1);
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[toggleKey];
        return next;
      });
    }
  };

  const handleAddAttendanceUser = async (input: {
    displayName: string;
    newUsername: string;
    newPassword: string;
    scope: AttendanceScope;
  }): Promise<string | null> => {
    if (!session || session.user.role !== 'super_admin') {
      return 'هذه الصلاحية مخصصة لميخائيل إدور فقط.';
    }

    if (isCloudConnected) {
      const res = await addAttendanceUserInSheets(googleScriptUrl, session.authToken, input);
      if (!res.ok) {
        if (res.unauthorized) setSession(null);
        return res.error || 'تعذر إضافة المسؤول الجديد.';
      }
      if (Array.isArray(res.attendanceUsers)) {
        setAttendanceUsers(res.attendanceUsers);
      }
      return null;
    }

    const users = await loadLocalAttendanceUsers();
    const exists = users.some((u) => u.username.toLowerCase() === input.newUsername.toLowerCase());
    if (exists) {
      return 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.';
    }
    const passwordHash = await hashLocalPassword(input.newPassword);
    const now = new Date();
    const createdAt = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    users.push({
      id: `usr_${Date.now()}`,
      displayName: input.displayName,
      username: input.newUsername.toLowerCase(),
      passwordHash,
      role: 'helper',
      scope: input.scope,
      active: true,
      createdAt,
    });
    saveLocalAttendanceUsers(users);
    setAttendanceUsers(users.map(toPublicAttendanceUser));
    return null;
  };

  const handleUpdateAttendanceUser = async (input: {
    userId: string;
    displayName?: string;
    newPassword?: string;
    scope?: AttendanceScope;
    active?: boolean;
  }): Promise<string | null> => {
    if (!session || session.user.role !== 'super_admin') {
      return 'هذه الصلاحية مخصصة لميخائيل إدور فقط.';
    }

    if (isCloudConnected) {
      const res = await updateAttendanceUserInSheets(googleScriptUrl, session.authToken, input);
      if (!res.ok) {
        if (res.unauthorized) setSession(null);
        return res.error || 'تعذر تحديث بيانات المسؤول.';
      }
      if (Array.isArray(res.attendanceUsers)) {
        setAttendanceUsers(res.attendanceUsers);
      }
      return null;
    }

    const users = await loadLocalAttendanceUsers();
    let found = false;
    for (let i = 0; i < users.length; i++) {
      if (users[i].id === input.userId) {
        if (input.displayName) users[i].displayName = input.displayName;
        if (input.newPassword) {
          users[i].passwordHash = await hashLocalPassword(input.newPassword);
        }
        if (users[i].role !== 'super_admin' && input.scope) {
          users[i].scope = input.scope;
        }
        if (users[i].role !== 'super_admin' && typeof input.active === 'boolean') {
          users[i].active = input.active;
        }
        found = true;
        break;
      }
    }
    if (!found) return 'المستخدم غير موجود.';
    saveLocalAttendanceUsers(users);
    setAttendanceUsers(users.map(toPublicAttendanceUser));
    return null;
  };

  const handleDeleteAttendanceUser = async (userId: string): Promise<string | null> => {
    if (!session || session.user.role !== 'super_admin') {
      return 'هذه الصلاحية مخصصة لميخائيل إدور فقط.';
    }

    if (isCloudConnected) {
      const res = await deleteAttendanceUserInSheets(googleScriptUrl, session.authToken, userId);
      if (!res.ok) {
        if (res.unauthorized) setSession(null);
        return res.error || 'تعذر حذف المستخدم.';
      }
      if (Array.isArray(res.attendanceUsers)) {
        setAttendanceUsers(res.attendanceUsers);
      }
      return null;
    }

    const users = await loadLocalAttendanceUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) return 'المستخدم غير موجود.';
    if (target.role === 'super_admin') {
      return 'لا يمكن حذف حساب المسؤول الرئيسي (ميخائيل إدور).';
    }
    const filtered = users.filter((u) => u.id !== userId);
    saveLocalAttendanceUsers(filtered);
    setAttendanceUsers(filtered.map(toPublicAttendanceUser));
    return null;
  };

  const handleCopyAttendanceLink = async () => {
    const url = buildAttendanceUrl(window.location.origin, window.location.pathname);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setLinkCopied(false);
    }
  };

  if (!session) {
    return (
      <AttendanceLoginGate
        isCloudConnected={isCloudConnected}
        onLogin={handleLogin}
        onExitToPublic={onExitToPublic}
      />
    );
  }

  const activePresentCount = phase === 'going' ? summary.goingPresent : summary.returnPresent;
  const activeAbsentCount = phase === 'going' ? summary.goingAbsent : summary.returnAbsent;
  const attendancePct =
    summary.total > 0 ? Math.round((activePresentCount / summary.total) * 100) : 0;

  return (
    <div className="space-y-6 pb-16 pt-6 md:pt-8">
      {/* Top Identity & Actions Bar */}
      <div className="flex flex-col gap-4 border-b border-[#E4DDD2] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EDF8FA] px-2.5 py-1 text-xs font-bold text-[#0B5D6B]">
              <Shield className="h-3.5 w-3.5" />
              <span>{session.user.displayName}</span>
            </span>
            <span className="rounded-md border border-[#E4DDD2] bg-white px-2.5 py-1 text-xs font-semibold text-[#5C5349]">
              {getAttendanceRoleBadgeLabel(session.user)}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-[#1E1A16] sm:text-3xl">
            نظام حضور الباصات — الذهاب والعودة
          </h1>
          {lastSyncedAt && (
            <p className="mt-1 text-xs text-[#6B6155]">
              آخر تحديث:{' '}
              <span className="font-mono-num font-semibold text-[#1E1A16]">{lastSyncedAt}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={() => {
              if (isCloudConnected) {
                void fetchCloudAttendance(session.authToken, false);
              } else {
                setLocalMarks(loadLocalAttendanceMarks());
                setLastSyncedAt(formatTimeNow());
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4CBBF] bg-white px-3.5 py-2 text-xs font-bold text-[#1E1A16] transition-colors hover:bg-[#F5F1E9] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#0B7285] ${isLoading || isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>تحديث القائمة</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => void handleCopyAttendanceLink()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#0B7285]/40 bg-[#EDF8FA] px-3.5 py-2 text-xs font-bold text-[#0B5D6B] transition-colors hover:bg-[#DDF1F5] whitespace-nowrap cursor-pointer"
            >
              {linkCopied ? (
                <Check className="h-4 w-4 text-emerald-700" />
              ) : (
                <Copy className="h-4 w-4 text-[#0B7285]" />
              )}
              <span>{linkCopied ? 'تم نسخ رابط الحضور' : 'نسخ رابط الحضور'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل خروج</span>
          </button>
        </div>
      </div>

      {/* Super Admin Tabs (Strictly hidden from helpers) */}
      {isSuperAdmin && (
        <div
          role="tablist"
          aria-label="أقسام نظام الحضور"
          className="inline-flex flex-wrap gap-2 rounded-xl border border-[#E4DDD2] bg-white p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'attendance'}
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'attendance'
                ? 'bg-[#1E1A16] text-white'
                : 'text-[#5C5349] hover:bg-[#F5F1E9]'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>كشف الحضور ({summary.total})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'bg-[#0B7285] text-white'
                : 'text-[#5C5349] hover:bg-[#F5F1E9]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>إدارة مسؤولي الحضور ({attendanceUsers.length})</span>
          </button>
        </div>
      )}

      {noticeError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{noticeError}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeError('')}
            aria-label="إغلاق التنبيه"
            className="rounded-md p-1 hover:bg-red-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {activeTab === 'users' && isSuperAdmin ? (
        <AttendanceUsersManager
          users={attendanceUsers}
          onAddUser={handleAddAttendanceUser}
          onUpdateUser={handleUpdateAttendanceUser}
          onDeleteUser={handleDeleteAttendanceUser}
        />
      ) : (
        <div className="space-y-6">
          {/* Phase Switcher: Going vs Returning */}
          <div
            role="radiogroup"
            aria-label="مرحلة التحضير"
            className="grid grid-cols-2 gap-3 rounded-xl border border-[#E4DDD2] bg-white p-2"
          >
            <button
              type="button"
              role="radio"
              aria-checked={phase === 'going'}
              onClick={() => setPhase('going')}
              className={`flex min-h-[52px] items-center justify-center gap-2.5 rounded-lg px-4 py-3 text-sm font-extrabold transition-all cursor-pointer ${
                phase === 'going'
                  ? 'bg-[#0B7285] text-white shadow-xs'
                  : 'bg-transparent text-[#5C5349] hover:bg-[#F5F1E9]'
              }`}
            >
              <Bus className="h-5 w-5 shrink-0" />
              <span>الذهاب (المشية)</span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-bold tabular-nums ${
                  phase === 'going' ? 'bg-white/20 text-white' : 'bg-[#EFEAE1] text-[#1E1A16]'
                }`}
              >
                {summary.goingPresent}/{summary.total}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={phase === 'returning'}
              onClick={() => setPhase('returning')}
              className={`flex min-h-[52px] items-center justify-center gap-2.5 rounded-lg px-4 py-3 text-sm font-extrabold transition-all cursor-pointer ${
                phase === 'returning'
                  ? 'bg-[#9A5B25] text-white shadow-xs'
                  : 'bg-transparent text-[#5C5349] hover:bg-[#F5F1E9]'
              }`}
            >
              <Home className="h-5 w-5 shrink-0" />
              <span>العودة (الرجعة)</span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-bold tabular-nums ${
                  phase === 'returning' ? 'bg-white/20 text-white' : 'bg-[#EFEAE1] text-[#1E1A16]'
                }`}
              >
                {summary.returnPresent}/{summary.total}
              </span>
            </button>
          </div>

          {/* Live Summary Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-4 sm:p-5">
              <p className="text-xs font-bold text-[#6B6155]">إجمالي الركاب</p>
              <div className="mt-2 flex items-baseline justify-between">
                <p
                  data-testid="attendance-total-count"
                  className="font-mono-num text-3xl font-extrabold text-[#1E1A16] tabular-nums"
                >
                  {summary.total}
                </p>
                <span className="font-mono-num text-xs font-bold text-[#0B7285] tabular-nums">
                  {attendancePct}% حضور
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFEAE1]">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${attendancePct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-emerald-900">دخلوا الباص (حاضر)</p>
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              </div>
              <p
                data-testid="attendance-present-count"
                className="mt-2 font-mono-num text-3xl font-extrabold text-emerald-800 tabular-nums"
              >
                {activePresentCount}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                {phase === 'going' ? 'مرحلة الذهاب (المشية)' : 'مرحلة العودة (الرجعة)'}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-amber-900">لسه ما دخلوش (غائب)</p>
                <Clock className="h-5 w-5 text-amber-600" />
              </div>
              <p
                data-testid="attendance-absent-count"
                className="mt-2 font-mono-num text-3xl font-extrabold text-amber-900 tabular-nums"
              >
                {activeAbsentCount}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-amber-800">
                {activeAbsentCount === 0 && summary.total > 0
                  ? 'الجميع داخل الباص!'
                  : 'في انتظار التحضير'}
              </p>
            </div>
          </div>

          {/* Per-Bus Quick Breakdown (only for Super Admin or General Scope) */}
          {allowBusFilter && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex items-center justify-between rounded-xl border border-[#E4DDD2] bg-white px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-[#5C5349]">الباص الأول</p>
                  <p className="text-[11px] text-[#7A6F63]">
                    حاضر {phase === 'going' ? summary.bus1.goingPresent : summary.bus1.returnPresent}{' '}
                    من {summary.bus1.total}
                  </p>
                </div>
                <span className="rounded-lg bg-[#EDF8FA] px-3 py-1 font-mono-num text-sm font-extrabold text-[#0B5D6B] tabular-nums">
                  {phase === 'going' ? summary.bus1.goingPresent : summary.bus1.returnPresent}/
                  {summary.bus1.total}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E4DDD2] bg-white px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-[#5C5349]">الباص الثاني</p>
                  <p className="text-[11px] text-[#7A6F63]">
                    حاضر {phase === 'going' ? summary.bus2.goingPresent : summary.bus2.returnPresent}{' '}
                    من {summary.bus2.total}
                  </p>
                </div>
                <span className="rounded-lg bg-[#FAF4EC] px-3 py-1 font-mono-num text-sm font-extrabold text-[#7C4518] tabular-nums">
                  {phase === 'going' ? summary.bus2.goingPresent : summary.bus2.returnPresent}/
                  {summary.bus2.total}
                </span>
              </div>

              {summary.servants.total > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-[#E4DDD2] bg-white px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-[#5C5349]">الخدام</p>
                    <p className="text-[11px] text-[#7A6F63]">
                      حاضر{' '}
                      {phase === 'going'
                        ? summary.servants.goingPresent
                        : summary.servants.returnPresent}{' '}
                      من {summary.servants.total}
                    </p>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-3 py-1 font-mono-num text-sm font-extrabold text-emerald-800 tabular-nums">
                    {phase === 'going'
                      ? summary.servants.goingPresent
                      : summary.servants.returnPresent}
                    /{summary.servants.total}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Search & Filters Bar */}
          <div className="rounded-xl border border-[#E4DDD2] bg-white p-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A6F63]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="ابحث بالاسم أو رقم الهاتف"
                placeholder="ابحث فوراً بالاسم الثلاثي أو رقم الهاتف..."
                className="w-full rounded-lg border border-[#D4CBBF] bg-[#FAF8F4] py-2.5 pl-10 pr-10 text-sm text-[#1E1A16] focus:border-[#0B7285] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#7A6F63] hover:bg-[#EFEAE1] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Status Filter */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="فلتر حالة الحضور">
                {(
                  [
                    { key: 'all', label: `الكل (${summary.total})` },
                    { key: 'present', label: `دخل الباص ✓ (${activePresentCount})` },
                    { key: 'absent', label: `لسه ما دخلش ⏳ (${activeAbsentCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStatusFilter(item.key)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      statusFilter === item.key
                        ? 'bg-[#1E1A16] text-white'
                        : 'border border-[#D4CBBF] bg-white text-[#5C5349] hover:bg-[#F5F1E9]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Bus Filter (Strictly visible ONLY for super_admin or scope === 'all') */}
              {allowBusFilter && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="فلتر الباص">
                  {(
                    [
                      { key: 'all', label: 'كل الباصات' },
                      { key: 'bus1', label: 'الباص الأول' },
                      { key: 'bus2', label: 'الباص الثاني' },
                      ...(summary.servants.total > 0
                        ? ([{ key: 'servants', label: 'الخدام' }] as const)
                        : []),
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setBusFilter(item.key)}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        busFilter === item.key
                          ? 'bg-[#0B7285] text-white'
                          : 'border border-[#D4CBBF] bg-white text-[#5C5349] hover:bg-[#F5F1E9]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Members List */}
          {isLoading && members.length === 0 ? (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-10 text-center">
              <RefreshCw className="mx-auto h-6 w-6 animate-spin text-[#0B7285]" />
              <p className="mt-3 text-sm font-bold text-[#5C5349]">جارٍ تحميل كشف الركاب...</p>
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-10 text-center">
              <p className="font-display text-base font-extrabold text-[#1E1A16]">
                لا توجد أسماء مطابقة للبحث أو الفلتر الحالي
              </p>
              <p className="mt-1 text-xs text-[#6B6155]">
                جرّب مسح كلمة البحث أو اختيار «الكل» لعرض جميع الأسماء المتاحة في نطاق صلاحيتك.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredMembers.map((member) => {
                const isPresent = phase === 'going' ? member.going : member.returning;
                const toggleKey = `${member.memberId}_${phase}`;
                const isBusy = Boolean(togglingIds[toggleKey]);
                const colorInfo = member.colorGroup ? colorMap.get(member.colorGroup) : undefined;

                return (
                  <div
                    key={member.memberId}
                    data-testid={`attendance-card-${member.memberId}`}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-all ${
                      isPresent
                        ? 'border-emerald-400 bg-emerald-50/80 shadow-xs'
                        : 'border-[#E4DDD2] bg-white hover:border-[#C9BEB0]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-extrabold text-[#1E1A16] break-words">
                          {member.name}
                        </h3>
                        {member.isServant && (
                          <span className="rounded-md border border-[#9A5B25]/30 bg-[#FAF4EC] px-2 py-0.5 text-[11px] font-bold text-[#7C4518]">
                            خادم
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        {member.bus && (
                          <span className="rounded-md border border-[#D4CBBF] bg-[#FAF8F4] px-2 py-0.5 text-[#1E1A16]">
                            {LABELS.buses[member.bus]}
                          </span>
                        )}

                        {colorInfo && (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 ${colorInfo.badgeClass}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${colorInfo.swatchClass}`} />
                            <span>{colorInfo.label}</span>
                          </span>
                        )}

                        <span
                          className={`rounded-md border px-2 py-0.5 ${
                            member.paid
                              ? 'border-emerald-200 bg-emerald-100/80 text-emerald-800'
                              : 'border-amber-200 bg-amber-100/80 text-amber-900'
                          }`}
                        >
                          {member.paid ? 'مدفوع' : 'لم يدفع'}
                        </span>
                      </div>

                      {member.phone && (
                        <a
                          href={`tel:${member.phone}`}
                          dir="ltr"
                          className="inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold text-[#5C5349] hover:text-[#0B7285]"
                        >
                          <Phone className="h-3.5 w-3.5 text-[#0B7285]" />
                          <span>{member.phone}</span>
                        </a>
                      )}
                    </div>

                    {/* Large Touch-Friendly Attendance Toggle Checkbox */}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isPresent}
                      aria-label={`${isPresent ? 'إلغاء حضور' : 'تسجيل حضور'} ${member.name} في ${
                        phase === 'going' ? 'الذهاب' : 'العودة'
                      }`}
                      disabled={isBusy}
                      onClick={() => void handleToggleAttendance(member)}
                      className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border-2 transition-all cursor-pointer disabled:opacity-60 ${
                        isPresent
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                          : 'border-[#C9BEB0] bg-[#FAF8F4] text-[#7A6F63] hover:border-[#0B7285] hover:bg-[#EDF8FA]'
                      }`}
                    >
                      <Check
                        className={`h-6 w-6 transition-transform ${
                          isPresent ? 'scale-100 stroke-[3]' : 'scale-75 opacity-30'
                        }`}
                      />
                      <span className="text-[10px] font-extrabold leading-none">
                        {isPresent ? 'حاضر' : 'تحضير'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
