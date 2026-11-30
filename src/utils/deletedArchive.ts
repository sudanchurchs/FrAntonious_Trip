import {
  DELETED_ARCHIVE_STORAGE_KEY,
  LABELS,
  type BusKey,
  type ColorGroupKey,
  type DeleteArchiveReason,
  type DeletedMemberRecord,
  type MemberRecord,
  type PaymentMethodKey,
  type RecipientKey,
  type RegistrationRecord,
} from '../types/trip';

const VALID_BUSES: BusKey[] = ['bus1', 'bus2'];
const VALID_PAYMENTS: PaymentMethodKey[] = ['instapay', 'vf', 'orange'];

function normalizeColorAlias(raw: unknown): ColorGroupKey | undefined {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'pink' || val === 'red' || val === 'وردي' || val === 'أحمر') return 'pink';
  if (val === 'black' || val === 'blue' || val === 'أسود' || val === 'أزرق') return 'black';
  if (val === 'yellow' || val === 'أصفر') return 'yellow';
  if (val === 'green' || val === 'أخضر') return 'green';
  return undefined;
}

function normalizeBusAlias(raw: unknown): BusKey | undefined {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'bus1' || val === 'الباص الأول') return 'bus1';
  if (val === 'bus2' || val === 'الباص الثاني') return 'bus2';
  return VALID_BUSES.includes(val as BusKey) ? (val as BusKey) : undefined;
}

function normalizeRecipientAlias(raw: unknown): RecipientKey {
  const val = String(raw ?? '').trim();
  if (val === 'fayez' || val === 'فايز فيكتور') return 'fayez';
  return 'mekhail';
}

function normalizePaymentAlias(raw: unknown): PaymentMethodKey {
  const val = String(raw ?? '').trim();
  if (val === 'vf' || val === 'فودافون كاش') return 'vf';
  if (val === 'orange' || val === 'أورانج كاش') return 'orange';
  return VALID_PAYMENTS.includes(val as PaymentMethodKey) ? (val as PaymentMethodKey) : 'instapay';
}

function formatNowArabic(): string {
  try {
    return new Date().toLocaleString('ar-EG', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Prevents spreadsheet formula injection when exporting arbitrary text into CSV files.
 */
export function neutralizeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Normalizes a raw deleted-member archive entry coming from Google Sheets or localStorage.
 */
export function normalizeDeletedMemberRecord(raw: unknown): DeletedMemberRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name ?? '').trim();
  const memberId = String(obj.memberId ?? obj.id ?? '').trim();
  if (!name && !memberId) return null;

  const parsedRegId = Number(obj.regId);
  const regId = Number.isFinite(parsedRegId) && parsedRegId > 0 ? parsedRegId : 0;
  const id = String(obj.id ?? memberId ?? `${regId}_${name}`).trim();

  const rawReason = String(obj.deleteReason ?? '').trim();
  const deleteReason: DeleteArchiveReason =
    rawReason === 'invoice_deleted' || rawReason === 'مسح فاتورة بالكامل'
      ? 'invoice_deleted'
      : 'member_deleted';

  return {
    id,
    regId,
    memberId: memberId || id,
    name: name || '—',
    phone: String(obj.phone ?? '').trim(),
    birthDate: obj.birthDate ? String(obj.birthDate).trim() : undefined,
    isMain: Boolean(obj.isMain),
    isServant: Boolean(obj.isServant),
    wasPaid: Boolean(obj.wasPaid),
    wasCancelled: Boolean(obj.wasCancelled),
    bus: normalizeBusAlias(obj.bus),
    colorGroup: normalizeColorAlias(obj.colorGroup),
    isGroup: Boolean(obj.isGroup),
    recipient: normalizeRecipientAlias(obj.recipient),
    paymentMethod: normalizePaymentAlias(obj.paymentMethod),
    registeredAt: String(obj.registeredAt ?? '').trim() || '—',
    deletedAt: String(obj.deletedAt ?? '').trim() || formatNowArabic(),
    deleteReason,
  };
}

/**
 * Extracts a permanent archive record for a single deleted member.
 * Returns null for stress-test records so test runs never pollute the permanent archive.
 */
export function extractDeletedRecordFromMember(
  reg: RegistrationRecord,
  member: MemberRecord,
  deleteReason: DeleteArchiveReason,
  deletedAt: string = formatNowArabic()
): DeletedMemberRecord | null {
  if (reg.isTest) return null;
  if (reg.requestId && reg.requestId.startsWith('test_')) return null;

  const resolvedBus = member.bus ?? reg.bus;
  const resolvedColor = member.colorGroup ?? reg.colorGroup;

  return {
    id: member.id,
    regId: reg.id,
    memberId: member.id,
    name: member.name.trim(),
    phone: (member.phone || '').trim(),
    birthDate: member.birthDate?.trim() || undefined,
    isMain: Boolean(member.isMain),
    isServant: Boolean(reg.isServant),
    wasPaid: Boolean(member.paid),
    wasCancelled: Boolean(member.cancelled),
    bus: resolvedBus,
    colorGroup: resolvedColor,
    isGroup: Boolean(reg.isGroup),
    recipient: reg.recipient,
    paymentMethod: reg.paymentMethod,
    registeredAt: reg.timestamp || '—',
    deletedAt,
    deleteReason,
  };
}

/**
 * Extracts permanent archive records for every member inside a deleted registration invoice.
 * Skips stress-test registrations.
 */
export function extractDeletedRecordsFromRegistration(
  reg: RegistrationRecord,
  deletedAt: string = formatNowArabic()
): DeletedMemberRecord[] {
  if (reg.isTest) return [];
  if (reg.requestId && reg.requestId.startsWith('test_')) return [];

  const records: DeletedMemberRecord[] = [];
  for (const member of reg.members) {
    const rec = extractDeletedRecordFromMember(reg, member, 'invoice_deleted', deletedAt);
    if (rec) records.push(rec);
  }
  return records;
}

/**
 * Strictly append-only merge of archived deleted members (deduped by memberId/id).
 * Existing records are NEVER removed when syncing with older or partial payloads.
 * Newly added/incoming entries appear first when new, while preserving existing records.
 */
export function mergeDeletedArchives(
  existing: DeletedMemberRecord[],
  incoming: DeletedMemberRecord[]
): DeletedMemberRecord[] {
  const map = new Map<string, DeletedMemberRecord>();
  const orderedKeys: string[] = [];

  const upsert = (item: DeletedMemberRecord, preferIncoming: boolean) => {
    const key = (item.memberId || item.id).trim();
    if (!key) return;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      orderedKeys.push(key);
    } else if (preferIncoming) {
      map.set(key, {
        ...prev,
        ...item,
        phone: item.phone || prev.phone,
        birthDate: item.birthDate || prev.birthDate,
        bus: item.bus ?? prev.bus,
        colorGroup: item.colorGroup ?? prev.colorGroup,
        registeredAt: item.registeredAt && item.registeredAt !== '—' ? item.registeredAt : prev.registeredAt,
        deletedAt: item.deletedAt && item.deletedAt !== '—' ? item.deletedAt : prev.deletedAt,
      });
    } else {
      map.set(key, {
        ...prev,
        phone: prev.phone || item.phone,
        birthDate: prev.birthDate || item.birthDate,
        bus: prev.bus ?? item.bus,
        colorGroup: prev.colorGroup ?? item.colorGroup,
        registeredAt: prev.registeredAt && prev.registeredAt !== '—' ? prev.registeredAt : item.registeredAt,
        deletedAt: prev.deletedAt && prev.deletedAt !== '—' ? prev.deletedAt : item.deletedAt,
      });
    }
  };

  for (const rawItem of incoming) {
    const normalized = normalizeDeletedMemberRecord(rawItem);
    if (normalized) upsert(normalized, true);
  }
  for (const rawItem of existing) {
    const normalized = normalizeDeletedMemberRecord(rawItem);
    if (normalized) upsert(normalized, false);
  }

  return orderedKeys
    .map((key) => map.get(key))
    .filter((item): item is DeletedMemberRecord => Boolean(item));
}

