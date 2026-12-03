import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOptimisticAttendanceToggle,
  buildLocalAttendanceMembers,
  buildWhatsAppContactUrl,
  buildWhatsAppVariantUrl,
  canUserAccessBusFilter,
  canUserAccessMember,
  canUserManageAttendanceUsers,
  canUserResetAttendance,
  canUserResetPhase,
  canUserTakePhase,
  canUserViewPhones,
  canViewAttendanceManagement,
  computeAttendanceSummary,
  createDefaultAttendanceActiveRounds,
  detectWhatsAppPlatform,
  filterAttendanceMembers,
  filterRoundsForUser,
  formatPhoneForTel,
  getAllowedPhasesForUser,
  getCrossBusAttendanceInfo,
  getDefaultPhaseForUser,
  isOtherBusPassenger,
  normalizeAttendanceColorValue,
  normalizeBusValue,
  resetLocalAttendancePhase,
  resolveAllowedResetScopes,
  validateNewAttendanceUserInput,
} from './attendance';
import {
  buildAttendanceUrl,
  isAttendanceUrl,
  resolveActiveView,
} from './viewRouting';
import type { AttendanceUser, RegistrationRecord } from '../types/trip';

const superAdmin: AttendanceUser = {
  id: 'super_mekhail',
  displayName: 'ميخائيل إدور',
  username: 'mekhail',
  role: 'super_admin',
  scope: 'all',
  canViewPhones: true,
  canTakeGoing: true,
  canTakeReturning: true,
  canResetAttendance: true,
  active: true,
  createdAt: '2026/11/30 08:00',
};

const bus1HelperNoPhoneGoingOnly: AttendanceUser = {
  id: 'usr_1',
  displayName: 'مينا جرجس',
  username: 'mina_b1',
  role: 'helper',
  scope: 'bus1',
  canViewPhones: false,
  canTakeGoing: true,
  canTakeReturning: false,
  canResetAttendance: true,
  active: true,
  createdAt: '2026/11/30 08:05',
};

const bus2HelperWithPhoneBoth: AttendanceUser = {
  id: 'usr_2',
  displayName: 'مارك يوسف',
  username: 'mark_b2',
  role: 'helper',
  scope: 'bus2',
  canViewPhones: true,
  canTakeGoing: true,
  canTakeReturning: true,
  canResetAttendance: false,
  active: true,
  createdAt: '2026/11/30 08:08',
};

const allHelperNoPhoneReturnOnly: AttendanceUser = {
  id: 'usr_3',
  displayName: 'بيشوي عادل',
  username: 'beshoy_all',
  role: 'helper',
  scope: 'all',
  canViewPhones: false,
  canTakeGoing: false,
  canTakeReturning: true,
  canResetAttendance: true,
  active: true,
  createdAt: '2026/11/30 08:10',
};

