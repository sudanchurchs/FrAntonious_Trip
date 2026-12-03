import {
  BUS_CAPACITY,
  COLOR_GROUP_CAPACITY,
  type AttendanceActiveRounds,
  type AttendanceMember,
  type AttendancePhase,
  type AttendanceRoundArchive,
  type AttendanceScope,
  type AttendanceSummary,
  type AttendanceUser,
  type AvailabilityVisibility,
  type BusKey,
  type CapacityLimits,
  type ColorGroupKey,
  type DailyVisitRecord,
  type DeletedMemberRecord,
  type ManualUnavailableMap,
  type RegistrationRecord,
  type TripSettings,
  type VisitorAnalyticsData,
} from '../types/trip';
import {
  normalizeRegistrationRecord,
  type CapacityCounts,
} from '../utils/validation';
import {
  computeAttendanceSummary,
  normalizeAttendanceActiveRounds,
  normalizeAttendanceMember,
  normalizeAttendanceRoundArchive,
  normalizeAttendanceUser,
} from '../utils/attendance';
import { normalizeDeletedMemberRecord } from '../utils/deletedArchive';

export function normalizeTripSettings(raw?: unknown): TripSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const fallbackShow = obj.showAvailability !== false;
  const rawVis =
    obj.availabilityVisibility && typeof obj.availabilityVisibility === 'object'
      ? (obj.availabilityVisibility as Record<string, unknown>)
      : null;

  const pickBool = (primary: unknown, alias: unknown, fallback: boolean): boolean => {
    if (typeof primary === 'boolean') return primary;
    if (typeof alias === 'boolean') return alias;
    return fallback;
  };

  const availabilityVisibility: AvailabilityVisibility = rawVis
    ? {
        bus1: pickBool(rawVis.bus1, undefined, fallbackShow),
        bus2: pickBool(rawVis.bus2, undefined, fallbackShow),
        pink: pickBool(rawVis.pink, rawVis.red, fallbackShow),
        black: pickBool(rawVis.black, rawVis.blue, fallbackShow),
        yellow: pickBool(rawVis.yellow, undefined, fallbackShow),
        green: pickBool(rawVis.green, undefined, fallbackShow),
      }
    : {
        bus1: fallbackShow,
        bus2: fallbackShow,
        pink: fallbackShow,
        black: fallbackShow,
        yellow: fallbackShow,
        green: fallbackShow,
      };

  const rawManual =
    obj.manualUnavailable && typeof obj.manualUnavailable === 'object'
      ? (obj.manualUnavailable as Record<string, unknown>)
      : null;

  const manualUnavailable: ManualUnavailableMap = rawManual
    ? {
        bus1: pickBool(rawManual.bus1, undefined, false),
        bus2: pickBool(rawManual.bus2, undefined, false),
        pink: pickBool(rawManual.pink, rawManual.red, false),
        black: pickBool(rawManual.black, rawManual.blue, false),
        yellow: pickBool(rawManual.yellow, undefined, false),
        green: pickBool(rawManual.green, undefined, false),
      }
    : {
        bus1: false,
        bus2: false,
        pink: false,
        black: false,
        yellow: false,
        green: false,
      };

  const anyVisible =
    availabilityVisibility.bus1 ||
    availabilityVisibility.bus2 ||
    availabilityVisibility.pink ||
    availabilityVisibility.black ||
    availabilityVisibility.yellow ||
    availabilityVisibility.green;

  return {
    showAvailability: rawVis ? anyVisible : fallbackShow,
    registrationClosed: Boolean(obj.registrationClosed),
    availabilityVisibility,
    manualUnavailable,
  };
}

function toLimitInt(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

export function normalizeCapacityLimits(raw?: unknown): CapacityLimits | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const buses = (obj.buses ?? obj.busLimits) as Record<string, unknown> | undefined;
  const colors = (obj.colors ?? obj.colorLimits) as Record<string, unknown> | undefined;
  if (!buses && !colors) return undefined;

  return {
    buses: {
      bus1: toLimitInt(buses?.bus1, BUS_CAPACITY),
      bus2: toLimitInt(buses?.bus2, BUS_CAPACITY),
    },
    colors: {
      pink: toLimitInt(colors?.pink ?? colors?.red, COLOR_GROUP_CAPACITY),
      black: toLimitInt(colors?.black ?? colors?.blue, COLOR_GROUP_CAPACITY),
      yellow: toLimitInt(colors?.yellow, COLOR_GROUP_CAPACITY),
      green: toLimitInt(colors?.green, COLOR_GROUP_CAPACITY),
    },
  };
}

