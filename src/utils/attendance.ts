import {
  ATTENDANCE_MARKS_STORAGE_KEY,
  ATTENDANCE_USERS_STORAGE_KEY,
  LABELS,
  type AttendanceMember,
  type AttendancePhase,
  type AttendanceRole,
  type AttendanceScope,
  type AttendanceSummary,
  type AttendanceUser,
  type BusKey,
  type ColorGroupKey,
  type RecipientKey,
  type RegistrationRecord,
} from '../types/trip';
import {
  getMemberBus,
  getMemberColor,
  normalizeArabicText,
  normalizeColorGroupKey,
  normalizeDigits,
} from './validation';

export type AttendanceStatusFilter = 'all' | 'present' | 'absent';
export type AttendanceBusFilter = 'all' | 'bus1' | 'bus2' | 'servants';

export interface AttendanceMarkEntry {
  going: boolean;
  returning: boolean;
  goingBus?: BusKey | '';
  returnBus?: BusKey | '';
}

export interface AttendanceMarksMap {
  [memberId: string]: AttendanceMarkEntry;
}

export interface StoredLocalAttendanceUser extends AttendanceUser {
  passwordHash: string;
}

const DEFAULT_LOCAL_SUPER_ADMIN_USER = 'mekhail';
const DEFAULT_LOCAL_SUPER_ADMIN_PASS = 'Mekhail@2026';

/**
 * Attendance system entry point in Admin Panel is strictly visible to Mekhail Edwar only.
 */
export function canViewAttendanceManagement(organizer: RecipientKey | null | undefined): boolean {
  return organizer === 'mekhail';
}

export function canUserManageAttendanceUsers(
  user: Pick<AttendanceUser, 'role'> | null | undefined
): boolean {
  return user?.role === 'super_admin';
}

export function canUserAccessBusFilter(
  user: Pick<AttendanceUser, 'role' | 'scope'> | null | undefined
): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || user.scope === 'all';
}

export function canUserViewPhones(
  user: Pick<AttendanceUser, 'role' | 'canViewPhones'> | null | undefined
): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || Boolean(user.canViewPhones);
}

export function canUserTakePhase(
  user: Pick<AttendanceUser, 'role' | 'canTakeGoing' | 'canTakeReturning'> | null | undefined,
  phase: AttendancePhase
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  return phase === 'going' ? Boolean(user.canTakeGoing) : Boolean(user.canTakeReturning);
}

export function getAllowedPhasesForUser(
  user: Pick<AttendanceUser, 'role' | 'canTakeGoing' | 'canTakeReturning'> | null | undefined
): AttendancePhase[] {
  if (!user) return [];
  if (user.role === 'super_admin') return ['going', 'returning'];
  const phases: AttendancePhase[] = [];
  if (user.canTakeGoing) phases.push('going');
  if (user.canTakeReturning) phases.push('returning');
  return phases;
}

export function getDefaultPhaseForUser(
  user: Pick<AttendanceUser, 'role' | 'canTakeGoing' | 'canTakeReturning'> | null | undefined
): AttendancePhase {
  const allowed = getAllowedPhasesForUser(user);
  return allowed[0] ?? 'going';
}

export function getOtherBusKey(scope: AttendanceScope): BusKey | null {
  if (scope === 'bus1') return 'bus2';
  if (scope === 'bus2') return 'bus1';
  return null;
}

export function canUserAccessMember(
  user: Pick<AttendanceUser, 'role' | 'scope'>,
  member: Pick<AttendanceMember, 'bus' | 'isServant'>
): boolean {
  if (user.role === 'super_admin' || user.scope === 'all') return true;
  if (member.isServant || !member.bus) return false;
  return member.bus === user.scope;
}

/**
 * Checks whether a member belongs to the other bus (for cross-bus check-in by a bus-scoped helper).
 */