const sampleRegistrations: RegistrationRecord[] = [
  {
    id: 1001,
    isGroup: true,
    bus: 'bus1',
    colorGroup: 'pink',
    recipient: 'mekhail',
    paymentMethod: 'instapay',
    timestamp: '2026/11/30 09:00',
    members: [
      {
        id: '1001_0',
        name: 'أبانوب مجدي فايز',
        phone: '+201211111111',
        birthDate: '2001-05-10',
        isMain: true,
        paid: true,
        cancelled: false,
        bus: 'bus1',
        colorGroup: 'pink',
      },
      {
        id: '1001_1',
        name: 'كيرلس مجدي فايز',
        phone: '+201222222222',
        isMain: false,
        paid: false,
        cancelled: false,
        bus: 'bus2',
        colorGroup: 'black',
      },
      {
        id: '1001_2',
        name: 'شخص ملغي اختبار',
        phone: '+201233333333',
        isMain: false,
        paid: false,
        cancelled: true,
        bus: 'bus1',
        colorGroup: 'pink',
      },
    ],
  },
  {
    id: 1002,
    isGroup: false,
    isSpecialLink: true,
    bus: 'bus2',
    colorGroup: 'green',
    recipient: 'fayez',
    paymentMethod: 'vf',
    timestamp: '2026/11/30 09:15',
    members: [
      {
        id: '1002_0',
        name: 'مارينا نبيل عزيز',
        phone: '+201099998888',
        isMain: true,
        paid: true,
        cancelled: false,
        bus: 'bus2',
        colorGroup: 'green',
      },
    ],
  },
  {
    id: 1003,
    isGroup: false,
    isServant: true,
    recipient: 'fayez',
    paymentMethod: 'instapay',
    timestamp: '2026/11/30 09:20',
    members: [
      {
        id: '1003_0',
        name: 'الخادم ماجد سامي',
        phone: '',
        isMain: true,
        paid: true,
        cancelled: false,
      },
    ],
  },
  {
    id: 1004,
    isGroup: false,
    isTest: true,
    bus: 'bus1',
    colorGroup: 'yellow',
    recipient: 'mekhail',
    paymentMethod: 'orange',
    timestamp: '2026/11/30 09:25',
    members: [
      {
        id: '1004_0',
        name: 'سجل اختبار ضغط',
        phone: '+201200000000',
        isMain: true,
        paid: true,
        cancelled: false,
        bus: 'bus1',
        colorGroup: 'yellow',
      },
    ],
  },
];

test('only Mekhail Edwar can see attendance controls in Admin Panel', () => {
  assert.equal(canViewAttendanceManagement('mekhail'), true);
  assert.equal(canViewAttendanceManagement('fayez'), false);
  assert.equal(canViewAttendanceManagement(null), false);
});

test('attendance routing detects ?attendance=true and #attendance cleanly', () => {
  assert.equal(isAttendanceUrl('?attendance=true', ''), true);
  assert.equal(isAttendanceUrl('?attendance=1', ''), true);
  assert.equal(isAttendanceUrl('', '#attendance'), true);
  assert.equal(isAttendanceUrl('?admin=true', ''), false);
  assert.equal(resolveActiveView('?attendance=true', ''), 'attendance');
  assert.equal(
    buildAttendanceUrl('https://sudanchurchs.github.io', '/FrAntonious_Trip/'),
    'https://sudanchurchs.github.io/FrAntonious_Trip/?attendance=true'
  );
});

test('phone and WhatsApp URL formatters normalize Egyptian/Arabic phones and block unsafe inputs', () => {
  assert.equal(formatPhoneForTel('01288651567'), 'tel:+201288651567');
  assert.equal(formatPhoneForTel('+20 109 665 6853'), 'tel:+201096656853');
  assert.equal(formatPhoneForTel('٠١٢١١١١١١١١'), 'tel:+201211111111');
  assert.equal(formatPhoneForTel('javascript:alert(1)'), null);
  assert.equal(formatPhoneForTel('123'), null);

  assert.equal(buildWhatsAppContactUrl('01288651567'), 'https://wa.me/201288651567');
  assert.equal(buildWhatsAppContactUrl('+201099998888'), 'https://wa.me/201099998888');
  assert.equal(buildWhatsAppContactUrl(''), null);
  assert.equal(buildWhatsAppContactUrl('javascript:alert(1)'), null);

  assert.equal(
    detectWhatsAppPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/124.0'),
    'android'
  );
  assert.equal(
    detectWhatsAppPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)'),
    'ios'
  );
  assert.equal(
    detectWhatsAppPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0'),
    'desktop'
  );

  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'whatsapp', 'android'),
    'intent://send?phone=201288651567#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F201288651567;end'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'business', 'android'),
    'intent://send?phone=201288651567#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F201288651567;end'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'whatsapp', 'ios'),
    'whatsapp://send?phone=201288651567'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'business', 'ios'),
    'whatsapp-smb://send?phone=201288651567'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'whatsapp', 'desktop'),
    'https://wa.me/201288651567'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'business', 'desktop'),
    'https://api.whatsapp.com/send?phone=201288651567'
  );
  assert.equal(
    buildWhatsAppVariantUrl('01288651567', 'web', 'android'),
    'https://wa.me/201288651567'
  );
  assert.equal(buildWhatsAppVariantUrl('javascript:alert(1)', 'business', 'android'), null);
});

