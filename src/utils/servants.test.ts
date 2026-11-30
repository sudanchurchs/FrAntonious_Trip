import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppDetails,
  calculateFinancialStats,
  getCapacityCounts,
  getMemberBus,
  getMemberColor,
  normalizeRegistrationRecord,
  validateAdminMemberName,
  validateServantName,
} from './validation';
import {
  DEFAULT_CAPACITY_LIMITS,
  DEFAULT_WHATSAPP_NUMBERS,
  PAYMENT_OPTIONS,
  SERVANT_PAYMENT_OPTIONS,
  type RegistrationRecord,
} from '../types/trip';

const sampleServantFayez: RegistrationRecord = {
  id: 1001,
  seqNo: 1,
  isServant: true,
  isGroup: false,
  members: [
    {
      id: '1001_0',
      name: 'مارك مجدي',
      phone: '',
      isMain: true,
      paid: true,
      cancelled: false,
    },
  ],
  recipient: 'fayez',
  paymentMethod: 'vf',
  timestamp: '2026-11-29 12:00:00',
};

const sampleServantMekhail: RegistrationRecord = {
  id: 1002,
  seqNo: 2,
  isServant: true,
  isGroup: false,
  members: [
    {
      id: '1002_0',
      name: 'بيتر سامح',
      phone: '',
      isMain: true,
      paid: false,
      cancelled: false,
    },
  ],
  recipient: 'mekhail',
  paymentMethod: 'orange',
  timestamp: '2026-11-29 12:05:00',
};

const sampleYouth: RegistrationRecord = {
  id: 1003,
  seqNo: 3,
  isGroup: false,
  bus: 'bus1',
  colorGroup: 'pink',
  members: [
    {
      id: '1003_0',
      name: 'أبانوب مجدي فايز',
      phone: '01234567890',
      birthDate: '2001-05-10',
      isMain: true,
      paid: true,
      cancelled: false,
      bus: 'bus1',
      colorGroup: 'pink',
    },
  ],
  recipient: 'mekhail',
  paymentMethod: 'instapay',
  timestamp: '2026-11-29 12:10:00',
};

test('validateServantName accepts 2+ word Arabic/Latin names and rejects 1-word or digits', () => {
  assert.equal(validateServantName('مارك مجدي').valid, true);
  assert.equal(validateServantName('مارك مجدي فايز').valid, true);
  assert.equal(validateServantName('Mark Magdy').valid, true);
  assert.equal(validateServantName('مارك').valid, false);
  assert.equal(validateServantName('مارك 123').valid, false);
  assert.equal(validateServantName('').valid, false);
});

test('validateAdminMemberName honors allowTwoWords for servants and keeps 3-word rule for youth', () => {
  assert.equal(validateAdminMemberName('مارك مجدي').valid, false);
  assert.equal(validateAdminMemberName('مارك مجدي', { allowTwoWords: true }).valid, true);
  assert.equal(validateAdminMemberName('أبانوب مجدي فايز').valid, true);
});

test('normalizeRegistrationRecord preserves isServant without forcing bus/color defaults', () => {
  const normalized = normalizeRegistrationRecord(sampleServantFayez);
  assert.equal(normalized.isServant, true);
  assert.equal(normalized.bus, undefined);
  assert.equal(normalized.colorGroup, undefined);
  assert.equal(getMemberBus(normalized.members[0], normalized), undefined);
  assert.equal(getMemberColor(normalized.members[0], normalized), undefined);
});

test('servants do not consume bus or color capacities even when paid', () => {
  const counts = getCapacityCounts(
    [sampleServantFayez, sampleServantMekhail, sampleYouth],
    DEFAULT_CAPACITY_LIMITS
  );
  assert.equal(counts.buses.bus1.confirmed, 1);
  assert.equal(counts.buses.bus2.confirmed, 0);
  assert.equal(counts.colors.pink.confirmed, 1);
  assert.equal(counts.colors.black.confirmed, 0);
  assert.equal(counts.colors.yellow.confirmed, 0);
  assert.equal(counts.colors.green.confirmed, 0);
});

test('servant invoices are credited to the chosen organizer (Fayez or Mekhail)', () => {
  const fayezStats = calculateFinancialStats([sampleServantFayez, sampleServantMekhail], 'fayez');
  const mekhailStats = calculateFinancialStats([sampleServantFayez, sampleServantMekhail], 'mekhail');

  assert.equal(fayezStats.expectedMoney, 250);
  assert.equal(fayezStats.paidMoney, 250);
  assert.equal(fayezStats.activePersons, 1);

  assert.equal(mekhailStats.expectedMoney, 250);
  assert.equal(mekhailStats.paidMoney, 0);
  assert.equal(mekhailStats.remainingMoney, 250);
  assert.equal(mekhailStats.activePersons, 1);
});

test('buildWhatsAppDetails formats servant message cleanly without bus/color/phone', () => {
  const details = buildWhatsAppDetails(sampleServantFayez, DEFAULT_WHATSAPP_NUMBERS);
  assert.ok(details.message.includes('خادم'));
  assert.ok(details.message.includes('مارك مجدي'));
  assert.ok(details.message.includes('250 جنيه'));
  assert.ok(details.message.includes('فايز فيكتور'));
  assert.ok(!details.message.includes('الباص:'));
  assert.ok(!details.message.includes('القروب اللوني:'));
  assert.equal(details.phoneNum, '201096656853');
});

test('SERVANT_PAYMENT_OPTIONS exposes only Fayez Victor methods while public PAYMENT_OPTIONS retains all 4', () => {
  assert.equal(SERVANT_PAYMENT_OPTIONS.length, 2);
  assert.deepEqual(
    SERVANT_PAYMENT_OPTIONS.map((o) => o.id),
    ['instapay_fayez', 'vf_fayez']
  );
  assert.ok(SERVANT_PAYMENT_OPTIONS.every((o) => o.recipient === 'fayez'));
  assert.ok(!SERVANT_PAYMENT_OPTIONS.some((o) => o.recipient === 'mekhail'));

  // Public registration page still retains both organizers (4 options total)
  assert.equal(PAYMENT_OPTIONS.length, 4);
  assert.equal(PAYMENT_OPTIONS.filter((o) => o.recipient === 'mekhail').length, 2);
  assert.equal(PAYMENT_OPTIONS.filter((o) => o.recipient === 'fayez').length, 2);
});