export function loadLocalDeletedArchive(): DeletedMemberRecord[] {
  try {
    const raw = localStorage.getItem(DELETED_ARCHIVE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return mergeDeletedArchives([], parsed);
  } catch {
    return [];
  }
}

export function saveLocalDeletedArchive(records: DeletedMemberRecord[]): void {
  try {
    localStorage.setItem(DELETED_ARCHIVE_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export interface DeletedArchiveExportFilters {
  bus?: 'all' | BusKey;
  color?: 'all' | ColorGroupKey;
  recipient?: 'all' | RecipientKey;
}

/**
 * Filters archived deleted records when explicit bus/color/recipient filters are provided.
 */
export function filterDeletedArchiveForExport(
  archive: DeletedMemberRecord[],
  filters?: DeletedArchiveExportFilters
): DeletedMemberRecord[] {
  const busFilter = filters?.bus ?? 'all';
  const colorFilter = filters?.color ?? 'all';
  const recipientFilter = filters?.recipient ?? 'all';

  return archive.filter((item) => {
    if (busFilter !== 'all' && item.bus !== busFilter) return false;
    if (colorFilter !== 'all' && item.colorGroup !== colorFilter) return false;
    if (recipientFilter !== 'all' && item.recipient !== recipientFilter) return false;
    return true;
  });
}

export function formatDeleteReasonLabel(reason: DeleteArchiveReason): string {
  return reason === 'invoice_deleted'
    ? 'مسح فاتورة بالكامل'
    : 'مسح فرد من فاتورة';
}

export function formatArchivePriorStatusLabel(record: DeletedMemberRecord): string {
  if (record.wasCancelled) return 'كان ملغي ثم تم المسح';
  if (record.wasPaid) return 'كان مدفوع ثم تم المسح';
  return 'كان لم يدفع ثم تم المسح';
}

export function buildDeletedArchiveExcelRow(
  record: DeletedMemberRecord,
  options: { includePhones: boolean; age: number | null; statusLabel?: string }
): Record<string, string | number> {
  return {
    'كود الحجز': record.regId || '—',
    'الاسم الثلاثي': record.name,
    ...(options.includePhones ? { 'رقم الهاتف': record.phone || '—' } : {}),
    'تاريخ الميلاد': record.birthDate || '—',
    العمر: options.age !== null ? options.age : '—',
    الصفة: record.isServant
      ? 'خادم (مسؤول رحلة)'
      : record.isMain
        ? 'مشترك رئيسي'
        : 'مرافق',
    'حالة الأرشيف': options.statusLabel || 'ملغي ومحذوف من الفواتير',
    'الحالة قبل المسح': formatArchivePriorStatusLabel(record),
    'سبب الحذف': formatDeleteReasonLabel(record.deleteReason),
    الباص: record.bus ? LABELS.buses[record.bus] || record.bus : '—',
    'القروب اللوني': record.colorGroup ? LABELS.colors[record.colorGroup] || record.colorGroup : '—',
    'المسؤول المستلم': LABELS.recipients[record.recipient] || '',
    'طريقة الدفع': LABELS.payments[record.paymentMethod] || record.paymentMethod,
    'تاريخ التسجيل': record.registeredAt || '—',
    'تاريخ المسح': record.deletedAt || '—',
  };
}