test('granular phone & phase permissions enforce independent access even for scope=all helpers', () => {
  assert.equal(canUserManageAttendanceUsers(superAdmin), true);
  assert.equal(canUserManageAttendanceUsers(allHelperNoPhoneReturnOnly), false);

  assert.equal(canUserViewPhones(superAdmin), true);
  assert.equal(canUserViewPhones(allHelperNoPhoneReturnOnly), false);
  assert.equal(canUserViewPhones(bus2HelperWithPhoneBoth), true);
  assert.equal(canUserViewPhones(bus1HelperNoPhoneGoingOnly), false);

  assert.equal(canUserTakePhase(bus1HelperNoPhoneGoingOnly, 'going'), true);
  assert.equal(canUserTakePhase(bus1HelperNoPhoneGoingOnly, 'returning'), false);
  assert.deepEqual(getAllowedPhasesForUser(bus1HelperNoPhoneGoingOnly), ['going']);
  assert.equal(getDefaultPhaseForUser(bus1HelperNoPhoneGoingOnly), 'going');

  assert.equal(canUserTakePhase(allHelperNoPhoneReturnOnly, 'going'), false);
  assert.equal(canUserTakePhase(allHelperNoPhoneReturnOnly, 'returning'), true);
  assert.deepEqual(getAllowedPhasesForUser(allHelperNoPhoneReturnOnly), ['returning']);
  assert.equal(getDefaultPhaseForUser(allHelperNoPhoneReturnOnly), 'returning');

  assert.equal(canUserAccessBusFilter(superAdmin), true);
  assert.equal(canUserAccessBusFilter(allHelperNoPhoneReturnOnly), true);
  assert.equal(canUserAccessBusFilter(bus1HelperNoPhoneGoingOnly), false);
});

test('buildLocalAttendanceMembers strips phones without canViewPhones and supports cross-bus passengers', () => {
  const allNoPhones = buildLocalAttendanceMembers(
    sampleRegistrations,
    {},
    allHelperNoPhoneReturnOnly
  );
  assert.equal(allNoPhones.length, 4);
  assert.equal(
    allNoPhones.every((m) => m.phone === ''),
    true
  );

  // Phone search must not leak matches when helper lacks canViewPhones
  const phoneProbe = filterAttendanceMembers(allNoPhones, {
    user: allHelperNoPhoneReturnOnly,
    phase: 'returning',
    searchQuery: '01099998888',
    statusFilter: 'all',
    busFilter: 'all',
  });
  assert.equal(phoneProbe.length, 0);

  // Bus2 helper with canViewPhones sees phones on bus passengers and excludes servants
  const bus2List = buildLocalAttendanceMembers(sampleRegistrations, {}, bus2HelperWithPhoneBoth);
  assert.equal(bus2List.some((m) => m.isServant), false);
  const bus2Primary = bus2List.filter((m) => canUserAccessMember(bus2HelperWithPhoneBoth, m));
  const bus2Other = bus2List.filter((m) => isOtherBusPassenger(bus2HelperWithPhoneBoth, m));
  assert.equal(bus2Primary.length, 2);
  assert.equal(bus2Other.length, 1);
  assert.equal(bus2Other[0].memberId, '1001_0');
  assert.equal(bus2Primary[0].phone !== '', true);
});