export function isOtherBusPassenger(
  user: Pick<AttendanceUser, 'role' | 'scope'>,
  member: Pick<AttendanceMember, 'bus' | 'isServant'>
): boolean {
  if (user.role === 'super_admin' || user.scope === 'all') return false;
  if (member.isServant || !member.bus) return false;
  const otherBus = getOtherBusKey(user.scope);
  return Boolean(otherBus && member.bus === otherBus);
}

/**
 * Resolves cross-bus attendance status for a member in a given phase.
 */
export function getCrossBusAttendanceInfo(
  member: Pick<AttendanceMember, 'bus' | 'going' | 'returning' | 'goingBus' | 'returnBus'>,
  phase: AttendancePhase
): {
  isPresent: boolean;
  recordedBus: BusKey | '';
  isCrossBus: boolean;
  crossBusLabel: string;
} {
  const isPresent = phase === 'going' ? member.going : member.returning;
  const recordedBus = phase === 'going' ? member.goingBus : member.returnBus;
  const isCrossBus = Boolean(isPresent && recordedBus && member.bus && recordedBus !== member.bus);
  const crossBusLabel =
    isCrossBus && recordedBus ? `تم أخذ حضوره في ${LABELS.buses[recordedBus]}` : '';
  return { isPresent, recordedBus, isCrossBus, crossBusLabel };
}

/**
 * Normalizes a phone string into strictly international digits (without +) for WhatsApp / Tel links.
 */
function normalizeInternationalPhoneDigits(rawPhone: string): string {
  const cleanDigits = normalizeDigits(String(rawPhone || '')).replace(/[^\d]/g, '');
  if (!cleanDigits || cleanDigits.length < 8) return '';

  // Remove leading 00 international prefix if present
  const stripped = cleanDigits.startsWith('00') ? cleanDigits.slice(2) : cleanDigits;

  // Egyptian mobile format: 01XXXXXXXXX (11 digits) -> 201XXXXXXXXX
  if (stripped.length === 11 && stripped.startsWith('01')) {
    return `20${stripped.slice(1)}`;
  }
  // Egyptian mobile without leading zero: 1XXXXXXXXX (10 digits) -> 201XXXXXXXXX
  if (stripped.length === 10 && stripped.startsWith('1')) {
    return `20${stripped}`;
  }
  // Already starts with country code (e.g. 201XXXXXXXXX)
  if (stripped.length >= 8 && stripped.length <= 15) {
    return stripped;
  }
  return '';
}

/**
 * Produces a safe `tel:+...` URI containing strictly `+` and ASCII digits, or null if invalid.
 */
export function formatPhoneForTel(rawPhone: string): string | null {
  const digits = normalizeInternationalPhoneDigits(rawPhone);
  if (!digits || !/^\d{8,15}$/.test(digits)) return null;
  return `tel:+${digits}`;
}

export type WhatsAppAppVariant = 'whatsapp' | 'business' | 'web';
export type WhatsAppPlatform = 'android' | 'ios' | 'desktop';

/**
 * Detects whether the current browser is Android, iOS, or Desktop for WhatsApp app deep-linking.
 */