function normalizeAvailability(
  raw?: unknown,
  fallbackLimits?: CapacityLimits
): CapacityCounts | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const buses = obj.buses as
    | Record<string, { confirmed?: number; pending?: number; remaining?: number; limit?: number; isFull?: boolean }>
    | undefined;
  const colors = obj.colors as
    | Record<string, { confirmed?: number; pending?: number; remaining?: number; limit?: number; isFull?: boolean }>
    | undefined;
  if (!buses || !colors) return undefined;

  const rawBusLimits = obj.busLimits as Record<string, unknown> | undefined;
  const rawColorLimits = obj.colorLimits as Record<string, unknown> | undefined;

  const busLimits = {
    bus1: toLimitInt(rawBusLimits?.bus1 ?? buses.bus1?.limit, fallbackLimits?.buses.bus1 ?? BUS_CAPACITY),
    bus2: toLimitInt(rawBusLimits?.bus2 ?? buses.bus2?.limit, fallbackLimits?.buses.bus2 ?? BUS_CAPACITY),
  };

  const colorLimits = {
    pink: toLimitInt(
      rawColorLimits?.pink ?? rawColorLimits?.red ?? colors.pink?.limit ?? colors.red?.limit,
      fallbackLimits?.colors.pink ?? COLOR_GROUP_CAPACITY
    ),
    black: toLimitInt(
      rawColorLimits?.black ?? rawColorLimits?.blue ?? colors.black?.limit ?? colors.blue?.limit,
      fallbackLimits?.colors.black ?? COLOR_GROUP_CAPACITY
    ),
    yellow: toLimitInt(
      rawColorLimits?.yellow ?? colors.yellow?.limit,
      fallbackLimits?.colors.yellow ?? COLOR_GROUP_CAPACITY
    ),
    green: toLimitInt(
      rawColorLimits?.green ?? colors.green?.limit,
      fallbackLimits?.colors.green ?? COLOR_GROUP_CAPACITY
    ),
  };

  const normStat = (
    stat:
      | { confirmed?: number; pending?: number; remaining?: number; limit?: number; isFull?: boolean }
      | undefined,
    cap: number
  ) => {
    const confirmed = Number(stat?.confirmed ?? 0);
    const pending = Number(stat?.pending ?? 0);
    const limit = toLimitInt(stat?.limit, cap);
    const remaining =
      typeof stat?.remaining === 'number'
        ? Math.max(0, stat.remaining)
        : Math.max(0, limit - confirmed);
    const isFull = typeof stat?.isFull === 'boolean' ? stat.isFull : confirmed >= limit;
    return { confirmed, pending, remaining, limit, isFull };
  };

  return {
    buses: {
      bus1: normStat(buses.bus1, busLimits.bus1),
      bus2: normStat(buses.bus2, busLimits.bus2),
    },
    colors: {
      pink: normStat(colors.pink ?? colors.red, colorLimits.pink),
      black: normStat(colors.black ?? colors.blue, colorLimits.black),
      yellow: normStat(colors.yellow, colorLimits.yellow),
      green: normStat(colors.green, colorLimits.green),
    },
    busLimits,
    colorLimits,
  };
}