test('cross-bus check-in by bus2 helper marks bus1 passenger as present with cross-bus badge for bus1 helper', () => {
  // Bus 2 helper marks 1001_0 (registered in bus1) present in bus2 for going phase
  const marks = {
    '1001_0': { going: true, returning: false, goingBus: 'bus2' as const, returnBus: '' as const },
  };
  const bus1Members = buildLocalAttendanceMembers(
    sampleRegistrations,
    marks,
    bus1HelperNoPhoneGoingOnly
  ).filter((m) => canUserAccessMember(bus1HelperNoPhoneGoingOnly, m));

  assert.equal(bus1Members.length, 1);
  const abanoub = bus1Members[0];
  assert.equal(abanoub.memberId, '1001_0');
  assert.equal(abanoub.going, true);
  assert.equal(abanoub.goingBus, 'bus2');

  const goingInfo = getCrossBusAttendanceInfo(abanoub, 'going');
  assert.equal(goingInfo.isPresent, true);
  assert.equal(goingInfo.isCrossBus, true);
  assert.equal(goingInfo.recordedBus, 'bus2');
  assert.equal(goingInfo.crossBusLabel, 'تم أخذ حضوره في الباص الثاني');

  // Returning phase remains independent
  const returnInfo = getCrossBusAttendanceInfo(abanoub, 'returning');
  assert.equal(returnInfo.isPresent, false);
  assert.equal(returnInfo.isCrossBus, false);
});

test('optimistic toggle and summary compute going & returning counts independently with boardedBus', () => {
  const initial = buildLocalAttendanceMembers(sampleRegistrations, {}, superAdmin);
  const s0 = computeAttendanceSummary(initial);
  assert.equal(s0.total, 4);
  assert.equal(s0.goingPresent, 0);
  assert.equal(s0.goingAbsent, 4);

  const afterCrossGoing = applyOptimisticAttendanceToggle(
    initial,
    '1001_0',
    'going',
    true,
    'bus2'
  );
  assert.equal(afterCrossGoing.summary.goingPresent, 1);
  const toggled = afterCrossGoing.members.find((m) => m.memberId === '1001_0')!;
  assert.equal(toggled.goingBus, 'bus2');
  assert.equal(getCrossBusAttendanceInfo(toggled, 'going').isCrossBus, true);

  const afterUncheck = applyOptimisticAttendanceToggle(
    afterCrossGoing.members,
    '1001_0',
    'going',
    false
  );
  const unchecked = afterUncheck.members.find((m) => m.memberId === '1001_0')!;
  assert.equal(unchecked.going, false);
  assert.equal(unchecked.goingBus, '');
});

test('normalizers map legacy Arabic/English bus & color labels accurately', () => {
  assert.equal(normalizeBusValue('الباص الأول'), 'bus1');
  assert.equal(normalizeBusValue('bus2'), 'bus2');
  assert.equal(normalizeBusValue('—'), '');
  assert.equal(normalizeAttendanceColorValue('وردي'), 'pink');
  assert.equal(normalizeAttendanceColorValue('أحمر'), 'pink');
  assert.equal(normalizeAttendanceColorValue('أسود'), 'black');
  assert.equal(normalizeAttendanceColorValue('أزرق'), 'black');
  assert.equal(normalizeAttendanceColorValue('أصفر'), 'yellow');
  assert.equal(normalizeAttendanceColorValue('أخضر'), 'green');
});

test('validateNewAttendanceUserInput rejects invalid usernames, short passwords, and zero enabled phases', () => {
  assert.notEqual(
    validateNewAttendanceUserInput({
      displayName: 'مينا',
      newUsername: 'bad user',
      newPassword: 'secret',
      scope: 'bus1',
      canTakeGoing: true,
      canTakeReturning: true,
    }),
    null
  );
  assert.notEqual(
    validateNewAttendanceUserInput({
      displayName: 'مينا',
      newUsername: 'mina1',
      newPassword: '12',
      scope: 'bus1',
      canTakeGoing: true,
      canTakeReturning: true,
    }),
    null
  );
  assert.notEqual(
    validateNewAttendanceUserInput({
      displayName: 'مينا جرجس',
      newUsername: 'mina_bus1',
      newPassword: 'Mina@2026',
      scope: 'bus1',
      canTakeGoing: false,
      canTakeReturning: false,
    }),
    null
  );
  assert.equal(
    validateNewAttendanceUserInput({
      displayName: 'مينا جرجس',
      newUsername: 'mina_bus1',
      newPassword: 'Mina@2026',
      scope: 'bus1',
      canTakeGoing: true,
      canTakeReturning: false,
    }),
    null
  );
});

