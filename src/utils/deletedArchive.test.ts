import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { DeletedMemberRecord, RegistrationRecord } from '../types/trip';
import {
  extractDeletedRecordFromMember,
  extractDeletedRecordsFromRegistration,
  filterDeletedArchiveForExport,
  mergeDeletedArchives,
  neutralizeCsvCell,
  normalizeDeletedMemberRecord,
} from './deletedArchive';
import {
  buildRegistrationsCsvContent,
  buildRegistrationsExcelWorkbook,
} from './validation';

const sampleGroupReg: RegistrationRecord = {
  id: 1042,
  isGroup: true,
  bus: 'bus1',
  colorGroup: 'pink',
  recipient: 'mekhail',
  paymentMethod: 'instapay',
  timestamp: '2026/05/01 10:15',
  members: [
    {
      id: '1042_m1',
      name: 'أبانوب مجدي فايز',
      phone: '+201223344556',
      birthDate: '2001-03-14',
      isMain: true,
      paid: true,
      cancelled: false,
      bus: 'bus1',
      colorGroup: 'pink',
    },
    {
      id: '1042_m2',
      name: 'بيشوي عماد كامل',
      phone: '+201009988776',
      birthDate: '2002-07-20',
      isMain: false,
      paid: false,
      cancelled: true,
      bus: 'bus2',
      colorGroup: 'green',
    },
  ],
};

const sampleTestReg: RegistrationRecord = {
  ...sampleGroupReg,
  id: 9999,
  isTest: true,
  requestId: 'test_stress_01',
};

test('extractDeletedRecordFromMember captures full member details and skips test records', () => {
  const archived = extractDeletedRecordFromMember(
    sampleGroupReg,
    sampleGroupReg.members[1],
    'member_deleted',
    '2026/05/02 12:00'
  );
  assert.ok(archived);
  assert.equal(archived.memberId, '1042_m2');
  assert.equal(archived.name, 'بيشوي عماد كامل');
  assert.equal(archived.phone, '+201009988776');
  assert.equal(archived.wasCancelled, true);
  assert.equal(archived.wasPaid, false);
  assert.equal(archived.bus, 'bus2');
  assert.equal(archived.colorGroup, 'green');
  assert.equal(archived.deleteReason, 'member_deleted');
  assert.equal(archived.deletedAt, '2026/05/02 12:00');

  const skippedTest = extractDeletedRecordFromMember(
    sampleTestReg,
    sampleTestReg.members[0],
    'member_deleted'
  );
  assert.equal(skippedTest, null);
});

test('extractDeletedRecordsFromRegistration captures all members and skips test invoices', () => {
  const archived = extractDeletedRecordsFromRegistration(sampleGroupReg, '2026/05/02 12:30');
  assert.equal(archived.length, 2);
  assert.equal(archived[0].deleteReason, 'invoice_deleted');
  assert.equal(archived[1].deleteReason, 'invoice_deleted');

  const testArchived = extractDeletedRecordsFromRegistration(sampleTestReg);
  assert.equal(testArchived.length, 0);
});

test('mergeDeletedArchives is strictly append-only and deduplicates by memberId', () => {
  const oldRec = extractDeletedRecordFromMember(
    sampleGroupReg,
    sampleGroupReg.members[0],
    'member_deleted',
    '2026/05/01 14:00'
  )!;
  const newRec = extractDeletedRecordFromMember(
    sampleGroupReg,
    sampleGroupReg.members[1],
    'invoice_deleted',
    '2026/05/02 15:00'
  )!;

  const mergedOnce = mergeDeletedArchives([oldRec], [newRec]);
  assert.equal(mergedOnce.length, 2);
  assert.equal(mergedOnce[0].memberId, '1042_m2');
  assert.equal(mergedOnce[1].memberId, '1042_m1');

  // Even when incoming sync returns empty array (e.g. older script), existing archive is preserved
  const mergedWithEmpty = mergeDeletedArchives(mergedOnce, []);
  assert.equal(mergedWithEmpty.length, 2);

  // Deduplicating duplicate incoming memberId keeps single entry without losing data
  const mergedDup = mergeDeletedArchives(mergedOnce, [{ ...oldRec, phone: '' }]);
  assert.equal(mergedDup.length, 2);
  const preservedOld = mergedDup.find((r) => r.memberId === '1042_m1');
  assert.equal(preservedOld?.phone, '+201223344556');
});