export function detectWhatsAppPlatform(userAgent?: string): WhatsAppPlatform {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

/**
 * Produces a safe `https://wa.me/<digits>` URL containing strictly ASCII digits, or null if invalid.
 */
export function buildWhatsAppContactUrl(rawPhone: string): string | null {
  const digits = normalizeInternationalPhoneDigits(rawPhone);
  if (!digits || !/^\d{8,15}$/.test(digits)) return null;
  return `https://wa.me/${digits}`;
}

/**
 * Produces a safe WhatsApp or WhatsApp Business link tailored to Android, iOS, or Desktop.
 * Uses strictly validated ASCII digits to prevent any unsafe URI injection.
 */
export function buildWhatsAppVariantUrl(
  rawPhone: string,
  variant: WhatsAppAppVariant,
  platform?: WhatsAppPlatform
): string | null {
  const digits = normalizeInternationalPhoneDigits(rawPhone);
  if (!digits || !/^\d{8,15}$/.test(digits)) return null;

  const webFallback = `https://wa.me/${digits}`;
  if (variant === 'web') return webFallback;

  const resolvedPlatform = platform ?? detectWhatsAppPlatform();
  if (resolvedPlatform === 'android') {
    const pkg = variant === 'business' ? 'com.whatsapp.w4b' : 'com.whatsapp';
    return `intent://send?phone=${digits}#Intent;scheme=whatsapp;package=${pkg};S.browser_fallback_url=${encodeURIComponent(
      webFallback
    )};end`;
  }

  if (resolvedPlatform === 'ios') {
    const scheme = variant === 'business' ? 'whatsapp-smb' : 'whatsapp';
    return `${scheme}://send?phone=${digits}`;
  }

  // Desktop browsers: open official WhatsApp Web / API universal links
  return variant === 'business'
    ? `https://api.whatsapp.com/send?phone=${digits}`
    : webFallback;
}

export function getAttendanceRoleBadgeLabel(user: Pick<AttendanceUser, 'role' | 'scope'>): string {
  if (user.role === 'super_admin') return 'تحكم كامل — مسؤول رئيسي';
  if (user.scope === 'bus1') return 'مسؤول الباص الأول';
  if (user.scope === 'bus2') return 'مسؤول الباص الثاني';
  return 'مسؤول حضور عام (كل الباصات)';
}

export function getAttendanceScopeLabel(scope: AttendanceScope): string {
  if (scope === 'bus1') return 'الباص الأول';
  if (scope === 'bus2') return 'الباص الثاني';
  return 'كل الباصات (عام)';
}

export function getAttendancePhasesLabel(
  user: Pick<AttendanceUser, 'role' | 'canTakeGoing' | 'canTakeReturning'>
): string {
  if (user.role === 'super_admin' || (user.canTakeGoing && user.canTakeReturning)) {
    return 'الذهاب + العودة';
  }
  if (user.canTakeGoing) return 'الذهاب (المشية) فقط';
  if (user.canTakeReturning) return 'العودة (الرجعة) فقط';
  return 'بدون صلاحية تحضير';
}

export function normalizeBusValue(raw: unknown): BusKey | '' {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();
  if (lower === 'bus1' || s === 'الباص الأول' || s === 'البص الأول') return 'bus1';
  if (lower === 'bus2' || s === 'الباص الثاني' || s === 'البص الثاني') return 'bus2';
  return '';
}

export function normalizeAttendanceColorValue(raw: unknown): ColorGroupKey | '' {
  const s = String(raw || '').trim();
  if (!s || s === '—' || s === '-') return '';
  const lower = s.toLowerCase();
  if (lower === 'pink' || s === 'وردي' || lower === 'red' || s === 'أحمر') return 'pink';
  if (lower === 'black' || s === 'أسود' || lower === 'blue' || s === 'أزرق') return 'black';
  if (lower === 'yellow' || s === 'أصفر') return 'yellow';
  if (lower === 'green' || s === 'أخضر') return 'green';
  return normalizeColorGroupKey(s);
}

export function normalizeAttendanceUser(raw: unknown): AttendanceUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = String(obj.id || '').trim();
  const username = String(obj.username || '').trim().toLowerCase();
  if (!id || !username) return null;
  const role: AttendanceRole = obj.role === 'super_admin' ? 'super_admin' : 'helper';
  const rawScope = String(obj.scope || 'all').trim().toLowerCase();
  const scope: AttendanceScope =
    rawScope === 'bus1' || rawScope === 'bus2' || rawScope === 'all' ? rawScope : 'all';

  return {
    id,
    displayName: String(obj.displayName || username).trim(),
    username,
    role,
    scope: role === 'super_admin' ? 'all' : scope,
    canViewPhones: role === 'super_admin' ? true : Boolean(obj.canViewPhones),
    canTakeGoing: role === 'super_admin' ? true : obj.canTakeGoing !== false,
    canTakeReturning: role === 'super_admin' ? true : obj.canTakeReturning !== false,
    active: obj.active !== false,
    createdAt: String(obj.createdAt || '').trim(),
  };
}