test('canResetAttendance RBAC enforces super_admin, helper grant, phase permission, and bus scopes', () => {
  assert.equal(canUserResetAttendance(superAdmin), true);
  assert.equal(canUserResetPhase(superAdmin, 'going'), true);
  assert.equal(canUserResetPhase(superAdmin, 'returning'), true);
  assert.deepEqual(resolveAllowedResetScopes(superAdmin), ['all', 'bus1', 'bus2']);

  // Helper with canResetAttendance=false cannot reset either phase
  assert.equal(canUserResetAttendance(bus2HelperWithPhoneBoth), false);
  assert.equal(canUserResetPhase(bus2HelperWithPhoneBoth, 'going'), false);
  assert.equal(canUserResetPhase(bus2HelperWithPhoneBoth, 'returning'), false);
  assert.deepEqual(resolveAllowedResetScopes(bus2HelperWithPhoneBoth), ['bus2']);

  // Helper with canResetAttendance=true & going-only can reset going ONLY and scope is locked to bus1
  assert.equal(canUserResetAttendance(bus1HelperNoPhoneGoingOnly), true);
  assert.equal(canUserResetPhase(bus1HelperNoPhoneGoingOnly, 'going'), true);
  assert.equal(canUserResetPhase(bus1HelperNoPhoneGoingOnly, 'returning'), false);
  assert.deepEqual(resolveAllowedResetScopes(bus1HelperNoPhoneGoingOnly), ['bus1']);

  // All-scope helper with canResetAttendance=true & returning-only can reset returning ONLY across scopes
  assert.equal(canUserResetPhase(allHelperNoPhoneReturnOnly, 'going'), false);
  assert.equal(canUserResetPhase(allHelperNoPhoneReturnOnly, 'returning'), true);
  assert.deepEqual(resolveAllowedResetScopes(allHelperNoPhoneReturnOnly), ['all', 'bus1', 'bus2']);
});