test('normalizeDeletedMemberRecord maps legacy color aliases (red -> pink, blue -> black)', () => {
  const norm = normalizeDeletedMemberRecord({
    regId: 1001,
    memberId: '1001_1',
    name: 'مينا سمير رزق',
    colorGroup: 'red',
    bus: 'الباص الأول',
    recipient: 'فايز فيكتور',
    paymentMethod: 'فودافون كاش',
    wasCancelled: true,
  });
  assert.ok(norm);
  assert.equal(norm.colorGroup, 'pink');
  assert.equal(norm.bus, 'bus1');
  assert.equal(norm.recipient, 'fayez');
  assert.equal(norm.paymentMethod, 'vf');
});

test('Excel workbook keeps deleted member out of active invoices sheet and preserves them in permanent archive sheet', () => {
  const activeOnlyReg: RegistrationRecord = {
    ...sampleGroupReg,
    members: [sampleGroupReg.members[0]],
  };
  const deletedRec = extractDeletedRecordFromMember(
    sampleGroupReg,
    sampleGroupReg.members[1],
    'member_deleted',
    '2026/05/03 09:00'
  )!;

  const wbWithPhones = buildRegistrationsExcelWorkbook(
    [activeOnlyReg],
    [activeOnlyReg],
    undefined,
    undefined,
    { includePhones: true },
    [deletedRec]
  );

  assert.deepEqual(wbWithPhones.SheetNames, [
    'قائمة المسجلين',
    'ملخص الحسابات والسعة',
    'سجل الملغيين والمحذوفين',
  ]);

  const activeRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wbWithPhones.Sheets['قائمة المسجلين']
  );
  assert.equal(activeRows.length, 1);
  assert.equal(activeRows[0]['الاسم الثلاثي'], 'أبانوب مجدي فايز');

  const archiveRowsWithPhone = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wbWithPhones.Sheets['سجل الملغيين والمحذوفين']
  );
  assert.equal(archiveRowsWithPhone.length, 1);
  assert.equal(archiveRowsWithPhone[0]['الاسم الثلاثي'], 'بيشوي عماد كامل');
  assert.equal(archiveRowsWithPhone[0]['رقم الهاتف'], '+201009988776');
  assert.equal(archiveRowsWithPhone[0]['حالة الأرشيف'], 'ملغي ومحذوف من الفواتير');

  // Privacy check: when includePhones is false, archive sheet omits phone numbers too
  const wbNoPhones = buildRegistrationsExcelWorkbook(
    [activeOnlyReg],
    [activeOnlyReg],
    undefined,
    undefined,
    { includePhones: false },
    [deletedRec]
  );
  const archiveRowsNoPhone = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wbNoPhones.Sheets['سجل الملغيين والمحذوفين']
  );
  assert.equal('رقم الهاتف' in archiveRowsNoPhone[0], false);
});

test('CSV export includes permanently deleted archive rows, respects phone privacy, and neutralizes formulas', () => {
  const activeOnlyReg: RegistrationRecord = {
    ...sampleGroupReg,
    members: [sampleGroupReg.members[0]],
  };
  const deletedRec: DeletedMemberRecord = {
    ...extractDeletedRecordFromMember(
      sampleGroupReg,
      sampleGroupReg.members[1],
      'member_deleted',
      '2026/05/03 09:00'
    )!,
    name: '=CMD() بيشوي',
  };

  assert.equal(neutralizeCsvCell('=1+1'), "'=1+1");
  assert.equal(neutralizeCsvCell('أبانوب'), 'أبانوب');

  const csvNoPhones = buildRegistrationsCsvContent(
    [activeOnlyReg],
    undefined,
    { includePhones: false },
    [deletedRec]
  );
  assert.ok(csvNoPhones.includes('ملغي ومحذوف من الفواتير (أرشيف دائم)'));
  assert.ok(csvNoPhones.includes("'=CMD() بيشوي"));
  assert.equal(csvNoPhones.includes('201009988776'), false);

  const csvWithPhones = buildRegistrationsCsvContent(
    [activeOnlyReg],
    undefined,
    { includePhones: true },
    [deletedRec]
  );
  assert.ok(csvWithPhones.includes('201009988776'));

  const filteredBus1 = filterDeletedArchiveForExport([deletedRec], { bus: 'bus1' });
  assert.equal(filteredBus1.length, 0);
  const filteredBus2 = filterDeletedArchiveForExport([deletedRec], { bus: 'bus2' });
  assert.equal(filteredBus2.length, 1);
});