function normalizeAnalytics(raw?: unknown): VisitorAnalyticsData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const toNonNegInt = (val: unknown) => Math.max(0, Math.floor(Number(val) || 0));

  const trackedUnique = toNonNegInt(obj.trackedUnique);
  const trackedTotal = toNonNegInt(obj.trackedTotal);
  const baselineUnique = toNonNegInt(obj.baselineUnique);
  const baselineTotal = toNonNegInt(obj.baselineTotal);
  const grandUnique =
    typeof obj.grandUnique === 'number'
      ? toNonNegInt(obj.grandUnique)
      : trackedUnique + baselineUnique;
  const grandTotal =
    typeof obj.grandTotal === 'number'
      ? toNonNegInt(obj.grandTotal)
      : trackedTotal + baselineTotal;

  const now = new Date();
  const fallbackToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayDate =
    typeof obj.todayDate === 'string' && obj.todayDate.trim() ? obj.todayDate.trim() : fallbackToday;
  const todayUnique = toNonNegInt(obj.todayUnique);
  const todayTotal = toNonNegInt(obj.todayTotal);

  const daily: DailyVisitRecord[] = Array.isArray(obj.daily)
    ? obj.daily
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          date: String(item.date ?? '').trim(),
          unique: toNonNegInt(item.unique),
          total: toNonNegInt(item.total),
        }))
        .filter((item) => item.date !== '')
    : [];

  return {
    trackedUnique,
    trackedTotal,
    baselineUnique,
    baselineTotal,
    grandUnique,
    grandTotal,
    todayDate,
    todayUnique,
    todayTotal,
    daily,
  };
}

function normalizeApiResponse<T extends SheetsApiResponse>(data: T): T {
  const normalized: T = { ...data };
  if (Array.isArray(data.registrations)) {
    normalized.registrations = data.registrations.map(normalizeRegistrationRecord);
  }
  if (data.created) {
    normalized.created = normalizeRegistrationRecord(data.created);
  }
  if (data.data?.created) {
    normalized.data = {
      ...data.data,
      created: normalizeRegistrationRecord(data.data.created),
    };
  }
  const normalizedSettings = normalizeTripSettings(data.settings);
  if (normalizedSettings) {
    normalized.settings = normalizedSettings;
  }
  const normalizedCapacities = normalizeCapacityLimits(data.capacities);
  if (normalizedCapacities) {
    normalized.capacities = normalizedCapacities;
  }
  const normalizedAvailability = normalizeAvailability(data.availability, normalizedCapacities);
  if (normalizedAvailability) {
    normalized.availability = normalizedAvailability;
    if (!normalized.capacities) {
      normalized.capacities = {
        buses: normalizedAvailability.busLimits,
        colors: normalizedAvailability.colorLimits,
      };
    }
  }
  const normalizedAnalytics = normalizeAnalytics(data.analytics);
  if (normalizedAnalytics) {
    normalized.analytics = normalizedAnalytics;
  }
  if (typeof data.registrationClosed === 'boolean') {
    normalized.registrationClosed = data.registrationClosed;
  }
  if (Array.isArray(data.deletedArchive)) {
    normalized.deletedArchive = data.deletedArchive
      .map((item) => normalizeDeletedMemberRecord(item))
      .filter((item): item is DeletedMemberRecord => Boolean(item));
  }
  return normalized;
}

function toLegacyWireColor(color?: ColorGroupKey): string | undefined {
  if (!color) return color;
  if (color === 'pink') return 'red';
  if (color === 'black') return 'blue';
  return color;
}

export interface SheetsApiResponse {
  ok: boolean;
  success?: boolean;
  retryable?: boolean;
  duplicate?: boolean;
  registrationClosed?: boolean;
  error?: string;
  seqNo?: number;
  timestamp?: string;
  deletedCount?: number;
  remainingCount?: number;
  approvedCount?: number;
  skippedCount?: number;
  settings?: TripSettings;
  capacities?: CapacityLimits;
  availability?: CapacityCounts;
  stats?: Record<string, unknown>;
  analytics?: VisitorAnalyticsData;
  registrations?: RegistrationRecord[];
  deletedArchive?: DeletedMemberRecord[];
  created?: RegistrationRecord;
  data?: {
    seqNo?: number;
    timestamp?: string;
    created?: RegistrationRecord;
  };
}

export interface RetryableApiResult extends SheetsApiResponse {
  retriesUsed: number;
}

export type RetryStatusCallback = (attempt: number, maxRetries: number, delayMs: number) => void;

/**
 * Generates a unique, stable idempotency ID for each registration request.
 */
export function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Fetches all registrations (and live settings) from Google Sheets via Apps Script doGet.
 * Supports action=adminData (with secret) or action=list with cache-busting query param.
 */
