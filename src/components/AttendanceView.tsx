import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Bus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  History,
  Home,
  LogOut,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_ACTIVE_ROUNDS_STORAGE_KEY,
  ATTENDANCE_MARKS_STORAGE_KEY,
  ATTENDANCE_ROUNDS_STORAGE_KEY,
  COLOR_GROUP_LIST,
  LABELS,
  type AttendanceActiveRounds,
  type AttendanceMember,
  type AttendancePhase,
  type AttendanceRoundArchive,
  type AttendanceScope,
  type AttendanceSession,
  type AttendanceSummary,
  type AttendanceUser,
  type BusKey,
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
  resetAttendancePhaseInSheets,
  toggleAttendanceInSheets,
  updateAttendanceUserInSheets,
} from '../services/sheetsApi';
import {
  applyOptimisticAttendanceToggle,
  buildLocalAttendanceMembers,
  buildWhatsAppContactUrl,
  canUserAccessBusFilter,
  canUserAccessMember,
  canUserManageAttendanceUsers,
  canUserResetPhase,
  canUserTakePhase,
  canUserViewPhones,
  computeAttendanceSummary,
  createDefaultAttendanceActiveRounds,
  filterAttendanceMembers,
  filterRoundsForUser,
  formatPhoneForTel,
  getAllowedPhasesForUser,
  getAttendancePhasesLabel,
  getAttendanceRoleBadgeLabel,
  getCrossBusAttendanceInfo,
  getDefaultPhaseForUser,
  getOtherBusKey,
  hashLocalPassword,
  isOtherBusPassenger,
  loadLocalActiveRounds,
  loadLocalAttendanceMarks,
  loadLocalAttendanceRounds,
  loadLocalAttendanceUsers,
  resetLocalAttendancePhase,
  saveLocalActiveRounds,
  saveLocalAttendanceMarks,
  saveLocalAttendanceRounds,
  saveLocalAttendanceUsers,
  toPublicAttendanceUser,
  type AttendanceBusFilter,
  type AttendanceMarksMap,
  type AttendanceStatusFilter,
} from '../utils/attendance';
import { AttendanceLoginGate } from './AttendanceLoginGate';
import { AttendanceRoundsModal, ResetAttendanceConfirmModal } from './AttendanceRoundsModal';
import { AttendanceUsersManager } from './AttendanceUsersManager';
import { WhatsAppChooserModal, WhatsAppOfficialIcon } from './WhatsAppChooserModal';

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
  const [showOtherBusPanel, setShowOtherBusPanel] = useState(false);

  const [cloudMembers, setCloudMembers] = useState<AttendanceMember[]>([]);
  const [cloudRounds, setCloudRounds] = useState<AttendanceRoundArchive[]>([]);
  const [cloudActiveRounds, setCloudActiveRounds] = useState<AttendanceActiveRounds>(
    createDefaultAttendanceActiveRounds
  );
  const [attendanceUsers, setAttendanceUsers] = useState<AttendanceUser[]>([]);
  const [localMarks, setLocalMarks] = useState<AttendanceMarksMap>(loadLocalAttendanceMarks);
  const [localRounds, setLocalRounds] = useState<AttendanceRoundArchive[]>(loadLocalAttendanceRounds);
  const [localActiveRounds, setLocalActiveRounds] = useState<AttendanceActiveRounds>(
    loadLocalActiveRounds
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isResettingPhase, setIsResettingPhase] = useState(false);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [noticeError, setNoticeError] = useState('');
  const [roundSuccessMsg, setRoundSuccessMsg] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [whatsAppTarget, setWhatsAppTarget] = useState<{ name: string; phone: string } | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showRoundsModal, setShowRoundsModal] = useState(false);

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

  // Keep active phase aligned if Super Admin updates the logged-in helper's permissions live
  useEffect(() => {
    if (!session) return;
    if (!canUserTakePhase(session.user, phase)) {
      setPhase(getDefaultPhaseForUser(session.user));
    }
  }, [session, phase]);

  // Sync local attendance marks & rounds across tabs in local mode
  useEffect(() => {
    if (isCloudConnected) return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === ATTENDANCE_MARKS_STORAGE_KEY) {
        setLocalMarks(loadLocalAttendanceMarks());
      } else if (e.key === ATTENDANCE_ROUNDS_STORAGE_KEY) {
        setLocalRounds(loadLocalAttendanceRounds());
      } else if (e.key === ATTENDANCE_ACTIVE_ROUNDS_STORAGE_KEY) {
        setLocalActiveRounds(loadLocalActiveRounds());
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
            setCloudRounds([]);
            setCloudActiveRounds(createDefaultAttendanceActiveRounds());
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
        if (Array.isArray(res.rounds)) {
          setCloudRounds(res.rounds);
        }
        if (res.activeRounds) {
          setCloudActiveRounds(res.activeRounds);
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

  // Automatic 5-second live polling in Cloud mode (ensures new registrations & cross-bus check-ins appear live)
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

  // All accessible members (for bus-scoped helpers, includes both buses to support cross-bus check-in)
  const allMembers = useMemo<AttendanceMember[]>(() => {
    if (!session) return [];
    if (isCloudConnected) return cloudMembers;
    return buildLocalAttendanceMembers(registrations, localMarks, session.user);
  }, [session, isCloudConnected, cloudMembers, registrations, localMarks]);

  // Primary manifest members (strictly the user's own scope)
  const primaryMembers = useMemo<AttendanceMember[]>(() => {
    if (!session) return [];
    return allMembers.filter((m) => canUserAccessMember(session.user, m));
  }, [allMembers, session]);

  const summary = useMemo<AttendanceSummary>(
    () => computeAttendanceSummary(primaryMembers),
    [primaryMembers]
  );

  const allowBusFilter = canUserAccessBusFilter(session?.user);
  const isSuperAdmin = canUserManageAttendanceUsers(session?.user);
  const showPhones = canUserViewPhones(session?.user);
  const canResetCurrentPhase = canUserResetPhase(session?.user, phase);
  const activeRounds = isCloudConnected ? cloudActiveRounds : localActiveRounds;
  const visibleRounds = useMemo<AttendanceRoundArchive[]>(() => {
    if (!session) return [];
    if (isCloudConnected) return cloudRounds;
    return filterRoundsForUser(localRounds, session.user);
  }, [session, isCloudConnected, cloudRounds, localRounds]);
  const allowedPhases = useMemo(() => getAllowedPhasesForUser(session?.user), [session?.user]);
  const isBusScopedHelper = Boolean(
    session &&
      session.user.role === 'helper' &&
      (session.user.scope === 'bus1' || session.user.scope === 'bus2')
  );
  const helperBus: BusKey | null = isBusScopedHelper ? (session!.user.scope as BusKey) : null;
  const otherBus: BusKey | null = session ? getOtherBusKey(session.user.scope) : null;

  const filteredMembers = useMemo(() => {
    if (!session) return [];
    return filterAttendanceMembers(allMembers, {
      user: session.user,
      phase,
      searchQuery: deferredSearch,
      statusFilter,
      busFilter,
      mode: 'primary',
    });
  }, [allMembers, session, phase, deferredSearch, statusFilter, busFilter]);

  // Other-bus members matching search OR shown when the bus-scoped helper opens the cross-bus panel
  const otherBusMembers = useMemo(() => {
    if (!session || !isBusScopedHelper) return [];
    return filterAttendanceMembers(allMembers, {
      user: session.user,
      phase,
      searchQuery: deferredSearch,
      statusFilter: 'all',
      busFilter: 'all',
      mode: 'other_bus',
    });
  }, [allMembers, session, isBusScopedHelper, phase, deferredSearch]);

  // Other-bus passengers who physically boarded THIS helper's bus in the active phase
  const crossBusBoardedHere = useMemo(() => {
    if (!session || !helperBus) return [];
    return allMembers.filter((m) => {
      if (!isOtherBusPassenger(session.user, m)) return false;
      const info = getCrossBusAttendanceInfo(m, phase);
      return info.isPresent && info.recordedBus === helperBus;
    });
  }, [allMembers, session, helperBus, phase]);

  // Own-bus passengers who were checked in on the OTHER bus in the active phase
  const crossBusOutCount = useMemo(() => {
    if (!session || !otherBus) return 0;
    return primaryMembers.filter((m) => {
      const info = getCrossBusAttendanceInfo(m, phase);
      return info.isCrossBus && info.recordedBus === otherBus;
    }).length;
  }, [primaryMembers, session, otherBus, phase]);

  const colorMap = useMemo(() => {
    return new Map(COLOR_GROUP_LIST.map((item) => [item.key, item]));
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
      setPhase(getDefaultPhaseForUser(loginRes.user));
      setBusFilter('all');
      setStatusFilter('all');
      setSearchQuery('');
      setShowOtherBusPanel(false);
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
    setPhase(getDefaultPhaseForUser(publicUser));
    setBusFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
    setShowOtherBusPanel(false);
    setLastSyncedAt(formatTimeNow());
    return null;
  };

  const handleLogout = async () => {
    const token = session?.authToken;
    setSession(null);
    setCloudMembers([]);
    setCloudRounds([]);
    setCloudActiveRounds(createDefaultAttendanceActiveRounds());
    setAttendanceUsers([]);
    setActiveTab('attendance');
    setPhase('going');
    setShowOtherBusPanel(false);
    setShowResetModal(false);
    setShowRoundsModal(false);
    setNoticeError('');
    setRoundSuccessMsg('');
    if (isCloudConnected && token) {
      void attendanceLogoutInSheets(googleScriptUrl, token).catch(() => {});
    }
  };

  const handleToggleAttendance = async (
    member: AttendanceMember,
    boardedBusOverride?: BusKey
  ) => {
    if (!session) return;
    if (!canUserTakePhase(session.user, phase)) {
      setNoticeError(
        phase === 'going'
          ? 'ليس لديك صلاحية تسجيل حضور مرحلة الذهاب (المشية).'
          : 'ليس لديك صلاحية تسجيل حضور مرحلة العودة (الرجعة).'
      );
      return;
    }

    const currentVal = phase === 'going' ? member.going : member.returning;
    const nextPresent = !currentVal;
    const effectiveBoardedBus: BusKey | undefined = nextPresent
      ? boardedBusOverride ?? helperBus ?? (member.bus || undefined)
      : undefined;
    const toggleKey = `${member.memberId}_${phase}`;

    setNoticeError('');

    if (!isCloudConnected) {
      setLocalMarks((prev) => {
        const existing = prev[member.memberId] ?? { going: false, returning: false };
        const updated: AttendanceMarksMap = {
          ...prev,
          [member.memberId]:
            phase === 'going'
              ? {
                  ...existing,
                  going: nextPresent,
                  goingBus: nextPresent ? effectiveBoardedBus ?? member.bus : '',
                }
              : {
                  ...existing,
                  returning: nextPresent,
                  returnBus: nextPresent ? effectiveBoardedBus ?? member.bus : '',
                },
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
      nextPresent,
      effectiveBoardedBus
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
        nextPresent,
        effectiveBoardedBus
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
      if (Array.isArray(res.rounds)) {
        setCloudRounds(res.rounds);
      }
      if (res.activeRounds) {
        setCloudActiveRounds(res.activeRounds);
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

  const handleConfirmResetPhase = async (input: {
    targetScope: AttendanceScope;
    label: string;
  }) => {
    if (!session) return;
    if (!canUserResetPhase(session.user, phase)) {
      setNoticeError('ليس لديك صلاحية تفريغ الحضور لهذه المرحلة.');
      setShowResetModal(false);
      return;
    }

    setNoticeError('');
    setRoundSuccessMsg('');
    setIsResettingPhase(true);
    inFlightToggleCountRef.current += 1;

    try {
      const phaseLabel = phase === 'going' ? 'الذهاب (المشية)' : 'العودة (الرجعة)';

      if (isCloudConnected) {
        const res = await resetAttendancePhaseInSheets(googleScriptUrl, session.authToken, {
          phase,
          targetScope: input.targetScope,
          label: input.label,
        });
        if (!res.ok) {
          if (res.unauthorized) {
            setSession(null);
            setShowResetModal(false);
            return;
          }
          const rawErr = res.error || 'تعذر تفريغ الحضور وحفظ الجولة السابقة.';
          if (rawErr.includes('عملية غير معروفة: resetAttendancePhase')) {
            setNoticeError(
              'يرجى تحديث كود Google Apps Script ونشر إصدار جديد (New version) لتفعيل ميزة تفريغ وحفظ النداءات.'
            );
          } else {
            setNoticeError(rawErr);
          }
          setShowResetModal(false);
          return;
        }

        if (Array.isArray(res.members)) {
          setCloudMembers(res.members);
        }
        if (Array.isArray(res.rounds)) {
          setCloudRounds(res.rounds);
        }
        if (res.activeRounds) {
          setCloudActiveRounds(res.activeRounds);
        }
        if (Array.isArray(res.attendanceUsers)) {
          setAttendanceUsers(res.attendanceUsers);
        }
        const savedRoundNo = res.archivedRound?.roundNumber ?? 1;
        setRoundSuccessMsg(
          `تم حفظ النداء #${savedRoundNo} (${phaseLabel}) في سجل النداءات السابقة بشكل دائم، وبدأ النداء #${savedRoundNo + 1} الآن.`
        );
        setLastSyncedAt(formatTimeNow());
        setShowResetModal(false);
        return;
      }

      // Local mode: immutable archive + clear only chosen phase & scope
      const effectiveScope: AttendanceScope =
        session.user.role === 'super_admin' || session.user.scope === 'all'
          ? input.targetScope
          : session.user.scope;

      const result = resetLocalAttendancePhase({
        registrations,
        marks: localMarks,
        activeRounds: localActiveRounds,
        existingRounds: localRounds,
        phase,
        targetScope: effectiveScope,
        archivedBy: session.user.displayName,
        label: input.label,
      });

      saveLocalAttendanceMarks(result.nextMarks);
      saveLocalAttendanceRounds(result.nextRounds);
      saveLocalActiveRounds(result.nextActiveRounds);
      setLocalMarks(result.nextMarks);
      setLocalRounds(result.nextRounds);
      setLocalActiveRounds(result.nextActiveRounds);
      setRoundSuccessMsg(
        `تم حفظ النداء #${result.archive.roundNumber} (${phaseLabel}) في سجل النداءات السابقة بشكل دائم، وبدأ النداء #${result.archive.roundNumber + 1} الآن.`
      );
      setLastSyncedAt(formatTimeNow());
      setShowResetModal(false);
    } catch {
      setNoticeError('تعذر الاتصال بالسيرفر لتفريغ الحضور وحفظ الجولة السابقة.');
    } finally {
      inFlightToggleCountRef.current = Math.max(0, inFlightToggleCountRef.current - 1);
      setIsResettingPhase(false);
    }
  };

  const handleAddAttendanceUser = async (input: {
    displayName: string;
    newUsername: string;
    newPassword: string;
    scope: AttendanceScope;
    canViewPhones: boolean;
    canTakeGoing: boolean;
    canTakeReturning: boolean;
    canResetAttendance: boolean;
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
      canViewPhones: Boolean(input.canViewPhones),
      canTakeGoing: Boolean(input.canTakeGoing),
      canTakeReturning: Boolean(input.canTakeReturning),
      canResetAttendance: Boolean(input.canResetAttendance),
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
    canViewPhones?: boolean;
    canTakeGoing?: boolean;
    canTakeReturning?: boolean;
    canResetAttendance?: boolean;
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
        if (users[i].role !== 'super_admin') {
          if (input.scope) users[i].scope = input.scope;
          if (typeof input.canViewPhones === 'boolean') {
            users[i].canViewPhones = input.canViewPhones;
          }
          if (typeof input.canTakeGoing === 'boolean') {
            users[i].canTakeGoing = input.canTakeGoing;
          }
          if (typeof input.canTakeReturning === 'boolean') {
            users[i].canTakeReturning = input.canTakeReturning;
          }
          if (typeof input.canResetAttendance === 'boolean') {
            users[i].canResetAttendance = input.canResetAttendance;
          }
          if (typeof input.active === 'boolean') {
            users[i].active = input.active;
          }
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

  const renderMemberCard = (member: AttendanceMember, isOtherBusContext = false) => {
    const crossInfo = getCrossBusAttendanceInfo(member, phase);
    const isPresent = crossInfo.isPresent;
    const toggleKey = `${member.memberId}_${phase}`;
    const isBusy = Boolean(togglingIds[toggleKey]);
    const colorInfo = member.colorGroup ? colorMap.get(member.colorGroup) : undefined;
    const telHref = showPhones && member.phone ? formatPhoneForTel(member.phone) : null;
    const waHref = showPhones && member.phone ? buildWhatsAppContactUrl(member.phone) : null;
    const canToggleCurrentPhase = canUserTakePhase(session.user, phase);

    const boardedHereInOtherContext = Boolean(
      isOtherBusContext && isPresent && helperBus && crossInfo.recordedBus === helperBus
    );

    return (
      <div
        key={`${isOtherBusContext ? 'other_' : ''}${member.memberId}`}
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

          {/* Cross-Bus Attendance Notice Badge */}
          {crossInfo.isCrossBus && (
            <div
              data-testid={`cross-bus-badge-${member.memberId}`}
              className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-900"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                {boardedHereInOtherContext && helperBus
                  ? `مسجل في ${member.bus ? LABELS.buses[member.bus] : ''} — حاضر في ${LABELS.buses[helperBus]}`
                  : crossInfo.crossBusLabel}
              </span>
            </div>
          )}

          {/* Phone & WhatsApp Contact Actions (Strictly permission-gated) */}
          {showPhones && member.phone && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span
                dir="ltr"
                className="font-mono-num text-xs font-semibold text-[#5C5349]"
              >
                {member.phone}
              </span>

              {telHref && (
                <a
                  href={telHref}
                  aria-label={`اتصال هاتفي بـ ${member.name}`}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#0B7285]/35 bg-[#EDF8FA] px-2.5 py-1 text-[11px] font-bold text-[#0B5D6B] transition-colors hover:bg-[#DDF1F5]"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>اتصال</span>
                </a>
              )}

              {waHref && (
                <button
                  type="button"
                  onClick={() => setWhatsAppTarget({ name: member.name, phone: member.phone })}
                  aria-label={`تواصل واتساب مع ${member.name}`}
                  className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[#1FA855] bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition-colors hover:bg-[#1EBE5D] cursor-pointer"
                >
                  <WhatsAppOfficialIcon className="h-4 w-4 shrink-0" />
                  <span>واتساب</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Large Touch-Friendly Attendance Toggle Checkbox */}
        <button
          type="button"
          role="checkbox"
          aria-checked={isPresent}
          aria-label={`${isPresent ? 'إلغاء حضور' : 'تسجيل حضور'} ${member.name} في ${
            phase === 'going' ? 'الذهاب' : 'العودة'
          }${isOtherBusContext && helperBus ? ` (${LABELS.buses[helperBus]})` : ''}`}
          disabled={isBusy || !canToggleCurrentPhase}
          onClick={() =>
            void handleToggleAttendance(
              member,
              isOtherBusContext && helperBus ? helperBus : undefined
            )
          }
          className={`flex h-14 min-w-[58px] shrink-0 flex-col items-center justify-center rounded-xl border-2 px-2 transition-all cursor-pointer disabled:opacity-50 ${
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
            {isPresent ? 'حاضر' : isOtherBusContext ? 'تحضير هنا' : 'تحضير'}
          </span>
        </button>
      </div>
    );
  };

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
            {!isSuperAdmin && (
              <span className="rounded-md border border-[#9A5B25]/30 bg-[#FAF4EC] px-2.5 py-1 text-xs font-bold text-[#7C4518]">
                {getAttendancePhasesLabel(session.user)}
              </span>
            )}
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
                setLocalRounds(loadLocalAttendanceRounds());
                setLocalActiveRounds(loadLocalActiveRounds());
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
          {/* Phase Switcher: renders ONLY phases granted to this user */}
          <div
            role="radiogroup"
            aria-label="مرحلة التحضير"
            className={`grid gap-3 rounded-xl border border-[#E4DDD2] bg-white p-2 ${
              allowedPhases.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {allowedPhases.includes('going') && (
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
            )}

            {allowedPhases.includes('returning') && (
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
            )}
          </div>

          {/* Active Round Bar: Unlimited Multi-Round Reset + Permanent History */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E4DDD2] bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono-num text-xs font-extrabold text-white ${
                  phase === 'going' ? 'bg-[#0B7285]' : 'bg-[#9A5B25]'
                }`}
              >
                {helperBus ? (
                  <span>النداء #{activeRounds[phase][helperBus]}</span>
                ) : activeRounds[phase].bus1 === activeRounds[phase].bus2 ? (
                  <span>النداء #{activeRounds[phase].bus1}</span>
                ) : (
                  <span>
                    الباص 1: #{activeRounds[phase].bus1} • الباص 2: #{activeRounds[phase].bus2}
                  </span>
                )}
              </span>
              <span className="text-xs font-bold text-[#1E1A16]">
                {phase === 'going' ? 'الذهاب (المشية)' : 'العودة (الرجعة)'}
              </span>
              <span className="text-[11px] text-[#6B6155]">
                • يمكن أخذ الحضور أكثر من مرة مع حفظ كل نداء سابق بشكل دائم
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRoundsModal(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4CBBF] bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#1E1A16] transition-colors hover:bg-[#EFEAE1] cursor-pointer"
              >
                <History className="h-3.5 w-3.5 text-[#0B7285]" />
                <span>سجل النداءات السابقة</span>
                <span className="rounded-md bg-[#E4DDD2] px-1.5 py-0.5 font-mono-num text-[11px] font-extrabold text-[#1E1A16]">
                  {visibleRounds.length}
                </span>
              </button>

              {canResetCurrentPhase && (
                <button
                  type="button"
                  disabled={isResettingPhase}
                  onClick={() => setShowResetModal(true)}
                  data-testid="reset-attendance-phase-btn"
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold text-white transition-colors cursor-pointer disabled:opacity-60 ${
                    phase === 'going'
                      ? 'bg-[#0B7285] hover:bg-[#095C6B]'
                      : 'bg-[#9A5B25] hover:bg-[#7F4A1E]'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>تفريغ وبدء نداء جديد</span>
                </button>
              )}
            </div>
          </div>

          {roundSuccessMsg && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>{roundSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setRoundSuccessMsg('')}
                aria-label="إغلاق الإشعار"
                className="rounded-md p-1 hover:bg-emerald-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Live Summary Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-4 sm:p-5">
              <p className="text-xs font-bold text-[#6B6155]">
                {helperBus ? `إجمالي ركاب ${LABELS.buses[helperBus]}` : 'إجمالي الركاب'}
              </p>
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
                {crossBusOutCount > 0 && otherBus
                  ? `منهم ${crossBusOutCount} حضر في ${LABELS.buses[otherBus]}`
                  : phase === 'going'
                    ? 'مرحلة الذهاب (المشية)'
                    : 'مرحلة العودة (الرجعة)'}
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
                aria-label={showPhones ? 'ابحث بالاسم أو رقم الهاتف' : 'ابحث بالاسم'}
                placeholder={
                  showPhones
                    ? 'ابحث فوراً بالاسم الثلاثي أو رقم الهاتف...'
                    : 'ابحث فوراً بالاسم الثلاثي...'
                }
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

              {/* Cross-Bus Check-in Toggle for bus-scoped helpers */}
              {isBusScopedHelper && otherBus && helperBus && (
                <button
                  type="button"
                  aria-expanded={showOtherBusPanel}
                  onClick={() => setShowOtherBusPanel((prev) => !prev)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    showOtherBusPanel
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>
                    {showOtherBusPanel
                      ? `إخفاء ركاب ${LABELS.buses[otherBus]}`
                      : `تحضير راكب من ${LABELS.buses[otherBus]}`}
                  </span>
                  {crossBusBoardedHere.length > 0 && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono-num text-[11px] font-extrabold ${
                        showOtherBusPanel ? 'bg-white/20 text-white' : 'bg-amber-200/80 text-amber-950'
                      }`}
                    >
                      +{crossBusBoardedHere.length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Primary Members List */}
          {isLoading && allMembers.length === 0 ? (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-10 text-center">
              <RefreshCw className="mx-auto h-6 w-6 animate-spin text-[#0B7285]" />
              <p className="mt-3 text-sm font-bold text-[#5C5349]">جارٍ تحميل كشف الركاب...</p>
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-8 text-center">
              <p className="font-display text-base font-extrabold text-[#1E1A16]">
                لا توجد أسماء مطابقة في {helperBus ? LABELS.buses[helperBus] : 'القائمة الحالية'}
              </p>
              <p className="mt-1 text-xs text-[#6B6155]">
                {isBusScopedHelper && otherBus && deferredSearch.trim()
                  ? `إذا كان الراكب مسجلاً في ${LABELS.buses[otherBus]} ستجد اسمه في القسم التالي بالأسفل لتسجيل حضوره هنا.`
                  : 'جرّب مسح كلمة البحث أو اختيار «الكل» لعرض جميع الأسماء.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredMembers.map((member) => renderMemberCard(member, false))}
            </div>
          )}

          {/* Cross-Bus Riders Boarded Here (summary list when panel is closed) */}
          {isBusScopedHelper &&
            helperBus &&
            otherBus &&
            !showOtherBusPanel &&
            !deferredSearch.trim() &&
            crossBusBoardedHere.length > 0 && (
              <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-amber-700" />
                  <h2 className="font-display text-sm font-extrabold text-amber-950">
                    ركاب من {LABELS.buses[otherBus]} تم تحضيرهم في {LABELS.buses[helperBus]} (
                    {crossBusBoardedHere.length})
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {crossBusBoardedHere.map((member) => renderMemberCard(member, true))}
                </div>
              </section>
            )}

          {/* Other-Bus Search / Manual Cross-Bus Check-in Section (for bus-scoped helpers) */}
          {isBusScopedHelper &&
            helperBus &&
            otherBus &&
            (showOtherBusPanel || (deferredSearch.trim() !== '' && otherBusMembers.length > 0)) && (
              <section
                data-testid="other-bus-checkin-section"
                className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/50 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-3">
                  <div className="flex items-center gap-2">
                    <ArrowLeftRight className="h-4 w-4 text-amber-700" />
                    <div>
                      <h2 className="font-display text-sm font-extrabold text-amber-950">
                        ركاب مسجلون في {LABELS.buses[otherBus]} — تحضير في {LABELS.buses[helperBus]}
                      </h2>
                      <p className="text-[11px] text-amber-900/80">
                        عند تحضير أي راكب من هنا، سيظهر لمسؤول {LABELS.buses[otherBus]} أنه تم أخذ حضوره في{' '}
                        {LABELS.buses[helperBus]} مع تفعيل مربع الحضور تلقائياً.
                      </p>
                    </div>
                  </div>
                </div>

                {otherBusMembers.length === 0 ? (
                  <p className="py-4 text-center text-xs font-bold text-amber-900">
                    لا توجد أسماء مطابقة في {LABELS.buses[otherBus]}.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {otherBusMembers.map((member) => renderMemberCard(member, true))}
                  </div>
                )}
              </section>
            )}
        </div>
      )}

      <WhatsAppChooserModal
        target={whatsAppTarget}
        onClose={() => setWhatsAppTarget(null)}
      />

      <ResetAttendanceConfirmModal
        isOpen={showResetModal}
        phase={phase}
        user={session.user}
        activeRounds={activeRounds}
        isSubmitting={isResettingPhase}
        onClose={() => setShowResetModal(false)}
        onConfirm={handleConfirmResetPhase}
      />

      <AttendanceRoundsModal
        isOpen={showRoundsModal}
        rounds={visibleRounds}
        initialPhase={phase}
        onClose={() => setShowRoundsModal(false)}
      />
    </div>
  );
}