export function normalizeAttendanceMember(raw: unknown): AttendanceMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const memberId = String(obj.memberId || '').trim();
  if (!memberId) return null;
  const roleInGroup = String(obj.roleInGroup || '').trim();
  const bus = normalizeBusValue(obj.bus);
  const colorGroup = normalizeAttendanceColorValue(obj.colorGroup);
  const isServant = Boolean(obj.isServant) || roleInGroup === 'خادم' || (!bus && !colorGroup);
  const going = Boolean(obj.going);
  const returning = Boolean(obj.returning);
  const parsedGoingBus = normalizeBusValue(obj.goingBus);
  const parsedReturnBus = normalizeBusValue(obj.returnBus);

  return {
    memberId,
    regId: String(obj.regId || '').trim(),
    name: String(obj.name || '').trim(),
    phone: String(obj.phone || '').trim(),
    roleInGroup: roleInGroup || (isServant ? 'خادم' : 'رئيسي'),
    isServant,
    bus,
    colorGroup,
    paid: Boolean(obj.paid),
    going,
    returning,
    goingBus: going ? parsedGoingBus || bus : '',
    returnBus: returning ? parsedReturnBus || bus : '',
  };
}

export function computeAttendanceSummary(members: AttendanceMember[]): AttendanceSummary {
  let goingPresent = 0;
  let returnPresent = 0;
  const bus1 = { total: 0, goingPresent: 0, returnPresent: 0 };
  const bus2 = { total: 0, goingPresent: 0, returnPresent: 0 };
  const servants = { total: 0, goingPresent: 0, returnPresent: 0 };

  for (const m of members) {
    if (m.going) goingPresent += 1;
    if (m.returning) returnPresent += 1;

    if (m.bus === 'bus1') {
      bus1.total += 1;
      if (m.going) bus1.goingPresent += 1;
      if (m.returning) bus1.returnPresent += 1;
    } else if (m.bus === 'bus2') {
      bus2.total += 1;
      if (m.going) bus2.goingPresent += 1;
      if (m.returning) bus2.returnPresent += 1;
    } else if (m.isServant) {
      servants.total += 1;
      if (m.going) servants.goingPresent += 1;
      if (m.returning) servants.returnPresent += 1;
    }
  }

  return {
    total: members.length,
    goingPresent,
    goingAbsent: members.length - goingPresent,
    returnPresent,
    returnAbsent: members.length - returnPresent,
    bus1,
    bus2,
    servants,
  };
}

export function applyOptimisticAttendanceToggle(
  members: AttendanceMember[],
  memberId: string,
  phase: AttendancePhase,
  present: boolean,
  boardedBus?: BusKey | ''
): { members: AttendanceMember[]; summary: AttendanceSummary } {
  const nextMembers = members.map((m) => {
    if (m.memberId !== memberId) return m;
    const resolvedBus: BusKey | '' = present ? (boardedBus || m.bus) : '';
    return phase === 'going'
      ? { ...m, going: present, goingBus: resolvedBus }
      : { ...m, returning: present, returnBus: resolvedBus };
  });
  return {
    members: nextMembers,
    summary: computeAttendanceSummary(nextMembers),
  };
}

