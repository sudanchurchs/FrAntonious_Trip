export type ActiveView = 'public' | 'servants' | 'special' | 'admin' | 'attendance';

export function isAdminUrl(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  return params.get('admin') === 'true' || hash.toLowerCase() === '#admin';
}

export function isAttendanceUrl(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  const attParam = (params.get('attendance') || '').toLowerCase();
  const cleanHash = hash.toLowerCase();
  return attParam === 'true' || attParam === '1' || cleanHash === '#attendance';
}

export function isServantsUrl(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  const servantsParam = (params.get('servants') || '').toLowerCase();
  const roleParam = (params.get('role') || '').toLowerCase();
  const cleanHash = hash.toLowerCase();
  return (
    servantsParam === 'true' ||
    servantsParam === '1' ||
    roleParam === 'servants' ||
    roleParam === 'servant' ||
    cleanHash === '#servants'
  );
}

export function isSpecialAttendeeUrl(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  const specialParam = (params.get('special') || '').toLowerCase();
  const directParam = (params.get('direct') || '').toLowerCase();
  const attendeesParam = (params.get('attendees') || '').toLowerCase();
  const cleanHash = hash.toLowerCase();
  return (
    specialParam === 'true' ||
    specialParam === '1' ||
    directParam === 'true' ||
    directParam === '1' ||
    attendeesParam === 'true' ||
    attendeesParam === '1' ||
    cleanHash === '#special' ||
    cleanHash === '#direct'
  );
}

export function resolveActiveView(search: string, hash: string): ActiveView {
  if (isAdminUrl(search, hash)) return 'admin';
  if (isAttendanceUrl(search, hash)) return 'attendance';
  if (isServantsUrl(search, hash)) return 'servants';
  if (isSpecialAttendeeUrl(search, hash)) return 'special';
  return 'public';
}

export function buildSpecialAttendeeUrl(origin: string, pathname: string): string {
  return `${origin}${pathname}?special=true`;
}

export function buildAttendanceUrl(origin: string, pathname: string): string {
  return `${origin}${pathname}?attendance=true`;
}

export function shouldBypassRegistrationClosed(record: {
  isServant?: boolean;
  isSpecialLink?: boolean;
}): boolean {
  return Boolean(record.isServant || record.isSpecialLink);
}