export async function fetchRegistrationsFromSheets(
  scriptUrl: string,
  action: 'list' | 'adminData' = 'adminData',
  secret?: string
): Promise<SheetsApiResponse> {
  const separator = scriptUrl.includes('?') ? '&' : '?';
  const secretQuery = secret ? `&secret=${encodeURIComponent(secret)}` : '';
  const cacheBust = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const url = `${scriptUrl}${separator}action=${action}${secretQuery}&_t=${cacheBust}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`فشل الاتصال بقاعدة البيانات (HTTP ${response.status})`);
  }

  const data = (await response.json()) as SheetsApiResponse;
  return normalizeApiResponse({
    ...data,
    ok: Boolean(data.ok || data.success),
    success: Boolean(data.success || data.ok),
  });
}

/**
 * Lightweight real-time polling endpoint for public registration page.
 * GET ${API_URL}?action=availability&_t=${Date.now()}
 */
export async function fetchAvailabilityFromSheets(
  scriptUrl: string
): Promise<SheetsApiResponse> {
  const separator = scriptUrl.includes('?') ? '&' : '?';
  const url = `${scriptUrl}${separator}action=availability&_t=${Date.now()}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`فشل تحديث حالة الإتاحة (HTTP ${response.status})`);
  }

  const data = (await response.json()) as SheetsApiResponse;
  return normalizeApiResponse({
    ...data,
    ok: Boolean(data.ok || data.success),
    success: Boolean(data.success || data.ok),
  });
}

/**
 * High-concurrency POST with Exponential Backoff + Jitter and Idempotency support.
 * Retries automatically on network errors, HTTP 429, HTTP 5xx, temporary Apps Script
 * HTML throttle pages, or explicit `{ success: false, retryable: true }` responses.
 * Stops immediately on non-retryable business validation errors (e.g. bus/color full).
 */