export function filterAttendanceMembers(
  members: AttendanceMember[],
  options: {
    user: Pick<AttendanceUser, 'role' | 'scope' | 'canViewPhones'>;
    phase: AttendancePhase;
    searchQuery: string;
    statusFilter: AttendanceStatusFilter;
    busFilter: AttendanceBusFilter;
    mode?: 'primary' | 'other_bus';
  }
): AttendanceMember[] {
  const { user, phase, searchQuery, statusFilter, busFilter, mode = 'primary' } = options;
  const allowBusFilter = canUserAccessBusFilter(user);
  const allowPhoneSearch = canUserViewPhones(user);
  const effectiveBusFilter: AttendanceBusFilter = allowBusFilter ? busFilter : 'all';

  const trimmedQuery = searchQuery.trim();
  const normQuery = normalizeArabicText(trimmedQuery);
  const digitQuery = normalizeDigits(trimmedQuery);

  return members.filter((m) => {
    if (mode === 'other_bus') {
      if (!isOtherBusPassenger(user, m)) return false;
    } else {
      if (!canUserAccessMember(user, m)) return false;
    }

    if (mode === 'primary') {
      if (effectiveBusFilter === 'bus1' && m.bus !== 'bus1') return false;
      if (effectiveBusFilter === 'bus2' && m.bus !== 'bus2') return false;
      if (effectiveBusFilter === 'servants' && !m.isServant) return false;

      const isPresent = phase === 'going' ? m.going : m.returning;
      if (statusFilter === 'present' && !isPresent) return false;
      if (statusFilter === 'absent' && isPresent) return false;
    }

    if (trimmedQuery) {
      const nameMatch = normQuery ? normalizeArabicText(m.name).includes(normQuery) : false;
      const memberDigits = allowPhoneSearch ? normalizeDigits(m.phone) : '';
      const phoneMatch =
        allowPhoneSearch && digitQuery.length >= 2 && memberDigits.includes(digitQuery);
      const regMatch = digitQuery.length >= 2 && String(m.regId).includes(digitQuery);
      if (!nameMatch && !phoneMatch && !regMatch) return false;
    }

    return true;
  });
}

export function buildLocalAttendanceMembers(
  registrations: RegistrationRecord[],
  marks: AttendanceMarksMap,
  user: Pick<AttendanceUser, 'role' | 'scope' | 'canViewPhones'>
): AttendanceMember[] {
  const list: AttendanceMember[] = [];
  const showPhones = canUserViewPhones(user);
  const isBusHelper = user.role === 'helper' && (user.scope === 'bus1' || user.scope === 'bus2');

  for (const reg of registrations) {
    if (reg.isTest) continue;
    for (const m of reg.members) {
      if (m.cancelled) continue;
      const isServant = Boolean(reg.isServant);
      // Bus-scoped helpers only see bus passengers (both buses for cross-bus check-in), not servants
      if (isBusHelper && isServant) continue;

      const bus = isServant ? '' : (getMemberBus(m, reg) ?? '');
      const colorGroup = isServant ? '' : (getMemberColor(m, reg) ?? '');
      const entry = marks[m.id];
      const going = Boolean(entry?.going);
      const returning = Boolean(entry?.returning);
      const goingBus: BusKey | '' = going ? (entry?.goingBus || bus) : '';
      const returnBus: BusKey | '' = returning ? (entry?.returnBus || bus) : '';

      const candidate: AttendanceMember = {
        memberId: m.id,
        regId: String(reg.id),
        name: m.name,
        phone: showPhones ? m.phone || '' : '',
        roleInGroup: isServant ? 'خادم' : m.isMain ? 'رئيسي' : 'مرافق',
        isServant,
        bus,
        colorGroup,
        paid: Boolean(m.paid),
        going,
        returning,
        goingBus,
        returnBus,
      };

      if (canUserAccessMember(user, candidate) || isOtherBusPassenger(user, candidate)) {
        list.push(candidate);
      }
    }
  }

  list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return list;
}

export async function hashLocalPassword(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`att_v1:${value}`);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return `fb_${hash}`;
}