test('unlimited multi-round resets preserve every prior round and keep going/returning & bus scopes isolated', () => {
  const active0 = createDefaultAttendanceActiveRounds();
  const marks0 = {
    '1001_0': { going: true, returning: true, goingBus: 'bus1' as const, returnBus: 'bus1' as const },
    '1001_1': { going: true, returning: false, goingBus: 'bus2' as const, returnBus: '' as const },
    '1002_0': { going: false, returning: true, goingBus: '' as const, returnBus: 'bus2' as const },
  };

  // Round 1 reset for going (all buses)
  const r1 = resetLocalAttendancePhase({
    registrations: sampleRegistrations,
    marks: marks0,
    activeRounds: active0,
    existingRounds: [],
    phase: 'going',
    targetScope: 'all',
    archivedBy: 'ميخائيل إدور',
    label: 'التجمع الصباحي',
    now: new Date('2026-12-03T07:00:00Z'),
  });

  assert.equal(r1.archive.roundNumber, 1);
  assert.equal(r1.archive.phase, 'going');
  assert.equal(r1.archive.label, 'التجمع الصباحي');
  assert.equal(r1.archive.presentCount, 2);
  assert.equal(r1.archive.totalCount, 4);
  assert.equal(r1.nextActiveRounds.going.bus1, 2);
  assert.equal(r1.nextActiveRounds.going.bus2, 2);
  // Returning rounds and returning marks MUST remain untouched
  assert.equal(r1.nextActiveRounds.returning.bus1, 1);
  assert.equal(r1.nextMarks['1001_0'].going, false);
  assert.equal(r1.nextMarks['1001_0'].returning, true);
  assert.equal(r1.nextMarks['1002_0'].returning, true);

  // Round 2 check-in: 1002_0 (registered bus2) boards bus1 (cross-bus), plus 1001_0 on bus1, 1001_1 on bus2
  const marksForR2 = {
    ...r1.nextMarks,
    '1001_0': { ...r1.nextMarks['1001_0'], going: true, goingBus: 'bus1' as const },
    '1001_1': { ...r1.nextMarks['1001_1'], going: true, goingBus: 'bus2' as const },
    '1002_0': { ...r1.nextMarks['1002_0'], going: true, goingBus: 'bus1' as const },
  };

  // Bus1-scoped helper resets going ONLY for bus1
  const r2 = resetLocalAttendancePhase({
    registrations: sampleRegistrations,
    marks: marksForR2,
    activeRounds: r1.nextActiveRounds,
    existingRounds: r1.nextRounds,
    phase: 'going',
    targetScope: 'bus1',
    archivedBy: 'مينا جرجس',
    label: 'استراحة الزعفرانة',
    now: new Date('2026-12-03T09:30:00Z'),
  });

  assert.equal(r2.archive.roundNumber, 2);
  assert.equal(r2.archive.scope, 'bus1');
  // 1001_0 (bus1) + 1002_0 (boarded bus1 cross-bus) were archived and cleared
  assert.equal(r2.archive.presentCount, 2);
  assert.equal(r2.nextMarks['1001_0'].going, false);
  assert.equal(r2.nextMarks['1002_0'].going, false);
  // 1001_1 (bus2) MUST remain untouched by bus1 reset!
  assert.equal(r2.nextMarks['1001_1'].going, true);
  assert.equal(r2.nextActiveRounds.going.bus1, 3);
  assert.equal(r2.nextActiveRounds.going.bus2, 2);

  // Round 3 reset for returning (all) — proves unlimited rounds across both phases
  const r3 = resetLocalAttendancePhase({
    registrations: sampleRegistrations,
    marks: r2.nextMarks,
    activeRounds: r2.nextActiveRounds,
    existingRounds: r2.nextRounds,
    phase: 'returning',
    targetScope: 'all',
    archivedBy: 'بيشوي عادل',
    label: 'قبل التحرك من الدير',
    now: new Date('2026-12-03T16:00:00Z'),
  });

  assert.equal(r3.archive.roundNumber, 1);
  assert.equal(r3.archive.phase, 'returning');
  assert.equal(r3.archive.presentCount, 2);
  assert.equal(r3.nextActiveRounds.returning.bus1, 2);
  assert.equal(r3.nextActiveRounds.returning.bus2, 2);
  // All 3 archived rounds are preserved permanently (newest first)
  assert.equal(r3.nextRounds.length, 3);
  assert.equal(r3.nextRounds[2].label, 'التجمع الصباحي');
  assert.equal(r3.nextRounds[1].label, 'استراحة الزعفرانة');
  assert.equal(r3.nextRounds[0].label, 'قبل التحرك من الدير');

  // Scope isolation on rounds history for bus1 helper (excludes servants & bus2-only entries)
  const bus1Visible = filterRoundsForUser(r3.nextRounds, bus1HelperNoPhoneGoingOnly);
  assert.equal(bus1Visible.length, 3);
  assert.equal(
    bus1Visible.every((rnd) => rnd.entries.every((e) => !e.isServant)),
    true
  );
  // Bus2 helper must NOT see bus1-only round r2
  const bus2Visible = filterRoundsForUser(r3.nextRounds, bus2HelperWithPhoneBoth);
  assert.equal(bus2Visible.length, 2);
  assert.equal(
    bus2Visible.some((rnd) => rnd.scope === 'bus1'),
    false
  );
});
