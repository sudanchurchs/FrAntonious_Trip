import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOptimisticAttendanceToggle,
  buildLocalAttendanceMembers,
  canUserAccessBusFilter,
  canUserAccessMember,
  canUserManageAttendanceUsers,
  canViewAttendanceManagement,
  computeAttendanceSummary,
  filterAttendanceMembers,
  normalizeAttendanceColorValue,
  normalizeBusValue,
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
  active: true,
  createdAt: '2026/11/30 08:00',
};

const bus1Helper: AttendanceUser = {
  id: 'usr_1',
  displayName: 'مينا جرجس',
  username: 'mina_b1',
  role: 'helper',
  scope: 'bus1',
  active: true,
  createdAt: '2026/11/30 08:05',
};

const allHelper: AttendanceUser = {
  id: 'usr_2',
  displayName: 'بيشوي عادل',
  username: 'beshoy_all',
  role: 'helper',
  scope: 'all',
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

test('role and scope permissions enforce strict bus isolation and super_admin management', () => {
  assert.equal(canUserManageAttendanceUsers(superAdmin), true);
  assert.equal(canUserManageAttendanceUsers(allHelper), false);
  assert.equal(canUserManageAttendanceUsers(bus1Helper), false);

  assert.equal(canUserAccessBusFilter(superAdmin), true);
  assert.equal(canUserAccessBusFilter(allHelper), true);
  assert.equal(canUserAccessBusFilter(bus1Helper), false);

  assert.equal(canUserAccessMember(bus1Helper, { bus: 'bus1', isServant: false }), true);
  assert.equal(canUserAccessMember(bus1Helper, { bus: 'bus2', isServant: false }), false);
  assert.equal(canUserAccessMember(bus1Helper, { bus: '', isServant: true }), false);
  assert.equal(canUserAccessMember(superAdmin, { bus: '', isServant: true }), true);
});

test('buildLocalAttendanceMembers includes special-link & transferred members, excludes cancelled & test rows, and respects scope', () => {
  const superMembers = buildLocalAttendanceMembers(
    sampleRegistrations,
    { '1001_0': { going: true, returning: false } },
    superAdmin
  );
  // Active non-test members: 1001_0 (bus1), 1001_1 (transferred bus2), 1002_0 (special link bus2), 1003_0 (servant)
  assert.equal(superMembers.length, 4);
  assert.equal(superMembers.some((m) => m.memberId === '1001_2'), false); // cancelled excluded
  assert.equal(superMembers.some((m) => m.memberId === '1004_0'), false); // test excluded
  assert.equal(superMembers.some((m) => m.memberId === '1002_0'), true); // special link included
  assert.equal(superMembers.some((m) => m.memberId === '1003_0' && m.isServant), true);

  const bus1Only = buildLocalAttendanceMembers(sampleRegistrations, {}, bus1Helper);
  assert.equal(bus1Only.length, 1);
  assert.equal(bus1Only[0].memberId, '1001_0');
});

test('optimistic toggle and summary compute going & returning counts independently', () => {
  const initial = buildLocalAttendanceMembers(sampleRegistrations, {}, superAdmin);
  const s0 = computeAttendanceSummary(initial);
  assert.equal(s0.total, 4);
  assert.equal(s0.goingPresent, 0);
  assert.equal(s0.goingAbsent, 4);
  assert.equal(s0.bus1.total, 1);
  assert.equal(s0.bus2.total, 2);
  assert.equal(s0.servants.total, 1);

  const afterGoing = applyOptimisticAttendanceToggle(initial, '1001_0', 'going', true);
  assert.equal(afterGoing.summary.goingPresent, 1);
  assert.equal(afterGoing.summary.goingAbsent, 3);
  assert.equal(afterGoing.summary.returnPresent, 0);
  assert.equal(afterGoing.summary.bus1.goingPresent, 1);

  const afterReturn = applyOptimisticAttendanceToggle(afterGoing.members, '1002_0', 'returning', true);
  assert.equal(afterReturn.summary.goingPresent, 1);
  assert.equal(afterReturn.summary.returnPresent, 1);
  assert.equal(afterReturn.summary.bus2.returnPresent, 1);
});

test('filterAttendanceMembers supports Arabic search, phone search, status filter, and bus filter', () => {
  const members = buildLocalAttendanceMembers(
    sampleRegistrations,
    { '1001_0': { going: true, returning: false } },
    superAdmin
  );

  const byArabicName = filterAttendanceMembers(members, {
    user: superAdmin,
    phase: 'going',
    searchQuery: 'ابانوب',
    statusFilter: 'all',
    busFilter: 'all',
  });
  assert.equal(byArabicName.length, 1);
  assert.equal(byArabicName[0].memberId, '1001_0');

  const byPhone = filterAttendanceMembers(members, {
    user: superAdmin,
    phase: 'going',
    searchQuery: '01099998888',
    statusFilter: 'all',
    busFilter: 'all',
  });
  assert.equal(byPhone.length, 1);
  assert.equal(byPhone[0].memberId, '1002_0');

  const presentOnly = filterAttendanceMembers(members, {
    user: superAdmin,
    phase: 'going',
    searchQuery: '',
    statusFilter: 'present',
    busFilter: 'all',
  });
  assert.equal(presentOnly.length, 1);

  const bus2Only = filterAttendanceMembers(members, {
    user: superAdmin,
    phase: 'going',
    searchQuery: '',
    statusFilter: 'all',
    busFilter: 'bus2',
  });
  assert.equal(bus2Only.length, 2);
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

test('validateNewAttendanceUserInput rejects invalid usernames and short passwords', () => {
  assert.notEqual(
    validateNewAttendanceUserInput({
      displayName: 'مينا',
      newUsername: 'bad user',
      newPassword: 'secret',
      scope: 'bus1',
    }),
    null
  );
  assert.notEqual(
    validateNewAttendanceUserInput({
      displayName: 'مينا',
      newUsername: 'mina1',
      newPassword: '12',
      scope: 'bus1',
    }),
    null
  );
  assert.equal(
    validateNewAttendanceUserInput({
      displayName: 'مينا جرجس',
      newUsername: 'mina_bus1',
      newPassword: 'Mina@2026',
      scope: 'bus1',
    }),
    null
  );
});