export function loadLocalAttendanceMarks(): AttendanceMarksMap {
  try {
    const raw = localStorage.getItem(ATTENDANCE_MARKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as AttendanceMarksMap;
  } catch {
    return {};
  }
}

export function saveLocalAttendanceMarks(marks: AttendanceMarksMap): void {
  try {
    localStorage.setItem(ATTENDANCE_MARKS_STORAGE_KEY, JSON.stringify(marks));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadLocalAttendanceUsers(): Promise<StoredLocalAttendanceUser[]> {
  let users: StoredLocalAttendanceUser[] = [];
  let changed = false;
  try {
    const raw = localStorage.getItem(ATTENDANCE_USERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        users = parsed
          .filter(
            (item): item is StoredLocalAttendanceUser =>
              Boolean(item && typeof item === 'object' && item.id && item.username && item.passwordHash)
          )
          .map((item) => {
            const isSuper = item.role === 'super_admin';
            const normalized: StoredLocalAttendanceUser = {
              ...item,
              role: isSuper ? 'super_admin' : 'helper',
              scope: isSuper ? 'all' : item.scope,
              canViewPhones: isSuper ? true : Boolean(item.canViewPhones),
              canTakeGoing: isSuper ? true : item.canTakeGoing !== false,
              canTakeReturning: isSuper ? true : item.canTakeReturning !== false,
              active: item.active !== false,
            };
            if (
              normalized.canViewPhones !== item.canViewPhones ||
              normalized.canTakeGoing !== item.canTakeGoing ||
              normalized.canTakeReturning !== item.canTakeReturning
            ) {
              changed = true;
            }
            return normalized;
          });
      }
    }
  } catch {
    users = [];
  }

  const hasSuperAdmin = users.some((u) => u.role === 'super_admin');
  if (!hasSuperAdmin) {
    const passwordHash = await hashLocalPassword(DEFAULT_LOCAL_SUPER_ADMIN_PASS);
    const now = new Date();
    const createdAt = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    users.unshift({
      id: 'super_mekhail',
      displayName: 'ميخائيل إدور',
      username: DEFAULT_LOCAL_SUPER_ADMIN_USER,
      passwordHash,
      role: 'super_admin',
      scope: 'all',
      canViewPhones: true,
      canTakeGoing: true,
      canTakeReturning: true,
      active: true,
      createdAt,
    });
    changed = true;
  }

  if (changed) {
    saveLocalAttendanceUsers(users);
  }

  return users;
}

export function saveLocalAttendanceUsers(users: StoredLocalAttendanceUser[]): void {
  try {
    localStorage.setItem(ATTENDANCE_USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // ignore storage quota errors
  }
}

export function toPublicAttendanceUser(user: StoredLocalAttendanceUser): AttendanceUser {
  const isSuper = user.role === 'super_admin';
  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    role: user.role,
    scope: isSuper ? 'all' : user.scope,
    canViewPhones: isSuper ? true : Boolean(user.canViewPhones),
    canTakeGoing: isSuper ? true : user.canTakeGoing !== false,
    canTakeReturning: isSuper ? true : user.canTakeReturning !== false,
    active: user.active !== false,
    createdAt: user.createdAt,
  };
}

export function validateNewAttendanceUserInput(input: {
  displayName: string;
  newUsername: string;
  newPassword: string;
  scope: AttendanceScope;
  canTakeGoing?: boolean;
  canTakeReturning?: boolean;
}): string | null {
  const displayName = input.displayName.trim();
  const username = input.newUsername.trim().toLowerCase();
  const password = input.newPassword.trim();

  if (displayName.length < 2) {
    return 'يرجى كتابة اسم المسؤول (حرفين على الأقل).';
  }
  if (username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
    return 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية أو أرقام على الأقل بدون مسافات.';
  }
  if (password.length < 4) {
    return 'كلمة المرور يجب أن تكون 4 أحرف أو أرقام على الأقل.';
  }
  if (!['all', 'bus1', 'bus2'].includes(input.scope)) {
    return 'نطاق الصلاحية غير صحيح.';
  }
  const going = input.canTakeGoing !== false;
  const returning = input.canTakeReturning !== false;
  if (!going && !returning) {
    return 'يجب تفعيل صلاحية حضور الذهاب أو العودة على الأقل.';
  }
  return null;
}