export async function postWithRetry(
  scriptUrl: string,
  payload: Record<string, unknown>,
  onRetryStatus?: RetryStatusCallback,
  maxRetries = 8
): Promise<RetryableApiResult> {
  let attempt = 0;

  while (true) {
    try {
      const response = await fetch(scriptUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
      });

      const isTransientHttp = response.status === 429 || response.status >= 500;
      if (isTransientHttp) {
        if (attempt < maxRetries) {
          const delayMs =
            Math.min(5000, 400 * Math.pow(1.4, attempt)) + Math.random() * 600;
          attempt += 1;
          onRetryStatus?.(attempt, maxRetries, delayMs);
          await sleep(delayMs);
          continue;
        }
        return {
          ok: false,
          success: false,
          retryable: true,
          retriesUsed: attempt,
          error: `السيرفر مزدحم حالياً (HTTP ${response.status}) — يرجى المحاولة مرة أخرى.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          success: false,
          retriesUsed: attempt,
          error: `تعذر حفظ البيانات في Google Sheets (HTTP ${response.status})`,
        };
      }

      let rawData: SheetsApiResponse;
      try {
        rawData = (await response.json()) as SheetsApiResponse;
      } catch {
        // Apps Script occasionally returns an HTML throttle page under extreme concurrent bursts
        if (attempt < maxRetries) {
          const delayMs =
            Math.min(5000, 400 * Math.pow(1.4, attempt)) + Math.random() * 600;
          attempt += 1;
          onRetryStatus?.(attempt, maxRetries, delayMs);
          await sleep(delayMs);
          continue;
        }
        return {
          ok: false,
          success: false,
          retryable: true,
          retriesUsed: attempt,
          error: 'استجابة غير متوقعة من السيرفر أثناء الضغط العالي — يرجى المحاولة مرة أخرى.',
        };
      }

      const isSuccess = Boolean(rawData.success || rawData.ok);
      if (isSuccess) {
        return normalizeApiResponse({
          ...rawData,
          ok: true,
          success: true,
          retriesUsed: attempt,
        });
      }

      // Server explicitly signaled retryable lock/contention error
      if (rawData.retryable) {
        if (attempt < maxRetries) {
          const delayMs =
            Math.min(5000, 400 * Math.pow(1.4, attempt)) + Math.random() * 600;
          attempt += 1;
          onRetryStatus?.(attempt, maxRetries, delayMs);
          await sleep(delayMs);
          continue;
        }
        return {
          ...rawData,
          ok: false,
          success: false,
          retryable: true,
          retriesUsed: attempt,
          error:
            rawData.error ||
            'السيرفر مزدحم جداً حالياً — يرجى الضغط على تأكيد التسجيل مرة أخرى.',
        };
      }

      // Logical non-retryable validation error (e.g. "البص اتملا" / "القروب اكتمل") -> stop immediately
      return normalizeApiResponse({
        ...rawData,
        ok: false,
        success: false,
        retryable: false,
        retriesUsed: attempt,
      });
    } catch {
      // Network error / transient disconnect -> retry automatically with backoff + jitter
      if (attempt < maxRetries) {
        const delayMs =
          Math.min(5000, 400 * Math.pow(1.4, attempt)) + Math.random() * 600;
        attempt += 1;
        onRetryStatus?.(attempt, maxRetries, delayMs);
        await sleep(delayMs);
        continue;
      }

      return {
        ok: false,
        success: false,
        retryable: true,
        retriesUsed: attempt,
        error: 'تعذر الاتصال بالإنترنت بعد عدة محاولات — يرجى التحقق من الاتصال والمحاولة مجدداً.',
      };
    }
  }
}

export async function createRegistrationInSheets(
  scriptUrl: string,
  record: RegistrationRecord,
  requestId: string,
  onRetryStatus?: RetryStatusCallback,
  extra?: { isTest?: boolean; secret?: string }
): Promise<RetryableApiResult> {
  const result = await postWithRetry(
    scriptUrl,
    {
      action: 'register',
      requestId,
      recipient: record.recipient,
      paymentMethod: record.paymentMethod,
      isTest: Boolean(extra?.isTest ?? record.isTest),
      isServant: Boolean(record.isServant),
      isSpecialLink: Boolean(record.isSpecialLink),
      secret: extra?.secret ?? '',
      registration: {
        ...record,
        requestId,
        isTest: Boolean(extra?.isTest ?? record.isTest),
        isServant: Boolean(record.isServant),
        isSpecialLink: Boolean(record.isSpecialLink),
      },
    },
    onRetryStatus,
    8
  );

  // Seamless compatibility if the deployed Apps Script has not yet been redeployed with pink/black keys
  if (
    !result.ok &&
    typeof result.error === 'string' &&
    result.error.includes('اختيار القروب اللوني غير صحيح')
  ) {
    const legacyRecord = {
      ...record,
      colorGroup: toLegacyWireColor(record.colorGroup),
      members: record.members.map((m) => ({
        ...m,
        colorGroup: toLegacyWireColor(m.colorGroup ?? record.colorGroup),
      })),
    };
    return postWithRetry(
      scriptUrl,
      {
        action: 'register',
        requestId,
        isTest: Boolean(extra?.isTest ?? record.isTest),
        isServant: Boolean(record.isServant),
        isSpecialLink: Boolean(record.isSpecialLink),
        secret: extra?.secret ?? '',
        registration: {
          ...legacyRecord,
          requestId,
          isTest: Boolean(extra?.isTest ?? record.isTest),
          isServant: Boolean(record.isServant),
          isSpecialLink: Boolean(record.isSpecialLink),
        },
      },
      onRetryStatus,
      8
    );
  }

  return result;
}

export async function toggleMemberPaidInSheets(
  scriptUrl: string,
  regId: number,
  memberId: string
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'togglePaid', regId, memberId }, undefined, 4);
}

export async function toggleMemberCancelledInSheets(
  scriptUrl: string,
  regId: number,
  memberId: string
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'toggleCancelled', regId, memberId }, undefined, 4);
}

export async function approveAllInSheets(
  scriptUrl: string,
  regId: number
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'approveAll', regId }, undefined, 4);
}

export async function cancelAllInSheets(
  scriptUrl: string,
  regId: number
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'cancelAll', regId }, undefined, 4);
}

export async function deleteMemberInSheets(
  scriptUrl: string,
  secret: string,
  memberId: string
): Promise<RetryableApiResult> {
  return postWithRetry(
    scriptUrl,
    {
      action: 'deleteMember',
      secret,
      memberId,
    },
    undefined,
    4
  );
}

export async function deleteRegistrationInSheets(
  scriptUrl: string,
  secret: string,
  regId: number
): Promise<RetryableApiResult> {
  const result = await postWithRetry(
    scriptUrl,
    {
      action: 'deleteAll',
      secret,
      regId,
    },
    undefined,
    4
  );

  // Seamless fallback if deployed Apps Script has not yet been redeployed with deleteAll
  if (
    !result.ok &&
    typeof result.error === 'string' &&
    result.error.includes('عملية غير معروفة: deleteAll')
  ) {
    return postWithRetry(scriptUrl, { action: 'deleteReg', secret, regId }, undefined, 4);
  }

  return result;
}

export async function clearTestDataInSheets(
  scriptUrl: string,
  secret: string
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'clearTestData', secret }, undefined, 5);
}

export async function approveAllTestInSheets(
  scriptUrl: string,
  secret: string
): Promise<RetryableApiResult> {
  return postWithRetry(scriptUrl, { action: 'approveAllTest', secret }, undefined, 5);
}

/**
 * Updates live registration page controls (showAvailability, registrationClosed, and per-item availabilityVisibility) immediately.
 * Sends POST with text/plain;charset=utf-8 header and JSON body.
 */
export async function updateSettingsInSheets(
  scriptUrl: string,
  secret: string,
  settings: TripSettings
): Promise<RetryableApiResult> {
  const vis = settings.availabilityVisibility;
  const manual = settings.manualUnavailable;
  return postWithRetry(
    scriptUrl,
    {
      action: 'updateSettings',
      secret,
      showAvailability: settings.showAvailability,
      registrationClosed: settings.registrationClosed,
      availabilityVisibility: {
        bus1: vis.bus1,
        bus2: vis.bus2,
        pink: vis.pink,
        black: vis.black,
        red: vis.pink,
        blue: vis.black,
        yellow: vis.yellow,
        green: vis.green,
      },
      manualUnavailable: {
        bus1: manual.bus1,
        bus2: manual.bus2,
        pink: manual.pink,
        black: manual.black,
        red: manual.pink,
        blue: manual.black,
        yellow: manual.yellow,
        green: manual.green,
      },
    },
    undefined,
    4
  );
}

/**
 * Silent fire-and-forget visit tracking for public visitors (never called on admin or polling).
 * GET ${API_URL}?action=trackVisit&unique=${isUnique}&isAdmin=0&_t=${Date.now()}
 */
export function trackVisitInSheets(scriptUrl: string, isUnique: '1' | '0'): void {
  const separator = scriptUrl.includes('?') ? '&' : '?';
  const url = `${scriptUrl}${separator}action=trackVisit&unique=${isUnique}&isAdmin=0&_t=${Date.now()}`;
  fetch(url, {
    keepalive: true,
    redirect: 'follow',
    cache: 'no-store',
  }).catch(() => {});
}

/**
 * Fetches visitor analytics directly for the Admin Analytics Popup Modal.
 * GET ${API_URL}?action=analytics&secret=${ADMIN_SECRET}
 */
export async function fetchAnalyticsFromSheets(
  scriptUrl: string,
  secret: string
): Promise<SheetsApiResponse> {
  const separator = scriptUrl.includes('?') ? '&' : '?';
  const url = `${scriptUrl}${separator}action=analytics&secret=${encodeURIComponent(secret)}&_t=${Date.now()}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`تعذر جلب إحصائيات الزوار (HTTP ${response.status})`);
  }

  const data = (await response.json()) as SheetsApiResponse;
  return normalizeApiResponse({
    ...data,
    ok: Boolean(data.ok || data.success),
    success: Boolean(data.success || data.ok),
  });
}

/**
 * Updates historical baseline visits (e.g. from Cloudflare) via POST.
 * { action: "updateBaselineVisits", secret: ADMIN_SECRET, baselineUnique, baselineTotal }
 */
export async function updateBaselineVisitsInSheets(
  scriptUrl: string,
  secret: string,
  baselineUnique: number,
  baselineTotal: number
): Promise<RetryableApiResult> {
  return postWithRetry(
    scriptUrl,
    {
      action: 'updateBaselineVisits',
      secret,
      baselineUnique: Math.max(0, Math.floor(baselineUnique)),
      baselineTotal: Math.max(0, Math.floor(baselineTotal)),
    },
    undefined,
    4
  );
}

/**
 * Updates an individual member's name directly in Google Sheets from the Admin Panel.
 * { action: "updateMemberName", secret: ADMIN_SECRET, memberId, newName }
 */
export async function updateMemberNameInSheets(
  scriptUrl: string,
  secret: string,
  memberId: string,
  newName: string
): Promise<RetryableApiResult> {
  return postWithRetry(
    scriptUrl,
    {
      action: 'updateMemberName',
      secret,
      memberId,
      newName,
    },
    undefined,
    4
  );
}

/**
 * Updates dynamic bus & color group capacities in Google Sheets from the Admin Panel.
 * Sends both canonical (pink/black) and compatibility alias (red/blue) keys.
 */
export async function updateCapacitiesInSheets(
  scriptUrl: string,
  secret: string,
  limits: CapacityLimits
): Promise<RetryableApiResult> {
  return postWithRetry(
    scriptUrl,
    {
      action: 'updateCapacities',
      secret,
      buses: {
        bus1: Math.max(0, Math.floor(limits.buses.bus1)),
        bus2: Math.max(0, Math.floor(limits.buses.bus2)),
      },
      colors: {
        pink: Math.max(0, Math.floor(limits.colors.pink)),
        black: Math.max(0, Math.floor(limits.colors.black)),
        red: Math.max(0, Math.floor(limits.colors.pink)),
        blue: Math.max(0, Math.floor(limits.colors.black)),
        yellow: Math.max(0, Math.floor(limits.colors.yellow)),
        green: Math.max(0, Math.floor(limits.colors.green)),
      },
    },
    undefined,
    4
  );
}

/**
 * Transfers an active individual member to another bus and/or color group in Google Sheets.
 * Sends POST with text/plain;charset=utf-8 header and JSON body:
 * { action: "transferMember", secret: ADMIN_SECRET, memberId, newBus, newColor }
 */
export async function transferMemberInSheets(
  scriptUrl: string,
  secret: string,
  memberId: string,
  newBus: BusKey,
  newColor: ColorGroupKey
): Promise<RetryableApiResult> {
  const result = await postWithRetry(
    scriptUrl,
    {
      action: 'transferMember',
      secret,
      memberId,
      newBus,
      newColor,
    },
    undefined,
    4
  );

  // Seamless compatibility if an older script deployment expects legacy red/blue color wire keys
  if (
    !result.ok &&
    typeof result.error === 'string' &&
    result.error.includes('القروب اللوني غير صحيح')
  ) {
    return postWithRetry(
      scriptUrl,
      {
        action: 'transferMember',
        secret,
        memberId,
        newBus,
        newColor: toLegacyWireColor(newColor),
      },
      undefined,
      4
    );
  }

  return result;
}

export interface AttendanceApiResponse {
  ok: boolean;
  success: boolean;
  unauthorized?: boolean;
  error?: string;
  authToken?: string;
  user?: AttendanceUser;
  members?: AttendanceMember[];
  summary?: AttendanceSummary;
  attendanceUsers?: AttendanceUser[];
  rounds?: AttendanceRoundArchive[];
  activeRounds?: AttendanceActiveRounds;
  archivedRound?: AttendanceRoundArchive;
}

function normalizeAttendanceResponse(raw: Record<string, unknown>): AttendanceApiResponse {
  const ok = Boolean(raw.ok || raw.success);
  const user = normalizeAttendanceUser(raw.user) ?? undefined;
  const members = Array.isArray(raw.members)
    ? raw.members
        .map(normalizeAttendanceMember)
        .filter((item): item is AttendanceMember => Boolean(item))
    : undefined;
  const attendanceUsers = Array.isArray(raw.attendanceUsers)
    ? raw.attendanceUsers
        .map(normalizeAttendanceUser)
        .filter((item): item is AttendanceUser => Boolean(item))
    : undefined;
  const rounds = Array.isArray(raw.rounds)
    ? raw.rounds
        .map(normalizeAttendanceRoundArchive)
        .filter((item): item is AttendanceRoundArchive => Boolean(item))
    : undefined;
  const activeRounds = raw.activeRounds
    ? normalizeAttendanceActiveRounds(raw.activeRounds)
    : undefined;
  const archivedRound = raw.archivedRound
    ? (normalizeAttendanceRoundArchive(raw.archivedRound) ?? undefined)
    : undefined;
  const summary = members ? computeAttendanceSummary(members) : undefined;

  return {
    ok,
    success: ok,
    unauthorized: Boolean(raw.unauthorized),
    error: typeof raw.error === 'string' ? raw.error : undefined,
    authToken: typeof raw.authToken === 'string' ? raw.authToken : undefined,
    user,
    members,
    summary,
    attendanceUsers,
    rounds,
    activeRounds,
    archivedRound,
  };
}

async function postAttendanceAction(
  scriptUrl: string,
  payload: Record<string, unknown>,
  maxRetries = 3
): Promise<AttendanceApiResponse> {
  const res = await postWithRetry(scriptUrl, payload, undefined, maxRetries);
  return normalizeAttendanceResponse(res as unknown as Record<string, unknown>);
}

export async function attendanceLoginInSheets(
  scriptUrl: string,
  username: string,
  password: string
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'attendanceLogin',
      username: username.trim().toLowerCase(),
      password: password.trim(),
    },
    2
  );
}

