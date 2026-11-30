import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpecialAttendeeUrl,
  isSpecialAttendeeUrl,
  resolveActiveView,
  shouldBypassRegistrationClosed,
} from './viewRouting';
import { buildWhatsAppDetails, getCapacityCounts } from './validation';
import {
  DEFAULT_CAPACITY_LIMITS,
  DEFAULT_WHATSAPP_NUMBERS,
  type RegistrationRecord,
} from '../types/trip';

test('resolveActiveView detects special attendees link separately from public, servants, and admin', () => {
  assert.equal(resolveActiveView('', ''), 'public');
  assert.equal(resolveActiveView('?special=true', ''), 'special');
  assert.equal(resolveActiveView('?special=1', ''), 'special');
  assert.equal(resolveActiveView('?direct=true', ''), 'special');
  assert.equal(resolveActiveView('', '#special'), 'special');
  assert.equal(resolveActiveView('?servants=true', ''), 'servants');
  assert.equal(resolveActiveView('?admin=true', ''), 'admin');
  assert.equal(isSpecialAttendeeUrl('?special=true', ''), true);
  assert.equal(isSpecialAttendeeUrl('', ''), false);
});

test('buildSpecialAttendeeUrl constructs clean shareable ?special=true link', () => {
  assert.equal(
    buildSpecialAttendeeUrl('https://sudanchurchs.github.io', '/FrAntonious_Trip/'),
    'https://sudanchurchs.github.io/FrAntonious_Trip/?special=true'
  );
});

test('shouldBypassRegistrationClosed allows both servants and special-link attendees while blocking normal public registrations', () => {
  assert.equal(shouldBypassRegistrationClosed({}), false);
  assert.equal(shouldBypassRegistrationClosed({ isServant: false, isSpecialLink: false }), false);
  assert.equal(shouldBypassRegistrationClosed({ isServant: true }), true);
  assert.equal(shouldBypassRegistrationClosed({ isSpecialLink: true }), true);
});

test('special-link attendee without birthDate counts toward bus/color capacity and formats WhatsApp cleanly without age', () => {
  const specialAttendee: RegistrationRecord = {
    id: 2001,
    isSpecialLink: true,
    isGroup: false,
    bus: 'bus2',
    colorGroup: 'green',
    members: [
      {
        id: '2001_0',
        name: 'كيرلس مجدي فوزي',
        phone: '+201012345678',
        isMain: true,
        paid: true,
        cancelled: false,
        bus: 'bus2',
        colorGroup: 'green',
      },
    ],
    recipient: 'mekhail',
    paymentMethod: 'instapay',
    timestamp: '2026-11-30 10:00:00',
  };

  const counts = getCapacityCounts([specialAttendee], DEFAULT_CAPACITY_LIMITS);
  assert.equal(counts.buses.bus2.confirmed, 1);
  assert.equal(counts.colors.green.confirmed, 1);

  const wa = buildWhatsAppDetails(specialAttendee, DEFAULT_WHATSAPP_NUMBERS);
  assert.ok(wa.message.includes('كيرلس مجدي فوزي'));
  assert.ok(wa.message.includes('+201012345678'));
  assert.ok(wa.message.includes('الباص الثاني'));
  assert.ok(wa.message.includes('أخضر'));
  assert.ok(!wa.message.includes('العمر:'));
});