export async function attendanceLogoutInSheets(
  scriptUrl: string,
  authToken: string
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'attendanceLogout',
      authToken,
    },
    1
  );
}

export async function fetchAttendanceDataFromSheets(
  scriptUrl: string,
  authToken: string
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'getAttendanceData',
      authToken,
    },
    2
  );
}

export async function toggleAttendanceInSheets(
  scriptUrl: string,
  authToken: string,
  memberId: string,
  phase: AttendancePhase,
  present: boolean,
  boardedBus?: BusKey
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'toggleAttendance',
      authToken,
      memberId,
      phase,
      present,
      boardedBus: boardedBus || undefined,
    },
    4
  );
}

export async function addAttendanceUserInSheets(
  scriptUrl: string,
  authToken: string,
  input: {
    displayName: string;
    newUsername: string;
    newPassword: string;
    scope: AttendanceScope;
    canViewPhones: boolean;
    canTakeGoing: boolean;
    canTakeReturning: boolean;
    canResetAttendance: boolean;
  }
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'addAttendanceUser',
      authToken,
      displayName: input.displayName.trim(),
      newUsername: input.newUsername.trim().toLowerCase(),
      newPassword: input.newPassword.trim(),
      scope: input.scope,
      canViewPhones: Boolean(input.canViewPhones),
      canTakeGoing: Boolean(input.canTakeGoing),
      canTakeReturning: Boolean(input.canTakeReturning),
      canResetAttendance: Boolean(input.canResetAttendance),
    },
    3
  );
}

export async function updateAttendanceUserInSheets(
  scriptUrl: string,
  authToken: string,
  input: {
    userId: string;
    displayName?: string;
    newPassword?: string;
    scope?: AttendanceScope;
    canViewPhones?: boolean;
    canTakeGoing?: boolean;
    canTakeReturning?: boolean;
    canResetAttendance?: boolean;
    active?: boolean;
  }
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'updateAttendanceUser',
      authToken,
      userId: input.userId,
      displayName: input.displayName?.trim() || undefined,
      newPassword: input.newPassword?.trim() || undefined,
      scope: input.scope,
      canViewPhones: input.canViewPhones,
      canTakeGoing: input.canTakeGoing,
      canTakeReturning: input.canTakeReturning,
      canResetAttendance: input.canResetAttendance,
      active: input.active,
    },
    3
  );
}

export async function deleteAttendanceUserInSheets(
  scriptUrl: string,
  authToken: string,
  userId: string
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'deleteAttendanceUser',
      authToken,
      userId,
    },
    3
  );
}

export async function resetAttendancePhaseInSheets(
  scriptUrl: string,
  authToken: string,
  input: {
    phase: AttendancePhase;
    targetScope: AttendanceScope;
    label?: string;
  }
): Promise<AttendanceApiResponse> {
  return postAttendanceAction(
    scriptUrl,
    {
      action: 'resetAttendancePhase',
      authToken,
      phase: input.phase,
      targetScope: input.targetScope,
      label: (input.label || '').trim().slice(0, 80),
    },
    3
  );
}




