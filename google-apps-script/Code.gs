/**
 * ============================================================================
 * Google Apps Script — قاعدة بيانات رحلة دير الأنبا أنطونيوس
 * (الإصدار عالي التزامن: طابور #seqNo + منع التكرار Idempotency + اختبار الضغط + حذف نهائي)
 * اجتماع شباب الثلاثة فتية
 * ============================================================================
 * خطوات التحديث (بدون تغيير رابط /exec):
 * 1. امسح الكود القديم في محرر Apps Script والصق هذا الكود بالكامل ثم اضغط حفظ (Ctrl + S).
 * 2. اضغط النشر (Deploy) > إدارة عمليات النشر (Manage deployments).
 * 3. اضغط أيقونة القلم (Edit) > اختر New version (إصدار جديد) > Deploy.
 * ============================================================================
 */

// اختياري: إذا أنشأت السكربت من داخل Google Sheet اترك هذا الحقل فارغاً كما هو.
const SPREADSHEET_ID = '';

// المفتاح المشترك مع لوحة المنظمين لتشغيل اختبار الضغط وتنظيف بيانات الاختبار
const ADMIN_SECRET = 'THREEYOUTH_ANTHONY_2026_ADMIN';

const SHEET_REGISTRATIONS = 'التسجيلات';
const SHEET_SUMMARY = 'ملخص_الحسابات';
const SHEET_ANALYTICS = 'إحصائيات_الزيارات';
const SHEET_DELETED_ARCHIVE = 'أرشيف_المحذوفين';
const SHEET_ATTENDANCE_ROUNDS = 'سجل_جولات_الحضور';
const SHEET_ATTENDANCE_ROUND_DETAILS = 'تفاصيل_جولات_الحضور';
const PROP_LAST_SEQ = 'LAST_QUEUE_SEQ_NO';
const PROP_SHOW_AVAILABILITY = 'TRIP_SHOW_AVAILABILITY';
const PROP_AVAILABILITY_VISIBILITY = 'TRIP_AVAILABILITY_VISIBILITY';
const PROP_MANUAL_UNAVAILABLE = 'TRIP_MANUAL_UNAVAILABLE';
const PROP_REGISTRATION_CLOSED = 'TRIP_REGISTRATION_CLOSED';
const PROP_BASELINE_UNIQUE = 'TRIP_BASELINE_UNIQUE';
const PROP_BASELINE_TOTAL = 'TRIP_BASELINE_TOTAL';
const PROP_BUS_LIMIT_1 = 'TRIP_LIMIT_BUS1';
const PROP_BUS_LIMIT_2 = 'TRIP_LIMIT_BUS2';
const PROP_COLOR_LIMIT_PINK = 'TRIP_LIMIT_COLOR_PINK';
const PROP_COLOR_LIMIT_BLACK = 'TRIP_LIMIT_COLOR_BLACK';
const PROP_COLOR_LIMIT_YELLOW = 'TRIP_LIMIT_COLOR_YELLOW';
const PROP_COLOR_LIMIT_GREEN = 'TRIP_LIMIT_COLOR_GREEN';
const PROP_ATTENDANCE_USERS = 'ATTENDANCE_USERS_LIST';
const PROP_ATTENDANCE_SESSIONS = 'ATTENDANCE_SESSIONS_MAP';
const PROP_ATTENDANCE_ACTIVE_ROUNDS = 'ATTENDANCE_ACTIVE_ROUNDS_V1';
const PROP_ATTENDANCE_SUPER_USER = 'ATTENDANCE_SUPER_ADMIN_USER';
const PROP_ATTENDANCE_SUPER_PASS = 'ATTENDANCE_SUPER_ADMIN_PASS';

// إعدادات حساب المسؤول الرئيسي الافتراضي لنظام الحضور (يمكن تغيير كلمة المرور من داخل النظام أو من Script Properties)
const DEFAULT_ATTENDANCE_SUPER_USER = 'mekhail';
const DEFAULT_ATTENDANCE_SUPER_PASS = 'Mekhail@2026';
const ATTENDANCE_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 ساعة

const TICKET_PRICE = 250;
const BUS_CAPACITY = 50;
const COLOR_GROUP_CAPACITY = 25;

// فهارس أعمدة الحضور (0-based) — تلي عمودي تاريخ الميلاد (R) والعمر (S) بدون المساس بأي بيانات سابقة
const ATT_COL_GOING = 19;  // Col 20 (T): حضور الذهاب
const ATT_COL_RETURN = 20; // Col 21 (U): حضور العودة

const HEADERS = [
  'كود الحجز',       // Col 1  (A)
  'معرف الفرد',      // Col 2  (B)
  'الاسم الثلاثي',   // Col 3  (C)
  'رقم الهاتف',      // Col 4  (D)
  'الصفة',           // Col 5  (E)
  'حالة الدفع',      // Col 6  (F)
  'ملغي',            // Col 7  (G)
  'الباص',           // Col 8  (H)
  'القروب اللوني',   // Col 9  (I)
  'نوع الحجز',       // Col 10 (J)
  'المسؤول المستلم', // Col 11 (K)
  'طريقة الدفع',     // Col 12 (L)
  'المدفوع (جنيه)',  // Col 13 (M)
  'تاريخ التسجيل',   // Col 14 (N)
  'رقم الطابور',     // Col 15 (O)
  'معرف الطلب',      // Col 16 (P)
  'وسم الاختبار',    // Col 17 (Q)
  'تاريخ الميلاد',   // Col 18 (R)
  'العمر',           // Col 19 (S)
  'حضور الذهاب',     // Col 20 (T)
  'حضور العودة',     // Col 21 (U)
];

const DELETED_ARCHIVE_HEADERS = [
  'كود الحجز',       // Col 1  (A)
  'معرف الفرد',      // Col 2  (B)
  'الاسم الثلاثي',   // Col 3  (C)
  'رقم الهاتف',      // Col 4  (D)
  'تاريخ الميلاد',   // Col 5  (E)
  'الصفة',           // Col 6  (F)
  'كان مدفوع',       // Col 7  (G)
  'كان ملغي',        // Col 8  (H)
  'الباص',           // Col 9  (I)
  'القروب اللوني',   // Col 10 (J)
  'نوع الحجز',       // Col 11 (K)
  'المسؤول المستلم', // Col 12 (L)
  'طريقة الدفع',     // Col 13 (M)
  'تاريخ التسجيل',   // Col 14 (N)
  'تاريخ المسح',     // Col 15 (O)
  'سبب المسح',       // Col 16 (P)
];

const ATTENDANCE_ROUNDS_HEADERS = [
  'معرف الجولة',    // Col 1  (A)
  'رقم النداء',     // Col 2  (B)
  'المرحلة',        // Col 3  (C)
  'النطاق',         // Col 4  (D)
  'الوقفة / ملاحظة', // Col 5  (E)
  'وقت التفريغ',    // Col 6  (F)
  'بواسطة',         // Col 7  (G)
  'الحاضرون',       // Col 8  (H)
  'الغائبون',       // Col 9  (I)
  'الإجمالي',       // Col 10 (J)
  'الباص الأول',    // Col 11 (K)
  'الباص الثاني',   // Col 12 (L)
  'تفاصيل_JSON',    // Col 13 (M)
];

const ATTENDANCE_ROUND_DETAILS_HEADERS = [
  'معرف الجولة',    // Col 1 (A)
  'رقم النداء',     // Col 2 (B)
  'المرحلة',        // Col 3 (C)
  'النطاق',         // Col 4 (D)
  'الوقفة / ملاحظة', // Col 5 (E)
  'وقت التفريغ',    // Col 6 (F)
  'بواسطة',         // Col 7 (G)
  'معرف الفرد',     // Col 8 (H)
  'الاسم الثلاثي',  // Col 9 (I)
  'الباص المسجل',   // Col 10 (J)
  'الحالة',         // Col 11 (K)
  'باص التحضير',    // Col 12 (L)
];

const BUS_LABELS = { bus1: 'الباص الأول', bus2: 'الباص الثاني' };
const BUS_CODES = { 'الباص الأول': 'bus1', 'الباص الثاني': 'bus2', bus1: 'bus1', bus2: 'bus2' };

const COLOR_LABELS = { pink: 'وردي', black: 'أسود', yellow: 'أصفر', green: 'أخضر' };
const COLOR_CODES = {
  'وردي': 'pink',
  'أسود': 'black',
  'أصفر': 'yellow',
  'أخضر': 'green',
  pink: 'pink',
  black: 'black',
  yellow: 'yellow',
  green: 'green',
  // توافق مع السجلات القديمة
  'أحمر': 'pink',
  'أزرق': 'black',
  red: 'pink',
  blue: 'black',
};

const RECIPIENT_LABELS = { mekhail: 'ميخائيل إدور', fayez: 'فايز فيكتور' };
const RECIPIENT_CODES = {
  'ميخائيل إدور': 'mekhail',
  'فايز فيكتور': 'fayez',
  mekhail: 'mekhail',
  fayez: 'fayez',
};

const PAYMENT_LABELS = {
  instapay: 'إنستا باي',
  orange: 'أورانج كاش',
  vf: 'فودافون كاش',
};
const PAYMENT_CODES = {
  'إنستا باي': 'instapay',
  'أورانج كاش': 'orange',
  'فودافون كاش': 'vf',
  instapay: 'instapay',
  orange: 'orange',
  vf: 'vf',
};

function getSpreadsheet_() {
  if (SPREADSHEET_ID && SPREADSHEET_ID.trim() !== '') {
    return SpreadsheetApp.openById(SPREADSHEET_ID.trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function nowCairoWithMs_() {
  return Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy/MM/dd HH:mm:ss.SSS');
}

function normalizeArabicName_(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function normalizePhoneKey_(value) {
  var arabicMap = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };
  var digits = String(value || '')
    .replace(/[٠-٩۰-۹]/g, function (ch) {
      return arabicMap[ch] || ch;
    })
    .replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.replace(/^20/, '').replace(/^0/, '');
}

function normalizeBirthDate_(value) {
  if (!value) return '';
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'Africa/Cairo', 'yyyy-MM-dd');
  }
  var s = String(value || '').replace(/^'/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return '';
}

function calculateAgeFromBirthDate_(birthDateStr) {
  var clean = normalizeBirthDate_(birthDateStr);
  if (!clean) return null;
  var parts = clean.split('-');
  var bYear = Number(parts[0]);
  var bMonth = Number(parts[1]);
  var bDay = Number(parts[2]);
  if (!bYear || bMonth < 1 || bMonth > 12 || bDay < 1 || bDay > 31) return null;

  var check = new Date(bYear, bMonth - 1, bDay);
  if (
    check.getFullYear() !== bYear ||
    check.getMonth() !== bMonth - 1 ||
    check.getDate() !== bDay
  ) {
    return null;
  }

  var todayParts = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd').split('-');
  var tYear = Number(todayParts[0]);
  var tMonth = Number(todayParts[1]);
  var tDay = Number(todayParts[2]);

  var age = tYear - bYear;
  if (tMonth < bMonth || (tMonth === bMonth && tDay < bDay)) {
    age--;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

function setupSheets() {
  migrateColorsToPinkAndBlack();
  return 'تمت تهيئة أوراق الشيت وتحديث الألوان بنجاح';
}

function ensureRegistrationsSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_REGISTRATIONS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_REGISTRATIONS);
  }

  if (sheet.getLastRow() === 0) {
    sheet.setRightToLeft(true);
    sheet.appendRow(HEADERS);
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange
      .setFontWeight('bold')
      .setBackground('#7C4518')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);

    sheet.getRange('D:D').setNumberFormat('@');
    sheet.getRange('A:B').setNumberFormat('@');
    sheet.getRange('P:P').setNumberFormat('@');
    sheet.getRange('R:R').setNumberFormat('@');

    const widths = [
      140, 160, 210, 150, 95, 95, 75, 110, 110, 90, 125, 115, 110, 185, 95, 180, 95, 120, 75, 110,
      110,
    ];
    widths.forEach(function (w, i) {
      sheet.setColumnWidth(i + 1, w);
    });
  } else if (sheet.getLastColumn() < HEADERS.length) {
    // ترقية تلقائية للأوراق القديمة بإضافة الأعمدة الجديدة (بما فيها عمودا الحضور T و U) بدون فقدان أي بيانات
    const missingStart = sheet.getLastColumn() + 1;
    const missingHeaders = HEADERS.slice(missingStart - 1);
    const range = sheet.getRange(1, missingStart, 1, missingHeaders.length);
    range
      .setValues([missingHeaders])
      .setFontWeight('bold')
      .setBackground('#7C4518')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.getRange('P:P').setNumberFormat('@');
    sheet.getRange('R:R').setNumberFormat('@');
    sheet.setColumnWidth(20, 110);
    sheet.setColumnWidth(21, 110);
    SpreadsheetApp.flush();
  }

  return sheet;
}

/**
 * ورقة أرشيف دائمة (للإضافة فقط — لا يُمسح منها أي صف أبداً)
 * لحفظ أسماء المخدومين الذين تم إلغاء ومسح حجزهم من الفواتير،
 * بحيث يظهرون دائماً في ملفات التصدير (Excel / PDF / CSV) دون الظهور في الفواتير.
 */
function ensureDeletedArchiveSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_DELETED_ARCHIVE);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_DELETED_ARCHIVE);
  }

  if (sheet.getLastRow() === 0) {
    sheet.setRightToLeft(true);
    sheet.appendRow(DELETED_ARCHIVE_HEADERS);
    var headerRange = sheet.getRange(1, 1, 1, DELETED_ARCHIVE_HEADERS.length);
    headerRange
      .setFontWeight('bold')
      .setBackground('#8B1E1E')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);

    sheet.getRange('A:B').setNumberFormat('@');
    sheet.getRange('D:E').setNumberFormat('@');
    sheet.getRange('N:O').setNumberFormat('@');

    var widths = [130, 160, 210, 150, 120, 105, 95, 95, 110, 110, 95, 125, 115, 180, 180, 150];
    widths.forEach(function (w, i) {
      sheet.setColumnWidth(i + 1, w);
    });
  }

  return sheet;
}

function appendRowsToDeletedArchive_(ss, rawRowsToArchive, deleteReason) {
  if (!rawRowsToArchive || rawRowsToArchive.length === 0) return;

  var archiveSheet = ensureDeletedArchiveSheet_(ss);
  var existingIds = {};
  var lastRow = archiveSheet.getLastRow();
  if (lastRow > 1) {
    var idCols = archiveSheet.getRange(2, 2, lastRow - 1, 1).getValues();
    for (var k = 0; k < idCols.length; k++) {
      var exId = String(idCols[k][0] || '').trim();
      if (exId) existingIds[exId] = true;
    }
  }

  var deletedAt = nowCairoWithMs_();
  var reasonLabel =
    deleteReason === 'invoice_deleted' ? 'مسح فاتورة بالكامل' : 'مسح فرد من فاتورة';
  var rowsToAppend = [];

  for (var i = 0; i < rawRowsToArchive.length; i++) {
    var row = rawRowsToArchive[i];
    if (!row || row.length === 0) continue;

    // لا نؤرشف بيانات اختبار الضغط (TEST) حتى لا تلوّث الأرشيف الدائم
    var tag = String(row[16] || '').trim().toUpperCase();
    var reqId = String(row[15] || '').trim();
    if (tag === 'TEST' || reqId.indexOf('test_') === 0) continue;

    var regIdStr = String(row[0] || '').trim();
    var memberIdStr = String(row[1] || '').trim();
    var nameStr = String(row[2] || '').trim();
    if (!nameStr && !memberIdStr) continue;
    if (memberIdStr && existingIds[memberIdStr]) continue;
    if (memberIdStr) existingIds[memberIdStr] = true;

    var phoneStr = String(row[3] || '').replace(/^'/, '').trim();
    var roleStr = String(row[4] || '').trim();
    var paidLabel = String(row[5] || '').trim() === 'مدفوع' ? 'نعم' : 'لا';
    var cancelledLabel = String(row[6] || '').trim() === 'نعم' ? 'نعم' : 'لا';
    var busStr = String(row[7] || '').trim();
    var colorStr = String(row[8] || '').trim();
    var bookingTypeStr = String(row[9] || '').trim();
    var recipientStr = String(row[10] || '').trim();
    var paymentStr = String(row[11] || '').trim();
    var registeredAtStr = String(row[13] || '').trim();
    var birthDateStr = normalizeBirthDate_(row[17]);

    rowsToAppend.push([
      "'" + regIdStr,
      "'" + memberIdStr,
      nameStr,
      phoneStr ? "'" + phoneStr : '',
      birthDateStr ? "'" + birthDateStr : '',
      roleStr,
      paidLabel,
      cancelledLabel,
      busStr,
      colorStr,
      bookingTypeStr,
      recipientStr,
      paymentStr,
      registeredAtStr ? "'" + registeredAtStr : '',
      "'" + deletedAt,
      reasonLabel,
    ]);
  }

  if (rowsToAppend.length > 0) {
    var startRow = archiveSheet.getLastRow() + 1;
    archiveSheet
      .getRange(startRow, 1, rowsToAppend.length, DELETED_ARCHIVE_HEADERS.length)
      .setValues(rowsToAppend);
    SpreadsheetApp.flush();
  }
}

function readDeletedArchive_(ss) {
  var sheet = ss.getSheetByName(SHEET_DELETED_ARCHIVE);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  var values = sheet
    .getRange(2, 1, lastRow - 1, DELETED_ARCHIVE_HEADERS.length)
    .getValues();
  var result = [];

  for (var i = values.length - 1; i >= 0; i--) {
    var r = values[i];
    var regIdRaw = String(r[0] || '').replace(/^'/, '').trim();
    var memberId = String(r[1] || '').replace(/^'/, '').trim();
    var name = String(r[2] || '').trim();
    if (!name && !memberId) continue;

    var phone = String(r[3] || '').replace(/^'/, '').trim();
    var birthDate = normalizeBirthDate_(r[4]);
    var roleText = String(r[5] || '').trim();
    var isServant = roleText === 'خادم' || String(r[10] || '').trim() === 'خادم';
    var isMain = roleText === 'رئيسي' || roleText === 'مشترك رئيسي' || isServant;
    var wasPaid = String(r[6] || '').trim() === 'نعم' || String(r[6] || '').trim() === 'مدفوع';
    var wasCancelled = String(r[7] || '').trim() === 'نعم';
    var busCode = BUS_CODES[String(r[8] || '').trim()] || undefined;
    var colorCode = COLOR_CODES[String(r[9] || '').trim()] || undefined;
    var isGroup = String(r[10] || '').trim() === 'مجموعة';
    var recipientCode = RECIPIENT_CODES[String(r[11] || '').trim()] || 'mekhail';
    var paymentCode = PAYMENT_CODES[String(r[12] || '').trim()] || 'instapay';
    var registeredAt = String(r[13] || '').replace(/^'/, '').trim();
    var deletedAt = String(r[14] || '').replace(/^'/, '').trim();
    var reasonText = String(r[15] || '').trim();
    var deleteReason =
      reasonText === 'مسح فاتورة بالكامل' || reasonText === 'invoice_deleted'
        ? 'invoice_deleted'
        : 'member_deleted';

    var parsedRegId = Number(regIdRaw);
    result.push({
      id: memberId || regIdRaw + '_' + i,
      regId: isFinite(parsedRegId) && parsedRegId > 0 ? parsedRegId : 0,
      memberId: memberId || regIdRaw + '_' + i,
      name: name,
      phone: phone,
      birthDate: birthDate || undefined,
      isMain: isMain,
      isServant: isServant,
      wasPaid: wasPaid,
      wasCancelled: wasCancelled,
      bus: busCode,
      colorGroup: colorCode,
      isGroup: isGroup,
      recipient: recipientCode,
      paymentMethod: paymentCode,
      registeredAt: registeredAt || '—',
      deletedAt: deletedAt || '—',
      deleteReason: deleteReason,
    });
  }

  return result;
}

function readRawRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  return sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getNextSeqNo_(existingRegs) {
  var props = PropertiesService.getScriptProperties();
  var stored = Number(props.getProperty(PROP_LAST_SEQ) || '0');
  var maxInSheet = 0;
  for (var i = 0; i < existingRegs.length; i++) {
    var s = Number(existingRegs[i].seqNo || 0);
    if (s > maxInSheet) maxInSheet = s;
  }
  var base = Math.max(stored, maxInSheet);
  var next = base + 1;
  props.setProperty(PROP_LAST_SEQ, String(next));
  return next;
}

function syncSeqProperty_(remainingRegs) {
  var props = PropertiesService.getScriptProperties();
  if (!remainingRegs || remainingRegs.length === 0) {
    props.setProperty(PROP_LAST_SEQ, '0');
    return;
  }
  var maxSeq = 0;
  for (var i = 0; i < remainingRegs.length; i++) {
    var s = Number(remainingRegs[i].seqNo || 0);
    if (s > maxSeq) maxSeq = s;
  }
  props.setProperty(PROP_LAST_SEQ, String(maxSeq));
}

function normalizeAvailabilityVisibility_(rawVis, fallbackShow) {
  var fb = fallbackShow !== false;
  var src = rawVis && typeof rawVis === 'object' ? rawVis : null;
  function pickBool(primary, alias) {
    if (src && typeof src[primary] === 'boolean') return src[primary];
    if (src && alias && typeof src[alias] === 'boolean') return src[alias];
    return fb;
  }
  var bus1 = pickBool('bus1', null);
  var bus2 = pickBool('bus2', null);
  var pink = pickBool('pink', 'red');
  var black = pickBool('black', 'blue');
  var yellow = pickBool('yellow', null);
  var green = pickBool('green', null);
  return {
    bus1: bus1,
    bus2: bus2,
    pink: pink,
    black: black,
    red: pink,
    blue: black,
    yellow: yellow,
    green: green,
  };
}

function normalizeManualUnavailable_(rawMap) {
  var src = rawMap && typeof rawMap === 'object' ? rawMap : null;
  function pickBool(primary, alias) {
    if (src && typeof src[primary] === 'boolean') return src[primary];
    if (src && alias && typeof src[alias] === 'boolean') return src[alias];
    return false;
  }
  var bus1 = pickBool('bus1', null);
  var bus2 = pickBool('bus2', null);
  var pink = pickBool('pink', 'red');
  var black = pickBool('black', 'blue');
  var yellow = pickBool('yellow', null);
  var green = pickBool('green', null);
  return {
    bus1: bus1,
    bus2: bus2,
    pink: pink,
    black: black,
    red: pink,
    blue: black,
    yellow: yellow,
    green: green,
  };
}

function getTripSettings_() {
  var props = PropertiesService.getScriptProperties();
  var rawShow = props.getProperty(PROP_SHOW_AVAILABILITY);
  var rawClosed = props.getProperty(PROP_REGISTRATION_CLOSED);
  var rawVisStr = props.getProperty(PROP_AVAILABILITY_VISIBILITY);
  var rawManualStr = props.getProperty(PROP_MANUAL_UNAVAILABLE);
  var fallbackShow = rawShow === null ? true : rawShow !== 'false';

  var parsedVis = null;
  if (rawVisStr) {
    try {
      parsedVis = JSON.parse(rawVisStr);
    } catch (err) {
      parsedVis = null;
    }
  }

  var parsedManual = null;
  if (rawManualStr) {
    try {
      parsedManual = JSON.parse(rawManualStr);
    } catch (err) {
      parsedManual = null;
    }
  }

  var availabilityVisibility = normalizeAvailabilityVisibility_(parsedVis, fallbackShow);
  var manualUnavailable = normalizeManualUnavailable_(parsedManual);
  var anyVisible =
    availabilityVisibility.bus1 ||
    availabilityVisibility.bus2 ||
    availabilityVisibility.pink ||
    availabilityVisibility.black ||
    availabilityVisibility.yellow ||
    availabilityVisibility.green;

  return {
    showAvailability: parsedVis ? anyVisible : fallbackShow,
    registrationClosed: rawClosed === 'true',
    availabilityVisibility: availabilityVisibility,
    manualUnavailable: manualUnavailable,
  };
}

function saveTripSettings_(showAvailability, registrationClosed, availabilityVisibility, manualUnavailable) {
  var props = PropertiesService.getScriptProperties();
  var cleanShow = showAvailability !== false;
  var cleanClosed = Boolean(registrationClosed);
  var vis = normalizeAvailabilityVisibility_(availabilityVisibility, cleanShow);
  var manual = normalizeManualUnavailable_(manualUnavailable);
  var anyVisible =
    vis.bus1 || vis.bus2 || vis.pink || vis.black || vis.yellow || vis.green;
  var effectiveShow = availabilityVisibility ? anyVisible : cleanShow;

  props.setProperties({
    TRIP_SHOW_AVAILABILITY: effectiveShow ? 'true' : 'false',
    TRIP_REGISTRATION_CLOSED: cleanClosed ? 'true' : 'false',
    TRIP_AVAILABILITY_VISIBILITY: JSON.stringify({
      bus1: vis.bus1,
      bus2: vis.bus2,
      pink: vis.pink,
      black: vis.black,
      red: vis.pink,
      blue: vis.black,
      yellow: vis.yellow,
      green: vis.green,
    }),
    TRIP_MANUAL_UNAVAILABLE: JSON.stringify({
      bus1: manual.bus1,
      bus2: manual.bus2,
      pink: manual.pink,
      black: manual.black,
      red: manual.pink,
      blue: manual.black,
      yellow: manual.yellow,
      green: manual.green,
    }),
  });

  return {
    showAvailability: effectiveShow,
    registrationClosed: cleanClosed,
    availabilityVisibility: vis,
    manualUnavailable: manual,
  };
}

function parsePositiveLimit_(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  var n = Number(raw);
  if (isNaN(n) || n < 0) return fallback;
  return Math.min(500, Math.floor(n));
}

function getCapacityLimits_() {
  var props = PropertiesService.getScriptProperties();
  var bus1 = parsePositiveLimit_(props.getProperty(PROP_BUS_LIMIT_1), BUS_CAPACITY);
  var bus2 = parsePositiveLimit_(props.getProperty(PROP_BUS_LIMIT_2), BUS_CAPACITY);
  var pink = parsePositiveLimit_(props.getProperty(PROP_COLOR_LIMIT_PINK), COLOR_GROUP_CAPACITY);
  var black = parsePositiveLimit_(props.getProperty(PROP_COLOR_LIMIT_BLACK), COLOR_GROUP_CAPACITY);
  var yellow = parsePositiveLimit_(props.getProperty(PROP_COLOR_LIMIT_YELLOW), COLOR_GROUP_CAPACITY);
  var green = parsePositiveLimit_(props.getProperty(PROP_COLOR_LIMIT_GREEN), COLOR_GROUP_CAPACITY);

  return {
    buses: { bus1: bus1, bus2: bus2 },
    colors: {
      pink: pink,
      black: black,
      red: pink,
      blue: black,
      yellow: yellow,
      green: green,
    },
  };
}

function saveCapacityLimits_(busLimits, colorLimits) {
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    TRIP_LIMIT_BUS1: String(busLimits.bus1),
    TRIP_LIMIT_BUS2: String(busLimits.bus2),
    TRIP_LIMIT_COLOR_PINK: String(colorLimits.pink),
    TRIP_LIMIT_COLOR_BLACK: String(colorLimits.black),
    TRIP_LIMIT_COLOR_YELLOW: String(colorLimits.yellow),
    TRIP_LIMIT_COLOR_GREEN: String(colorLimits.green),
  });
  return getCapacityLimits_();
}

function buildAvailabilityPayload_(registrations, limitsOverride) {
  var limits = limitsOverride || getCapacityLimits_();
  var busConfirmed = { bus1: 0, bus2: 0 };
  var busPending = { bus1: 0, bus2: 0 };
  var colorConfirmed = { pink: 0, black: 0, yellow: 0, green: 0 };
  var colorPending = { pink: 0, black: 0, yellow: 0, green: 0 };

  registrations.forEach(function (reg) {
    reg.members.forEach(function (m) {
      if (m.cancelled) return;
      var mBus = m.bus || reg.bus;
      var mColor = m.colorGroup || reg.colorGroup;
      if (m.paid) {
        if (busConfirmed[mBus] !== undefined) busConfirmed[mBus]++;
        if (colorConfirmed[mColor] !== undefined) colorConfirmed[mColor]++;
      } else {
        if (busPending[mBus] !== undefined) busPending[mBus]++;
        if (colorPending[mColor] !== undefined) colorPending[mColor]++;
      }
    });
  });

  function makeBus(key) {
    var confirmed = busConfirmed[key];
    var limit = limits.buses[key];
    return {
      confirmed: confirmed,
      pending: busPending[key],
      remaining: Math.max(0, limit - confirmed),
      limit: limit,
      isFull: confirmed >= limit,
    };
  }

  function makeColor(key) {
    var confirmed = colorConfirmed[key];
    var limit = limits.colors[key];
    return {
      confirmed: confirmed,
      pending: colorPending[key],
      remaining: Math.max(0, limit - confirmed),
      limit: limit,
      isFull: confirmed >= limit,
    };
  }

  var bus1Stat = makeBus('bus1');
  var bus2Stat = makeBus('bus2');
  var pinkStat = makeColor('pink');
  var blackStat = makeColor('black');
  var yellowStat = makeColor('yellow');
  var greenStat = makeColor('green');

  return {
    buses: {
      bus1: bus1Stat,
      bus2: bus2Stat,
    },
    colors: {
      pink: pinkStat,
      black: blackStat,
      red: pinkStat,
      blue: blackStat,
      yellow: yellowStat,
      green: greenStat,
    },
    busRemaining: {
      bus1: bus1Stat.remaining,
      bus2: bus2Stat.remaining,
    },
    busFull: {
      bus1: bus1Stat.isFull,
      bus2: bus2Stat.isFull,
    },
    colorRemaining: {
      pink: pinkStat.remaining,
      black: blackStat.remaining,
      red: pinkStat.remaining,
      blue: blackStat.remaining,
      yellow: yellowStat.remaining,
      green: greenStat.remaining,
    },
    colorFull: {
      pink: pinkStat.isFull,
      black: blackStat.isFull,
      red: pinkStat.isFull,
      blue: blackStat.isFull,
      yellow: yellowStat.isFull,
      green: greenStat.isFull,
    },
    busLimits: {
      bus1: limits.buses.bus1,
      bus2: limits.buses.bus2,
    },
    colorLimits: {
      pink: limits.colors.pink,
      black: limits.colors.black,
      red: limits.colors.pink,
      blue: limits.colors.black,
      yellow: limits.colors.yellow,
      green: limits.colors.green,
    },
  };
}

function buildAdminStatsPayload_(registrations) {
  function calcFor(recFilter) {
    var s = {
      expectedMoney: 0,
      paidMoney: 0,
      remainingMoney: 0,
      activePersons: 0,
      paidPersons: 0,
      cancelledPersons: 0,
      byPayment: {
        instapay: { expected: 0, paid: 0, persons: 0 },
        orange: { expected: 0, paid: 0, persons: 0 },
        vf: { expected: 0, paid: 0, persons: 0 },
      },
    };

    registrations.forEach(function (r) {
      if (recFilter && r.recipient !== recFilter) return;
      r.members.forEach(function (m) {
        if (m.cancelled) {
          s.cancelledPersons++;
        } else {
          s.activePersons++;
          s.expectedMoney += TICKET_PRICE;
          if (s.byPayment[r.paymentMethod]) {
            s.byPayment[r.paymentMethod].expected += TICKET_PRICE;
            s.byPayment[r.paymentMethod].persons++;
          }
          if (m.paid) {
            s.paidPersons++;
            s.paidMoney += TICKET_PRICE;
            if (s.byPayment[r.paymentMethod]) {
              s.byPayment[r.paymentMethod].paid += TICKET_PRICE;
            }
          }
        }
      });
    });

    s.remainingMoney = s.expectedMoney - s.paidMoney;
    return s;
  }

  return {
    mekhail: calcFor('mekhail'),
    fayez: calcFor('fayez'),
    overall: calcFor(null),
  };
}

function getCairoDateKey_() {
  return Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
}

function ensureAnalyticsSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_ANALYTICS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_ANALYTICS);
  }
  if (sheet.getLastRow() === 0) {
    sheet.setRightToLeft(true);
    sheet.appendRow(['التاريخ', 'الزوار الفريدين', 'إجمالي الزيارات']);
    sheet
      .getRange(1, 1, 1, 3)
      .setFontWeight('bold')
      .setBackground('#0B7285')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    sheet.getRange('A:A').setNumberFormat('@');
    sheet.setColumnWidth(1, 140);
    sheet.setColumnWidth(2, 140);
    sheet.setColumnWidth(3, 140);
  }
  return sheet;
}

function normalizeAnalyticsDateCell_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Africa/Cairo', 'yyyy-MM-dd');
  }
  var s = String(val).replace(/^'/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return s;
}

function getVisitorAnalytics_(ss) {
  var props = PropertiesService.getScriptProperties();
  var baselineUnique = Math.max(0, Math.floor(Number(props.getProperty(PROP_BASELINE_UNIQUE) || '0') || 0));
  var baselineTotal = Math.max(0, Math.floor(Number(props.getProperty(PROP_BASELINE_TOTAL) || '0') || 0));
  var todayDate = getCairoDateKey_();

  var trackedUnique = 0;
  var trackedTotal = 0;
  var todayUnique = 0;
  var todayTotal = 0;
  var daily = [];

  var sheet = ss.getSheetByName(SHEET_ANALYTICS);
  if (sheet && sheet.getLastRow() > 1) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
    for (var i = 0; i < rows.length; i++) {
      var dateStr = normalizeAnalyticsDateCell_(rows[i][0]);
      if (!dateStr) continue;
      var u = Math.max(0, Math.floor(Number(rows[i][1]) || 0));
      var t = Math.max(0, Math.floor(Number(rows[i][2]) || 0));
      trackedUnique += u;
      trackedTotal += t;
      if (dateStr === todayDate) {
        todayUnique += u;
        todayTotal += t;
      }
      daily.push({ date: dateStr, unique: u, total: t });
    }
  }

  // ترتيب الأيام من الأحدث للأقدم
  daily.sort(function (a, b) {
    return b.date.localeCompare(a.date);
  });

  return {
    trackedUnique: trackedUnique,
    trackedTotal: trackedTotal,
    baselineUnique: baselineUnique,
    baselineTotal: baselineTotal,
    grandUnique: trackedUnique + baselineUnique,
    grandTotal: trackedTotal + baselineTotal,
    todayDate: todayDate,
    todayUnique: todayUnique,
    todayTotal: todayTotal,
    daily: daily,
  };
}

function handleTrackVisit_(e) {
  var isAdminParam = String((e && e.parameter && e.parameter.isAdmin) || '0').trim();
  if (isAdminParam === '1' || isAdminParam.toLowerCase() === 'true') {
    return jsonOutput_({ ok: true, success: true, ignored: true });
  }

  var isUnique = String((e && e.parameter && e.parameter.unique) || '0').trim() === '1';
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return jsonOutput_({ ok: true, success: true, skipped: true });
  }

  try {
    var ss = getSpreadsheet_();
    var sheet = ensureAnalyticsSheet_(ss);
    var todayDate = getCairoDateKey_();
    var lastRow = sheet.getLastRow();

    if (lastRow > 1) {
      var rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
      for (var i = rows.length - 1; i >= 0; i--) {
        if (normalizeAnalyticsDateCell_(rows[i][0]) === todayDate) {
          var nextUnique = Math.max(0, Math.floor(Number(rows[i][1]) || 0)) + (isUnique ? 1 : 0);
          var nextTotal = Math.max(0, Math.floor(Number(rows[i][2]) || 0)) + 1;
          sheet.getRange(i + 2, 2, 1, 2).setValues([[nextUnique, nextTotal]]);
          return jsonOutput_({ ok: true, success: true });
        }
      }
    }

    var newRow = lastRow + 1;
    sheet.getRange(newRow, 1).setNumberFormat('@');
    sheet.getRange(newRow, 1, 1, 3).setValues([[todayDate, isUnique ? 1 : 0, 1]]);
    return jsonOutput_({ ok: true, success: true });
  } finally {
    lock.releaseLock();
  }
}

/**
 * قراءة البيانات:
 * - GET ?action=trackVisit&unique=1&isAdmin=0 : تسجيل زيارة خفيفة وسريعة
 * - GET ?action=availability : استجابة خفيفة وسريعة للمزامنة اللحظية (settings + availability فقط بدون بيانات شخصية)
 * - GET ?action=analytics&secret=... : إحصائيات الزوار للنافذة المنبثقة في لوحة المنظمين
 * - GET ?action=adminData&secret=... أو ?action=list : إرجاع الإعدادات + الإتاحة + الإحصائيات + المسجلين
 */
function doGet(e) {
  try {
    var action = String((e && e.parameter && e.parameter.action) || 'list').trim();

    if (action === 'trackVisit') {
      return handleTrackVisit_(e);
    }

    const ss = getSpreadsheet_();

    if (action === 'analytics') {
      var reqSecret = String((e && e.parameter && e.parameter.secret) || '');
      if (reqSecret !== ADMIN_SECRET) {
        return jsonOutput_({
          ok: false,
          success: false,
          error: 'غير مصرح بعرض إحصائيات الزوار.',
        });
      }
      return jsonOutput_({
        ok: true,
        success: true,
        analytics: getVisitorAnalytics_(ss),
      });
    }

    const sheet = ensureRegistrationsSheet_(ss);
    const registrations = parseRegistrationsFromValues_(readRawRows_(sheet));
    const settings = getTripSettings_();
    const capacities = getCapacityLimits_();
    const availability = buildAvailabilityPayload_(registrations, capacities);

    if (action === 'availability') {
      return jsonOutput_({
        ok: true,
        success: true,
        settings: settings,
        capacities: capacities,
        availability: availability,
      });
    }

    var responsePayload = {
      ok: true,
      success: true,
      settings: settings,
      capacities: capacities,
      availability: availability,
      registrations: registrations,
    };

    if (action === 'adminData') {
      responsePayload.analytics = getVisitorAnalytics_(ss);
      responsePayload.stats = buildAdminStatsPayload_(registrations);
      var adminSecretParam = String((e && e.parameter && e.parameter.secret) || '');
      if (adminSecretParam === ADMIN_SECRET) {
        responsePayload.deletedArchive = readDeletedArchive_(ss);
      }
    }

    return jsonOutput_(responsePayload);
  } catch (err) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: true,
      error: 'حدث خطأ أثناء قراءة البيانات: ' + String(err.message || err),
    });
  }
}

/**
 * جميع عمليات الكتابة والتعديل والحذف محمية بـ ScriptLock.
 * عند الضغط المتزامن العالي (50+ شخص في نفس الثانية) إذا انقضت مهلة الانتظار يرجع retryable: true
 * فيقوم الموقع بإعادة المحاولة تلقائياً بنفس requestId دون فقدان أي حجز أو تكراره.
 */
function doPost(e) {
  var payload;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ ok: false, success: false, error: 'لم يتم استلام بيانات الطلب.' });
    }
    payload = JSON.parse(e.postData.contents);
  } catch (parseErr) {
    return jsonOutput_({
      ok: false,
      success: false,
      error: 'تنسيق بيانات الطلب غير صحيح.',
    });
  }

  const action = String(payload.action || '');

  // عمليات القراءة السريعة لنظام الحضور تعمل بدون حجز ScriptLock لضمان تحديث لحظي كل 5 ثوانٍ دون تعطيل التسجيلات
  if (action === 'getAttendanceData') {
    try {
      const ssRead = getSpreadsheet_();
      const sheetRead = ensureRegistrationsSheet_(ssRead);
      return jsonOutput_(handleGetAttendanceData_(ssRead, sheetRead, payload));
    } catch (attReadErr) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: true,
        error: 'تعذر قراءة بيانات الحضور: ' + String(attReadErr.message || attReadErr),
      });
    }
  }

  if (action === 'getAttendanceUsers') {
    try {
      return jsonOutput_(handleGetAttendanceUsers_(payload));
    } catch (attUsersErr) {
      return jsonOutput_({
        ok: false,
        success: false,
        error: 'تعذر قراءة قائمة مسؤولي الحضور: ' + String(attUsersErr.message || attUsersErr),
      });
    }
  }

  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(10000);
  if (!acquired) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: true,
      error: 'السيرفر مزدحم حالياً، جارٍ تثبيت حجزك في الطابور...',
    });
  }

  try {
    // عمليات الدخول وإدارة الحضور والمستخدمين (مؤمّنة بحسابات الدخول وجلسات السيرفر)
    if (action === 'attendanceLogin') {
      return jsonOutput_(handleAttendanceLogin_(payload));
    }

    if (action === 'attendanceLogout') {
      return jsonOutput_(handleAttendanceLogout_(payload));
    }

    if (action === 'addAttendanceUser') {
      return jsonOutput_(handleAddAttendanceUser_(payload));
    }

    if (action === 'updateAttendanceUser') {
      return jsonOutput_(handleUpdateAttendanceUser_(payload));
    }

    if (action === 'deleteAttendanceUser') {
      return jsonOutput_(handleDeleteAttendanceUser_(payload));
    }

    const ss = getSpreadsheet_();
    const sheet = ensureRegistrationsSheet_(ss);

    if (action === 'toggleAttendance') {
      return jsonOutput_(handleToggleAttendance_(ss, sheet, payload));
    }

    if (action === 'resetAttendancePhase') {
      return jsonOutput_(handleResetAttendancePhase_(ss, sheet, payload));
    }

    if (action === 'register' || action === 'create') {
      return handleCreate_(ss, sheet, payload);
    }

    if (action === 'togglePaid') {
      return handleTogglePaid_(ss, sheet, Number(payload.regId), String(payload.memberId || ''));
    }

    if (action === 'toggleCancelled') {
      return handleToggleCancelled_(
        ss,
        sheet,
        Number(payload.regId),
        String(payload.memberId || '')
      );
    }

    if (action === 'approveAll') {
      return handleApproveAll_(ss, sheet, Number(payload.regId));
    }

    if (action === 'cancelAll') {
      return handleCancelAll_(ss, sheet, Number(payload.regId));
    }

    if (action === 'deleteMember') {
      return handleDeleteMember_(ss, sheet, payload);
    }

    if (action === 'deleteAll' || action === 'deleteReg') {
      return handleDeleteAll_(ss, sheet, payload);
    }

    if (action === 'updateSettings') {
      return handleUpdateSettings_(payload);
    }

    if (action === 'updateCapacities') {
      return handleUpdateCapacities_(ss, sheet, payload);
    }

    if (action === 'updateMemberName') {
      return handleUpdateMemberName_(ss, sheet, payload);
    }

    if (action === 'transferMember') {
      return handleTransferMember_(ss, sheet, payload);
    }

    if (action === 'updateBaselineVisits') {
      return handleUpdateBaselineVisits_(ss, payload);
    }

    if (action === 'clearTestData') {
      return handleClearTestData_(ss, sheet, String(payload.secret || ''));
    }

    if (action === 'approveAllTest') {
      return handleApproveAllTest_(ss, sheet, String(payload.secret || ''));
    }

    return jsonOutput_({ ok: false, success: false, error: 'عملية غير معروفة: ' + action });
  } catch (err) {
    var errMsg = String(err.message || err);
    var isTransient =
      errMsg.indexOf('too many times') !== -1 ||
      errMsg.indexOf('Timeout') !== -1 ||
      errMsg.indexOf('Service') !== -1 ||
      errMsg.indexOf('Lock') !== -1;

    return jsonOutput_({
      ok: false,
      success: false,
      retryable: isTransient,
      error: 'حدث خطأ أثناء تنفيذ العملية: ' + errMsg,
    });
  } finally {
    lock.releaseLock();
  }
}

function computeConfirmedCapacities_(registrations) {
  const buses = { bus1: 0, bus2: 0 };
  const colors = { pink: 0, black: 0, yellow: 0, green: 0 };

  registrations.forEach(function (reg) {
    reg.members.forEach(function (m) {
      if (!m.cancelled && m.paid) {
        var mBus = m.bus || reg.bus;
        var mColor = m.colorGroup || reg.colorGroup;
        if (buses[mBus] !== undefined) buses[mBus]++;
        if (colors[mColor] !== undefined) colors[mColor]++;
      }
    });
  });

  return { buses: buses, colors: colors };
}

function handleUpdateSettings_(payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بتعديل إعدادات صفحة التسجيل.',
    });
  }

  var current = getTripSettings_();
  var nextClosed =
    typeof payload.registrationClosed === 'boolean'
      ? payload.registrationClosed
      : current.registrationClosed;

  var nextVis = current.availabilityVisibility;
  var nextShow = current.showAvailability;

  if (payload.availabilityVisibility && typeof payload.availabilityVisibility === 'object') {
    var incoming = payload.availabilityVisibility;
    var curVis = current.availabilityVisibility;
    var nextBus1 = typeof incoming.bus1 === 'boolean' ? incoming.bus1 : curVis.bus1;
    var nextBus2 = typeof incoming.bus2 === 'boolean' ? incoming.bus2 : curVis.bus2;
    var nextPink =
      typeof incoming.pink === 'boolean'
        ? incoming.pink
        : typeof incoming.red === 'boolean'
          ? incoming.red
          : curVis.pink;
    var nextBlack =
      typeof incoming.black === 'boolean'
        ? incoming.black
        : typeof incoming.blue === 'boolean'
          ? incoming.blue
          : curVis.black;
    var nextYellow = typeof incoming.yellow === 'boolean' ? incoming.yellow : curVis.yellow;
    var nextGreen = typeof incoming.green === 'boolean' ? incoming.green : curVis.green;

    nextVis = {
      bus1: nextBus1,
      bus2: nextBus2,
      pink: nextPink,
      black: nextBlack,
      red: nextPink,
      blue: nextBlack,
      yellow: nextYellow,
      green: nextGreen,
    };
    nextShow = nextBus1 || nextBus2 || nextPink || nextBlack || nextYellow || nextGreen;
  } else if (typeof payload.showAvailability === 'boolean') {
    nextShow = payload.showAvailability;
    nextVis = normalizeAvailabilityVisibility_(null, nextShow);
  }

  var nextManual = current.manualUnavailable;
  if (payload.manualUnavailable && typeof payload.manualUnavailable === 'object') {
    var incManual = payload.manualUnavailable;
    var curManual = current.manualUnavailable;
    var mBus1 = typeof incManual.bus1 === 'boolean' ? incManual.bus1 : curManual.bus1;
    var mBus2 = typeof incManual.bus2 === 'boolean' ? incManual.bus2 : curManual.bus2;
    var mPink =
      typeof incManual.pink === 'boolean'
        ? incManual.pink
        : typeof incManual.red === 'boolean'
          ? incManual.red
          : curManual.pink;
    var mBlack =
      typeof incManual.black === 'boolean'
        ? incManual.black
        : typeof incManual.blue === 'boolean'
          ? incManual.blue
          : curManual.black;
    var mYellow = typeof incManual.yellow === 'boolean' ? incManual.yellow : curManual.yellow;
    var mGreen = typeof incManual.green === 'boolean' ? incManual.green : curManual.green;

    nextManual = {
      bus1: mBus1,
      bus2: mBus2,
      pink: mPink,
      black: mBlack,
      red: mPink,
      blue: mBlack,
      yellow: mYellow,
      green: mGreen,
    };
  }

  var saved = saveTripSettings_(nextShow, nextClosed, nextVis, nextManual);
  return jsonOutput_({
    ok: true,
    success: true,
    settings: saved,
  });
}

function handleUpdateBaselineVisits_(ss, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بتعديل رصيد الزيارات السابقة.',
    });
  }

  var baselineUnique = Math.max(0, Math.floor(Number(payload.baselineUnique) || 0));
  var baselineTotal = Math.max(0, Math.floor(Number(payload.baselineTotal) || 0));
  var props = PropertiesService.getScriptProperties();
  props.setProperty(PROP_BASELINE_UNIQUE, String(baselineUnique));
  props.setProperty(PROP_BASELINE_TOTAL, String(baselineTotal));

  return jsonOutput_({
    ok: true,
    success: true,
    analytics: getVisitorAnalytics_(ss),
  });
}

function handleUpdateMemberName_(ss, sheet, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بتعديل أسماء المسجلين.',
    });
  }

  var memberId = String(payload.memberId || '').trim();
  var cleanName = String(payload.newName || '').trim().replace(/\s+/g, ' ');
  if (!memberId) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'معرف الفرد غير موجود.',
    });
  }

  var words = cleanName ? cleanName.split(' ').filter(Boolean) : [];
  var values = readRawRows_(sheet);
  if (values.length === 0) {
    return jsonOutput_({ ok: false, success: false, retryable: false, error: 'لا توجد سجلات.' });
  }

  var matchIndex = -1;
  var newNameKey = normalizeArabicName_(cleanName);
  for (var i = 0; i < values.length; i++) {
    var rowMemberId = String(values[i][1] || '').trim();
    if (rowMemberId === memberId) {
      matchIndex = i;
    } else {
      var isCancelled = String(values[i][6] || '').trim() === 'نعم';
      if (!isCancelled && normalizeArabicName_(values[i][2]) === newNameKey) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error: 'الاسم الجديد مسجل بالفعل لشخص آخر: ' + cleanName,
        });
      }
    }
  }

  if (matchIndex === -1) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'الفرد غير موجود في قاعدة البيانات.',
    });
  }

  var isServantRow =
    String(values[matchIndex][4] || '').trim() === 'خادم' ||
    String(values[matchIndex][9] || '').trim() === 'خادم';
  var minWords = isServantRow ? 2 : 3;
  if (words.length < minWords) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: isServantRow
        ? 'يرجى كتابة اسم الخادم ثنائياً على الأقل (كلمتان مفصولتان بمسافة).'
        : 'الاسم يجب أن يكون ثلاثياً على الأقل (3 كلمات مفصولة بمسافة).',
    });
  }

  sheet.getRange(matchIndex + 2, 3).setValue(cleanName);
  values[matchIndex][2] = cleanName;
  var updatedRegs = parseRegistrationsFromValues_(values);

  return jsonOutput_({
    ok: true,
    success: true,
    registrations: updatedRegs,
  });
}

function handleTransferMember_(ss, sheet, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بنقل الأفراد بين الباصات والمجموعات.',
    });
  }

  var memberId = String(payload.memberId || '').trim();
  if (!memberId) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'معرف الفرد غير موجود.',
    });
  }

  var rawBus = String(payload.newBus || '').trim();
  var newBus = BUS_CODES[rawBus] || BUS_CODES[rawBus.toLowerCase()] || '';
  if (!newBus) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'اختيار الباص الجديد غير صحيح.',
    });
  }

  var rawColor = String(payload.newColor || '').trim();
  var newColor = COLOR_CODES[rawColor] || COLOR_CODES[rawColor.toLowerCase()] || '';
  if (!newColor) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'اختيار القروب اللوني غير صحيح.',
    });
  }

  var values = readRawRows_(sheet);
  if (values.length === 0) {
    return jsonOutput_({ ok: false, success: false, retryable: false, error: 'لا توجد سجلات.' });
  }

  var matchIndex = -1;
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][1] || '').trim() === memberId) {
      matchIndex = i;
      break;
    }
  }

  if (matchIndex === -1) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'الفرد غير موجود في قاعدة البيانات.',
    });
  }

  var isServantTransferRow =
    String(values[matchIndex][4] || '').trim() === 'خادم' ||
    String(values[matchIndex][9] || '').trim() === 'خادم';
  if (isServantTransferRow) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'تسجيل الخدام غير مرتبط بباص أو قروب لوني.',
    });
  }

  var isCancelled = String(values[matchIndex][6] || '').trim() === 'نعم';
  if (isCancelled) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'لا يمكن نقل فرد ملغي — يرجى استرجاعه أولاً.',
    });
  }

  var oldBus = BUS_CODES[String(values[matchIndex][7] || '').trim()] || 'bus1';
  var rawOldColor = String(values[matchIndex][8] || '').trim();
  var oldColor = COLOR_CODES[rawOldColor] || COLOR_CODES[rawOldColor.toLowerCase()] || 'pink';

  var existingRegs = parseRegistrationsFromValues_(values);
  var limits = getCapacityLimits_();

  if (oldBus === newBus && oldColor === newColor) {
    return jsonOutput_({
      ok: true,
      success: true,
      registrations: existingRegs,
      availability: buildAvailabilityPayload_(existingRegs, limits),
      stats: buildAdminStatsPayload_(existingRegs),
      capacities: limits,
    });
  }

  var caps = computeConfirmedCapacities_(existingRegs);
  if (newBus !== oldBus && caps.buses[newBus] >= limits.buses[newBus]) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error:
        'لا يمكن النقل: ' +
        BUS_LABELS[newBus] +
        ' ممتلئ بالفعل (' +
        caps.buses[newBus] +
        '/' +
        limits.buses[newBus] +
        ').',
    });
  }

  if (newColor !== oldColor && caps.colors[newColor] >= limits.colors[newColor]) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error:
        'لا يمكن النقل: قروب ' +
        COLOR_LABELS[newColor] +
        ' مكتمل بالفعل (' +
        caps.colors[newColor] +
        '/' +
        limits.colors[newColor] +
        ').',
    });
  }

  var nextBusLabel = BUS_LABELS[newBus];
  var nextColorLabel = COLOR_LABELS[newColor];
  sheet.getRange(matchIndex + 2, 8, 1, 2).setValues([[nextBusLabel, nextColorLabel]]);
  values[matchIndex][7] = nextBusLabel;
  values[matchIndex][8] = nextColorLabel;

  var updatedRegs = parseRegistrationsFromValues_(values);
  rebuildSummarySheet_(ss, updatedRegs);

  return jsonOutput_({
    ok: true,
    success: true,
    registrations: updatedRegs,
    availability: buildAvailabilityPayload_(updatedRegs, limits),
    stats: buildAdminStatsPayload_(updatedRegs),
    capacities: limits,
  });
}

function handleUpdateCapacities_(ss, sheet, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بتعديل سعة الباصات والمجموعات اللونية.',
    });
  }

  var current = getCapacityLimits_();
  var rawBuses = payload.buses || {};
  var rawColors = payload.colors || {};

  function parseStrictLimit(val, fallback, label) {
    if (val === undefined || val === null || val === '') return { ok: true, value: fallback };
    var n = Number(val);
    if (!isFinite(n) || n < 0 || n > 500 || Math.floor(n) !== n) {
      return { ok: false, error: 'قيمة السعة غير صحيحة لـ ' + label + ' (يجب أن تكون رقماً صحيحاً بين 0 و 500).' };
    }
    return { ok: true, value: n };
  }

  var b1 = parseStrictLimit(rawBuses.bus1, current.buses.bus1, BUS_LABELS.bus1);
  if (!b1.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: b1.error });
  var b2 = parseStrictLimit(rawBuses.bus2, current.buses.bus2, BUS_LABELS.bus2);
  if (!b2.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: b2.error });

  var rawPink = rawColors.pink !== undefined ? rawColors.pink : rawColors.red;
  var rawBlack = rawColors.black !== undefined ? rawColors.black : rawColors.blue;

  var cPink = parseStrictLimit(rawPink, current.colors.pink, 'قروب ' + COLOR_LABELS.pink);
  if (!cPink.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: cPink.error });
  var cBlack = parseStrictLimit(rawBlack, current.colors.black, 'قروب ' + COLOR_LABELS.black);
  if (!cBlack.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: cBlack.error });
  var cYellow = parseStrictLimit(rawColors.yellow, current.colors.yellow, 'قروب ' + COLOR_LABELS.yellow);
  if (!cYellow.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: cYellow.error });
  var cGreen = parseStrictLimit(rawColors.green, current.colors.green, 'قروب ' + COLOR_LABELS.green);
  if (!cGreen.ok) return jsonOutput_({ ok: false, success: false, retryable: false, error: cGreen.error });

  var nextBuses = { bus1: b1.value, bus2: b2.value };
  var nextColors = {
    pink: cPink.value,
    black: cBlack.value,
    yellow: cYellow.value,
    green: cGreen.value,
  };

  var registrations = parseRegistrationsFromValues_(readRawRows_(sheet));
  var confirmed = computeConfirmedCapacities_(registrations);

  var busKeys = ['bus1', 'bus2'];
  for (var bi = 0; bi < busKeys.length; bi++) {
    var bk = busKeys[bi];
    if (nextBuses[bk] < confirmed.buses[bk]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error:
          'لا يمكن تقليل سعة ' +
          BUS_LABELS[bk] +
          ' إلى ' +
          nextBuses[bk] +
          ' لأن عدد المؤكد دفعهم حالياً هو ' +
          confirmed.buses[bk] +
          ' فرد.',
      });
    }
  }

  var colorKeys = ['pink', 'black', 'yellow', 'green'];
  for (var ci = 0; ci < colorKeys.length; ci++) {
    var ck = colorKeys[ci];
    if (nextColors[ck] < confirmed.colors[ck]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error:
          'لا يمكن تقليل سعة قروب ' +
          COLOR_LABELS[ck] +
          ' إلى ' +
          nextColors[ck] +
          ' لأن عدد المؤكد دفعهم حالياً هو ' +
          confirmed.colors[ck] +
          ' فرد.',
      });
    }
  }

  var savedLimits = saveCapacityLimits_(nextBuses, nextColors);
  var availability = buildAvailabilityPayload_(registrations, savedLimits);
  rebuildSummarySheet_(ss, registrations);

  return jsonOutput_({
    ok: true,
    success: true,
    capacities: savedLimits,
    availability: availability,
  });
}

function handleCreate_(ss, sheet, payload) {
  const reg = payload.registration || payload;
  if (!reg || !Array.isArray(reg.members) || reg.members.length === 0) {
    return jsonOutput_({ ok: false, success: false, error: 'بيانات الحجز غير مكتملة.' });
  }

  const isTest = Boolean(payload.isTest || reg.isTest);
  const isServant = Boolean(payload.isServant || reg.isServant);
  const isSpecialLink = Boolean(payload.isSpecialLink || reg.isSpecialLink);
  if (isTest && String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({ ok: false, success: false, error: 'مفتاح اختبار الضغط غير مصرح به.' });
  }

  // حماية فورية: رفض أي تسجيل جديد للزوار إذا كان التسجيل مغلقاً من لوحة المنظمين
  // ملاحظة: صفحة تسجيل الخدام وصفحة التسجيل الخاصة بالمخدومين (?special=true) منفصلتان ولا تتأثران بإغلاق التسجيل العام
  var liveTripSettings = getTripSettings_();
  if (!isTest && !isServant && !isSpecialLink && liveTripSettings.registrationClosed) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      registrationClosed: true,
      error: 'التسجيل انتهى !! منتظرينكم في الرحلة',
    });
  }

  const defaultBusKey = BUS_CODES[reg.bus] || '';
  const rawDefaultColor = String(reg.colorGroup || '').trim();
  const defaultColorKey = COLOR_CODES[rawDefaultColor] || COLOR_CODES[rawDefaultColor.toLowerCase()] || '';
  const paymentKey = PAYMENT_CODES[reg.paymentMethod] || '';

  if (!paymentKey)
    return jsonOutput_({ ok: false, success: false, error: 'اختيار طريقة الدفع غير صحيح.' });

  const memberBusKeys = [];
  const memberColorKeys = [];
  for (var mc = 0; mc < reg.members.length; mc++) {
    var mItem = reg.members[mc];
    if (isServant) {
      memberBusKeys.push('');
      memberColorKeys.push('');
      continue;
    }
    var mBus = BUS_CODES[mItem.bus] || defaultBusKey;
    var rawMemberColor = String(mItem.colorGroup || '').trim();
    var mColor =
      COLOR_CODES[rawMemberColor] || COLOR_CODES[rawMemberColor.toLowerCase()] || defaultColorKey;
    if (!mBus) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'اختيار الباص غير صحيح للفرد رقم ' + (mc + 1) + '.',
      });
    }
    if (!mColor) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'اختيار القروب اللوني غير صحيح للفرد رقم ' + (mc + 1) + '.',
      });
    }
    memberBusKeys.push(mBus);
    memberColorKeys.push(mColor);
  }

  const busKey = memberBusKeys[0] || undefined;
  const colorKey = memberColorKeys[0] || undefined;
  var rawRecipient = String(reg.recipient || payload.recipient || '').trim();
  var explicitRecipient =
    RECIPIENT_CODES[rawRecipient] || RECIPIENT_CODES[rawRecipient.toLowerCase()] || '';
  var recipientKey;
  if (paymentKey === 'instapay') {
    recipientKey = explicitRecipient === 'fayez' ? 'fayez' : 'mekhail';
  } else if (paymentKey === 'vf') {
    recipientKey = explicitRecipient || 'fayez';
  } else {
    recipientKey = explicitRecipient || 'mekhail';
  }
  const requestId = String(payload.requestId || reg.requestId || '').trim();

  // قراءة واحدة فقط للشيت
  const rawRows = readRawRows_(sheet);
  const existingRegs = parseRegistrationsFromValues_(rawRows);

  // فحص منع التكرار (Idempotency): إذا تم حفظ نفس requestId مسبقاً أرجعه فوراً بدون تكرار
  if (requestId) {
    for (var k = 0; k < existingRegs.length; k++) {
      if (existingRegs[k].requestId && existingRegs[k].requestId === requestId) {
        var dup = existingRegs[k];
        return jsonOutput_({
          ok: true,
          success: true,
          duplicate: true,
          seqNo: dup.seqNo,
          timestamp: dup.timestamp,
          created: dup,
          data: { seqNo: dup.seqNo, timestamp: dup.timestamp, created: dup },
        });
      }
    }
  }

  // فحص منع تكرار الأسماء وأرقام الهواتف (داخل نفس الحجز ومع جميع المسجلين النشطين)
  var activeNamesMap = {};
  var activePhonesMap = {};
  existingRegs.forEach(function (existingReg) {
    existingReg.members.forEach(function (em) {
      if (em.cancelled) return;
      var nKey = normalizeArabicName_(em.name);
      var pKey = normalizePhoneKey_(em.phone);
      if (nKey) activeNamesMap[nKey] = true;
      if (pKey) activePhonesMap[pKey] = true;
    });
  });

  var batchNamesMap = {};
  var batchPhonesMap = {};
  for (var v = 0; v < reg.members.length; v++) {
    var vm = reg.members[v];
    var vName = String(vm.name || '').trim().replace(/\s+/g, ' ');
    var vPhone = isServant ? '' : String(vm.phone || '').trim();
    if (!vName || (!isServant && !vPhone)) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: isServant
          ? 'يرجى كتابة اسم الخادم بشكل صحيح.'
          : 'يوجد فرد بياناته غير مكتملة (الاسم أو رقم الهاتف).',
      });
    }
    var vBirthDate = isServant || isSpecialLink ? '' : normalizeBirthDate_(vm.birthDate);
    var vAge = isServant || isSpecialLink ? null : calculateAgeFromBirthDate_(vBirthDate);
    if (!isTest && !isServant && !isSpecialLink && (!vBirthDate || vAge === null)) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'تاريخ الميلاد غير صحيح أو غير مكتمل للفرد: ' + vName,
      });
    }
    var vNameKey = normalizeArabicName_(vName);
    var vPhoneKey = vPhone ? normalizePhoneKey_(vPhone) : '';

    if (batchNamesMap[vNameKey]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'الاسم مكرر داخل نفس الحجز — يجب كتابة اسم مختلف لكل شخص: ' + vName,
      });
    }
    if (vPhoneKey && batchPhonesMap[vPhoneKey]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error:
          'الرقم ده متسجل وموجود لمشارك آخر في نفس الحجز (' +
          vPhone +
          ') — يجب أن يكتب كل مرافق رقمه الخاص.',
      });
    }
    if (activeNamesMap[vNameKey]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'تم تسجيل هذا الاسم من قبل — الاسم ده موجود بالفعل: ' + vName,
      });
    }
    if (vPhoneKey && activePhonesMap[vPhoneKey]) {
      return jsonOutput_({
        ok: false,
        success: false,
        retryable: false,
        error: 'الرقم ده متسجل وموجود بالفعل: ' + vPhone,
      });
    }

    batchNamesMap[vNameKey] = true;
    if (vPhoneKey) batchPhonesMap[vPhoneKey] = true;
  }

  // التحقق الصارم من السعة المؤكدة للحجوزات الحقيقية (بشكل مستقل لكل باص ولكل قروب لوني مختار)
  // الخدام غير مرتبطين بباص أو قروب لوني ولا يستهلكون من سعة الشباب
  const incomingCount = reg.members.length;
  if (!isTest && !isServant) {
    const caps = computeConfirmedCapacities_(existingRegs);
    const limits = getCapacityLimits_();
    var needBuses = { bus1: 0, bus2: 0 };
    var needColors = { pink: 0, black: 0, yellow: 0, green: 0 };
    for (var nc = 0; nc < incomingCount; nc++) {
      needBuses[memberBusKeys[nc]] = (needBuses[memberBusKeys[nc]] || 0) + 1;
      needColors[memberColorKeys[nc]] = (needColors[memberColorKeys[nc]] || 0) + 1;
    }

    var manualUnavailable = liveTripSettings.manualUnavailable || {};

    var busKeysToCheck = ['bus1', 'bus2'];
    for (var bi = 0; bi < busKeysToCheck.length; bi++) {
      var bKey = busKeysToCheck[bi];
      var bNeed = needBuses[bKey] || 0;
      if (bNeed === 0) continue;
      if (manualUnavailable[bKey]) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error: BUS_LABELS[bKey] + ' غير متاح حالياً للتسجيل.',
        });
      }
      var busLimit = limits.buses[bKey];
      var busConfirmed = caps.buses[bKey];
      var busRemaining = Math.max(0, busLimit - busConfirmed);
      if (busConfirmed >= busLimit) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error: BUS_LABELS[bKey] + ' غير متاح حالياً.',
        });
      }
      if (bNeed > busRemaining) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error:
            'تم رفض التسجيل: العدد المطلوب (' +
            bNeed +
            ' أفراد) أكبر من المقاعد المتاحة في ' +
            BUS_LABELS[bKey] +
            ' (المتبقي ' +
            busRemaining +
            ' مقعد فقط). يمكنك تغيير الباص لبعض الأفراد أو تقليل العدد.',
        });
      }
    }

    var colorKeysToCheck = ['pink', 'black', 'yellow', 'green'];
    for (var ci = 0; ci < colorKeysToCheck.length; ci++) {
      var cKey = colorKeysToCheck[ci];
      var cNeed = needColors[cKey] || 0;
      if (cNeed === 0) continue;
      if (manualUnavailable[cKey]) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error: 'قروب ' + COLOR_LABELS[cKey] + ' غير متاح حالياً للتسجيل.',
        });
      }
      var colorLimit = limits.colors[cKey];
      var colorConfirmed = caps.colors[cKey];
      var colorRemaining = Math.max(0, colorLimit - colorConfirmed);
      if (colorConfirmed >= colorLimit) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error: 'قروب ' + COLOR_LABELS[cKey] + ' غير متاح حالياً.',
        });
      }
      if (cNeed > colorRemaining) {
        return jsonOutput_({
          ok: false,
          success: false,
          retryable: false,
          error:
            'تم رفض التسجيل: العدد المطلوب (' +
            cNeed +
            ' أفراد) أكبر من المقاعد المتاحة في قروب ' +
            COLOR_LABELS[cKey] +
            ' (المتبقي ' +
            colorRemaining +
            ' مقعد فقط). يمكنك تغيير اللون لبعض الأفراد أو تقليل العدد.',
        });
      }
    }
  }

  var regId = Number(reg.id) || Date.now();
  var existingIds = {};
  existingRegs.forEach(function (r) {
    existingIds[String(r.id)] = true;
  });
  while (existingIds[String(regId)]) {
    regId++;
  }

  const seqNo = getNextSeqNo_(existingRegs);
  const timestamp = nowCairoWithMs_();
  const isGroup = isServant ? false : incomingCount > 1 || Boolean(reg.isGroup);

  const rowsToInsert = [];
  const cleanMembers = [];

  for (var i = 0; i < reg.members.length; i++) {
    var m = reg.members[i];
    var cleanName = String(m.name || '').trim().replace(/\s+/g, ' ');
    var cleanPhone = isServant ? '' : String(m.phone || '').trim();
    var cleanBirthDate = isServant || isSpecialLink ? '' : normalizeBirthDate_(m.birthDate);
    var computedAge = isServant || isSpecialLink ? null : calculateAgeFromBirthDate_(cleanBirthDate);
    var memberId = regId + '_' + i;
    var isMain = i === 0;
    var mBusKey = memberBusKeys[i] || undefined;
    var mColorKey = memberColorKeys[i] || undefined;

    cleanMembers.push({
      id: memberId,
      name: cleanName,
      phone: cleanPhone,
      birthDate: cleanBirthDate || undefined,
      isMain: isMain,
      paid: false,
      cancelled: false,
      bus: mBusKey,
      colorGroup: mColorKey,
    });

    rowsToInsert.push([
      String(regId),
      memberId,
      cleanName,
      cleanPhone,
      isServant ? 'خادم' : isMain ? 'رئيسي' : 'مرافق',
      'لم يدفع',
      'لا',
      mBusKey ? BUS_LABELS[mBusKey] : '—',
      mColorKey ? COLOR_LABELS[mColorKey] : '—',
      isServant ? 'خادم' : isGroup ? 'مجموعة' : 'فردي',
      RECIPIENT_LABELS[recipientKey],
      PAYMENT_LABELS[paymentKey],
      0,
      timestamp,
      seqNo,
      requestId,
      isTest ? 'TEST' : '',
      cleanBirthDate,
      computedAge !== null ? computedAge : '',
      '', // Col 20 (T): حضور الذهاب
      '', // Col 21 (U): حضور العودة
    ]);
  }

  const startRow = rawRows.length + 2;
  sheet.getRange(startRow, 1, rowsToInsert.length, 2).setNumberFormat('@');
  sheet.getRange(startRow, 4, rowsToInsert.length, 1).setNumberFormat('@');
  sheet.getRange(startRow, 16, rowsToInsert.length, 1).setNumberFormat('@');
  sheet.getRange(startRow, 18, rowsToInsert.length, 1).setNumberFormat('@');
  sheet.getRange(startRow, 1, rowsToInsert.length, HEADERS.length).setValues(rowsToInsert);

  const createdRecord = {
    id: regId,
    requestId: requestId || undefined,
    seqNo: seqNo,
    isTest: isTest,
    isServant: isServant || undefined,
    isGroup: isGroup,
    members: cleanMembers,
    bus: busKey,
    colorGroup: colorKey,
    recipient: recipientKey,
    paymentMethod: paymentKey,
    timestamp: timestamp,
  };

  // تحديث ورقة الملخص فقط للحجوزات الحقيقية لتقليل زمن القفل لأقصى سرعة أثناء اختبار الضغط
  if (!isTest) {
    existingRegs.unshift(createdRecord);
    rebuildSummarySheet_(ss, existingRegs);
  }

  return jsonOutput_({
    ok: true,
    success: true,
    seqNo: seqNo,
    timestamp: timestamp,
    created: createdRecord,
    data: {
      seqNo: seqNo,
      timestamp: timestamp,
      created: createdRecord,
    },
    registrations: isTest ? undefined : existingRegs,
  });
}

function handleTogglePaid_(ss, sheet, regId, memberId) {
  const values = readRawRows_(sheet);
  const allRegs = parseRegistrationsFromValues_(values);

  const targetReg = allRegs.find(function (r) {
    return r.id === regId;
  });
  if (!targetReg) return jsonOutput_({ ok: false, success: false, error: 'الحجز غير موجود.' });

  const targetMember = targetReg.members.find(function (m) {
    return m.id === memberId;
  });
  if (!targetMember) return jsonOutput_({ ok: false, success: false, error: 'الفرد غير موجود.' });
  if (targetMember.cancelled) {
    return jsonOutput_({ ok: false, success: false, error: 'لا يمكن تأكيد دفع لفرد ملغي.' });
  }

  const nextPaid = !targetMember.paid;
  if (nextPaid && !targetReg.isServant) {
    const caps = computeConfirmedCapacities_(allRegs);
    const limits = getCapacityLimits_();
    var mBus = targetMember.bus || targetReg.bus;
    var mColor = targetMember.colorGroup || targetReg.colorGroup;
    if (mBus && limits.buses[mBus] !== undefined && caps.buses[mBus] >= limits.buses[mBus]) {
      return jsonOutput_({
        ok: false,
        success: false,
        error:
          'لا يمكن تأكيد الدفع: ' +
          BUS_LABELS[mBus] +
          ' — البص اتملا (' +
          limits.buses[mBus] +
          ' فرد مؤكد).',
      });
    }
    if (mColor && limits.colors[mColor] !== undefined && caps.colors[mColor] >= limits.colors[mColor]) {
      return jsonOutput_({
        ok: false,
        success: false,
        error:
          'لا يمكن تأكيد الدفع: قروب ' +
          COLOR_LABELS[mColor] +
          ' — القروب اكتمل (' +
          limits.colors[mColor] +
          ' فرد مؤكد).',
      });
    }
  }

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(regId) && String(values[i][1]) === String(memberId)) {
      var rowIndex = i + 2;
      sheet.getRange(rowIndex, 6).setValue(nextPaid ? 'مدفوع' : 'لم يدفع');
      sheet.getRange(rowIndex, 13).setValue(nextPaid ? TICKET_PRICE : 0);
      break;
    }
  }

  targetMember.paid = nextPaid;
  rebuildSummarySheet_(ss, allRegs);
  return jsonOutput_({ ok: true, success: true, registrations: allRegs });
}

function handleToggleCancelled_(ss, sheet, regId, memberId) {
  const values = readRawRows_(sheet);
  if (values.length === 0)
    return jsonOutput_({ ok: false, success: false, error: 'لا توجد سجلات.' });

  const allRegs = parseRegistrationsFromValues_(values);
  var found = false;
  var nextCancelled = false;

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(regId) && String(values[i][1]) === String(memberId)) {
      var rowIndex = i + 2;
      var currentlyCancelled = String(values[i][6]).trim() === 'نعم';
      nextCancelled = !currentlyCancelled;

      if (nextCancelled) {
        sheet.getRange(rowIndex, 6, 1, 2).setValues([['لم يدفع', 'نعم']]);
        sheet.getRange(rowIndex, 13).setValue(0);
      } else {
        sheet.getRange(rowIndex, 7).setValue('لا');
      }
      found = true;
      break;
    }
  }

  if (!found) return jsonOutput_({ ok: false, success: false, error: 'الفرد غير موجود.' });

  var targetReg = allRegs.find(function (r) {
    return r.id === regId;
  });
  if (targetReg) {
    var targetMember = targetReg.members.find(function (m) {
      return m.id === memberId;
    });
    if (targetMember) {
      targetMember.cancelled = nextCancelled;
      if (nextCancelled) targetMember.paid = false;
    }
  }

  rebuildSummarySheet_(ss, allRegs);
  return jsonOutput_({ ok: true, success: true, registrations: allRegs });
}

function handleApproveAll_(ss, sheet, regId) {
  const values = readRawRows_(sheet);
  const allRegs = parseRegistrationsFromValues_(values);

  const targetReg = allRegs.find(function (r) {
    return r.id === regId;
  });
  if (!targetReg) return jsonOutput_({ ok: false, success: false, error: 'الحجز غير موجود.' });

  const toApproveMembers = targetReg.members.filter(function (m) {
    return !m.cancelled && !m.paid;
  });

  if (toApproveMembers.length === 0) {
    return jsonOutput_({ ok: true, success: true, registrations: allRegs });
  }

  const caps = computeConfirmedCapacities_(allRegs);
  const limits = getCapacityLimits_();
  var needBuses = { bus1: 0, bus2: 0 };
  var needColors = { pink: 0, black: 0, yellow: 0, green: 0 };
  if (!targetReg.isServant) {
    toApproveMembers.forEach(function (m) {
      var mBus = m.bus || targetReg.bus;
      var mColor = m.colorGroup || targetReg.colorGroup;
      if (mBus) needBuses[mBus] = (needBuses[mBus] || 0) + 1;
      if (mColor) needColors[mColor] = (needColors[mColor] || 0) + 1;
    });
  }

  var bList = ['bus1', 'bus2'];
  for (var bi = 0; bi < bList.length; bi++) {
    var bKey = bList[bi];
    var bNeed = needBuses[bKey] || 0;
    if (bNeed === 0) continue;
    var busRemaining = Math.max(0, limits.buses[bKey] - caps.buses[bKey]);
    if (bNeed > busRemaining) {
      return jsonOutput_({
        ok: false,
        success: false,
        error:
          busRemaining === 0
            ? 'لا يمكن تأكيد الدفع: ' + BUS_LABELS[bKey] + ' — البص اتملا.'
            : 'لا يمكن تأكيد الكل (' +
              bNeed +
              ' أفراد في ' +
              BUS_LABELS[bKey] +
              '): المتبقي في ' +
              BUS_LABELS[bKey] +
              ' هو ' +
              busRemaining +
              ' مقعد فقط.',
      });
    }
  }

  var cList = ['pink', 'black', 'yellow', 'green'];
  for (var ci = 0; ci < cList.length; ci++) {
    var cKey = cList[ci];
    var cNeed = needColors[cKey] || 0;
    if (cNeed === 0) continue;
    var colorRemaining = Math.max(0, limits.colors[cKey] - caps.colors[cKey]);
    if (cNeed > colorRemaining) {
      return jsonOutput_({
        ok: false,
        success: false,
        error:
          colorRemaining === 0
            ? 'لا يمكن تأكيد الدفع: قروب ' + COLOR_LABELS[cKey] + ' — القروب اكتمل.'
            : 'لا يمكن تأكيد الكل (' +
              cNeed +
              ' أفراد في قروب ' +
              COLOR_LABELS[cKey] +
              '): المتبقي في قروب ' +
              COLOR_LABELS[cKey] +
              ' هو ' +
              colorRemaining +
              ' مقعد فقط.',
      });
    }
  }

  const numRows = values.length;
  const paidCol = [];
  const moneyCol = [];
  var changed = false;

  for (var i = 0; i < numRows; i++) {
    var isTarget = String(values[i][0]) === String(regId) && String(values[i][6]).trim() !== 'نعم';
    if (isTarget) {
      paidCol.push(['مدفوع']);
      moneyCol.push([TICKET_PRICE]);
      changed = true;
    } else {
      paidCol.push([values[i][5]]);
      moneyCol.push([values[i][12]]);
    }
  }

  if (changed) {
    sheet.getRange(2, 6, numRows, 1).setValues(paidCol);
    sheet.getRange(2, 13, numRows, 1).setValues(moneyCol);
  }

  targetReg.members.forEach(function (m) {
    if (!m.cancelled) m.paid = true;
  });

  rebuildSummarySheet_(ss, allRegs);
  return jsonOutput_({ ok: true, success: true, registrations: allRegs });
}

function handleCancelAll_(ss, sheet, regId) {
  const values = readRawRows_(sheet);
  if (values.length === 0)
    return jsonOutput_({ ok: false, success: false, error: 'لا توجد سجلات.' });

  const allRegs = parseRegistrationsFromValues_(values);
  const numRows = values.length;
  const matchedMap = {};
  var matchedCount = 0;
  var allCancelled = true;

  for (var i = 0; i < numRows; i++) {
    if (String(values[i][0]) === String(regId)) {
      matchedMap[i] = true;
      matchedCount++;
      if (String(values[i][6]).trim() !== 'نعم') {
        allCancelled = false;
      }
    }
  }

  if (matchedCount === 0) {
    return jsonOutput_({ ok: false, success: false, error: 'الحجز غير موجود.' });
  }

  const nextCancelled = !allCancelled;
  const statusCols = [];
  const moneyCol = [];

  for (var j = 0; j < numRows; j++) {
    if (matchedMap[j]) {
      var nextPaidVal = nextCancelled ? 'لم يدفع' : values[j][5];
      var nextCancelVal = nextCancelled ? 'نعم' : 'لا';
      var nextMoneyVal = nextCancelled ? 0 : values[j][12];
      statusCols.push([nextPaidVal, nextCancelVal]);
      moneyCol.push([nextMoneyVal]);
    } else {
      statusCols.push([values[j][5], values[j][6]]);
      moneyCol.push([values[j][12]]);
    }
  }

  sheet.getRange(2, 6, numRows, 2).setValues(statusCols);
  sheet.getRange(2, 13, numRows, 1).setValues(moneyCol);

  var targetReg = allRegs.find(function (r) {
    return r.id === regId;
  });
  if (targetReg) {
    targetReg.members.forEach(function (m) {
      m.cancelled = nextCancelled;
      if (nextCancelled) m.paid = false;
    });
  }

  rebuildSummarySheet_(ss, allRegs);
  return jsonOutput_({ ok: true, success: true, registrations: allRegs });
}

function handleDeleteMember_(ss, sheet, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بمسح الأفراد نهائياً.',
    });
  }

  var memberId = String(payload.memberId || '').trim();
  if (!memberId) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'معرف الفرد غير موجود.',
    });
  }

  const values = readRawRows_(sheet);
  if (values.length === 0) {
    return jsonOutput_({ ok: false, success: false, retryable: false, error: 'لا توجد سجلات.' });
  }

  var matchIndex = -1;
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][1] || '').trim() === memberId) {
      matchIndex = i;
      break;
    }
  }

  if (matchIndex === -1) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'الفرد غير موجود أو تم مسحه مسبقاً.',
    });
  }

  // أرشفة دائمة قبل المسح من ورقة الفواتير (لن تُمسح من أرشيف التصدير أبداً)
  appendRowsToDeletedArchive_(ss, [values[matchIndex]], 'member_deleted');

  var targetRegIdStr = String(values[matchIndex][0] || '').trim();
  sheet.deleteRow(matchIndex + 2);
  values.splice(matchIndex, 1);

  // إذا تبقى أفراد آخرون في نفس الفاتورة: تأكد من وجود فرد رئيسي وتحديث نوع الحجز إذا بقي فرد واحد
  var siblingIndices = [];
  var hasMainSibling = false;
  for (var s = 0; s < values.length; s++) {
    if (String(values[s][0] || '').trim() === targetRegIdStr) {
      siblingIndices.push(s);
      if (String(values[s][4] || '').trim() === 'رئيسي') {
        hasMainSibling = true;
      }
    }
  }

  if (siblingIndices.length > 0 && !hasMainSibling) {
    var firstIdx = siblingIndices[0];
    values[firstIdx][4] = 'رئيسي';
    sheet.getRange(firstIdx + 2, 5).setValue('رئيسي');
  }
  if (siblingIndices.length === 1) {
    var onlyIdx = siblingIndices[0];
    values[onlyIdx][9] = 'فردي';
    sheet.getRange(onlyIdx + 2, 10).setValue('فردي');
  }

  const updated = parseRegistrationsFromValues_(values);
  const limits = getCapacityLimits_();
  syncSeqProperty_(updated);
  rebuildSummarySheet_(ss, updated);

  return jsonOutput_({
    ok: true,
    success: true,
    registrations: updated,
    deletedArchive: readDeletedArchive_(ss),
    stats: buildAdminStatsPayload_(updated),
    availability: buildAvailabilityPayload_(updated, limits),
    capacities: limits,
  });
}

function handleDeleteAll_(ss, sheet, payload) {
  if (String(payload.secret || '') !== ADMIN_SECRET) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'غير مصرح بمسح الفاتورة نهائياً.',
    });
  }

  var regIdStr = String(payload.regId || '').trim();
  if (!regIdStr) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'كود الفاتورة غير موجود.',
    });
  }

  const values = readRawRows_(sheet);
  if (values.length === 0) {
    return jsonOutput_({ ok: false, success: false, retryable: false, error: 'لا توجد سجلات.' });
  }

  const matchedRowNumbers = [];
  const matchedRowsData = [];
  const remainingValues = [];

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim() === regIdStr) {
      matchedRowNumbers.push(i + 2);
      matchedRowsData.push(values[i]);
    } else {
      remainingValues.push(values[i]);
    }
  }

  if (matchedRowNumbers.length === 0) {
    return jsonOutput_({
      ok: false,
      success: false,
      retryable: false,
      error: 'الفاتورة غير موجودة أو تم مسحها مسبقاً.',
    });
  }

  // أرشفة دائمة لجميع أفراد الفاتورة قبل المسح من ورقة الفواتير
  appendRowsToDeletedArchive_(ss, matchedRowsData, 'invoice_deleted');

  var idx = matchedRowNumbers.length - 1;
  while (idx >= 0) {
    var endRow = matchedRowNumbers[idx];
    var startRow = endRow;
    while (idx > 0 && matchedRowNumbers[idx - 1] === startRow - 1) {
      idx--;
      startRow = matchedRowNumbers[idx];
    }
    sheet.deleteRows(startRow, endRow - startRow + 1);
    idx--;
  }

  const updated = parseRegistrationsFromValues_(remainingValues);
  const limits = getCapacityLimits_();
  syncSeqProperty_(updated);
  rebuildSummarySheet_(ss, updated);

  return jsonOutput_({
    ok: true,
    success: true,
    registrations: updated,
    deletedArchive: readDeletedArchive_(ss),
    stats: buildAdminStatsPayload_(updated),
    availability: buildAvailabilityPayload_(updated, limits),
    capacities: limits,
  });
}

/**
 * مسح جميع السجلات الموسومة بـ TEST فقط من الشيت (دون المساس بأي تسجيل حقيقي)
 * وإعادة تصفير العداد تلقائياً إذا أصبح الشيت فارغاً.
 */
function handleClearTestData_(ss, sheet, secret) {
  if (secret !== ADMIN_SECRET) {
    return jsonOutput_({ ok: false, success: false, error: 'غير مصرح بتنفيذ تنظيف بيانات الاختبار.' });
  }

  const values = readRawRows_(sheet);
  if (values.length === 0) {
    syncSeqProperty_([]);
    rebuildSummarySheet_(ss, []);
    return jsonOutput_({
      ok: true,
      success: true,
      deletedCount: 0,
      remainingCount: 0,
      registrations: [],
    });
  }

  const realRows = [];
  var deletedCount = 0;

  for (var i = 0; i < values.length; i++) {
    var tag = String(values[i][16] || '').trim().toUpperCase();
    var reqId = String(values[i][15] || '').trim();
    var isTestRow = tag === 'TEST' || reqId.indexOf('test_') === 0;
    if (isTestRow) {
      deletedCount++;
    } else {
      realRows.push(values[i]);
    }
  }

  if (deletedCount > 0) {
    const totalExistingRows = values.length;
    if (realRows.length === 0) {
      sheet.deleteRows(2, totalExistingRows);
    } else {
      sheet.getRange(2, 1, realRows.length, 2).setNumberFormat('@');
      sheet.getRange(2, 4, realRows.length, 1).setNumberFormat('@');
      sheet.getRange(2, 16, realRows.length, 1).setNumberFormat('@');
      sheet.getRange(2, 18, realRows.length, 1).setNumberFormat('@');
      sheet.getRange(2, 1, realRows.length, HEADERS.length).setValues(realRows);
      if (totalExistingRows > realRows.length) {
        sheet.deleteRows(realRows.length + 2, totalExistingRows - realRows.length);
      }
    }
  }

  const updated = parseRegistrationsFromValues_(realRows);
  syncSeqProperty_(updated);
  rebuildSummarySheet_(ss, updated);

  return jsonOutput_({
    ok: true,
    success: true,
    deletedCount: deletedCount,
    remainingCount: updated.length,
    registrations: updated,
  });
}

/**
 * تأكيد دفع سجلات اختبار الضغط دفعة واحدة حتى اكتمال سعة الباصات (50) والألوان (25)
 * لاختبار امتلاء الباصات والألوان والحسابات المالية كبيانات حقيقية تماماً.
 */
function handleApproveAllTest_(ss, sheet, secret) {
  if (secret !== ADMIN_SECRET) {
    return jsonOutput_({ ok: false, success: false, error: 'غير مصرح بتنفيذ هذه العملية.' });
  }

  const values = readRawRows_(sheet);
  if (values.length === 0) {
    return jsonOutput_({
      ok: true,
      success: true,
      approvedCount: 0,
      skippedCount: 0,
      registrations: [],
    });
  }

  const allRegs = parseRegistrationsFromValues_(values);
  const caps = computeConfirmedCapacities_(allRegs);
  const limits = getCapacityLimits_();
  const busRem = {
    bus1: Math.max(0, limits.buses.bus1 - caps.buses.bus1),
    bus2: Math.max(0, limits.buses.bus2 - caps.buses.bus2),
  };
  const colorRem = {
    pink: Math.max(0, limits.colors.pink - caps.colors.pink),
    black: Math.max(0, limits.colors.black - caps.colors.black),
    yellow: Math.max(0, limits.colors.yellow - caps.colors.yellow),
    green: Math.max(0, limits.colors.green - caps.colors.green),
  };

  const numRows = values.length;
  const paidCol = [];
  const moneyCol = [];
  var approvedCount = 0;
  var skippedCount = 0;

  for (var i = 0; i < numRows; i++) {
    var row = values[i];
    var tag = String(row[16] || '').trim().toUpperCase();
    var reqId = String(row[15] || '').trim();
    var isTestRow = tag === 'TEST' || reqId.indexOf('test_') === 0;
    var isCancelled = String(row[6] || '').trim() === 'نعم';
    var isPaid = String(row[5] || '').trim() === 'مدفوع';

    if (isTestRow && !isCancelled && !isPaid) {
      var busKey = BUS_CODES[String(row[7] || '').trim()] || 'bus1';
      var colorKey = COLOR_CODES[String(row[8] || '').trim()] || 'pink';
      if (busRem[busKey] > 0 && colorRem[colorKey] > 0) {
        busRem[busKey]--;
        colorRem[colorKey]--;
        paidCol.push(['مدفوع']);
        moneyCol.push([TICKET_PRICE]);
        row[5] = 'مدفوع';
        row[12] = TICKET_PRICE;
        approvedCount++;
      } else {
        paidCol.push([row[5]]);
        moneyCol.push([row[12]]);
        skippedCount++;
      }
    } else {
      paidCol.push([row[5]]);
      moneyCol.push([row[12]]);
    }
  }

  if (approvedCount > 0) {
    sheet.getRange(2, 6, numRows, 1).setValues(paidCol);
    sheet.getRange(2, 13, numRows, 1).setValues(moneyCol);
  }

  const updated = parseRegistrationsFromValues_(values);
  rebuildSummarySheet_(ss, updated);

  return jsonOutput_({
    ok: true,
    success: true,
    approvedCount: approvedCount,
    skippedCount: skippedCount,
    registrations: updated,
  });
}

function parseRegistrationsFromValues_(values) {
  if (!values || values.length === 0) return [];

  const byId = {};
  const orderedIds = [];

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rawId = String(row[0] || '').trim();
    if (!rawId) continue;

    var regId = Number(rawId);
    if (isNaN(regId)) continue;

    var memberId = String(row[1] || rawId + '_' + i).trim();
    var name = String(row[2] || '').trim();
    var phone = String(row[3] || '').replace(/^'/, '').trim();
    var roleLabel = String(row[4] || '').trim();
    var typeLabel = String(row[9] || '').trim();
    var isServant = roleLabel === 'خادم' || typeLabel === 'خادم';
    var isMain = roleLabel === 'رئيسي' || isServant;
    var paid = String(row[5] || '').trim() === 'مدفوع';
    var cancelled = String(row[6] || '').trim() === 'نعم';
    var rawBus = String(row[7] || '').trim();
    var parsedBus = BUS_CODES[rawBus] || '';
    var bus = isServant ? parsedBus || undefined : parsedBus || 'bus1';
    var rawColor = String(row[8] || '').trim();
    var parsedColor = COLOR_CODES[rawColor] || COLOR_CODES[rawColor.toLowerCase()] || '';
    var colorGroup = isServant ? parsedColor || undefined : parsedColor || 'pink';
    var isGroup = !isServant && typeLabel === 'مجموعة';
    var recipient = RECIPIENT_CODES[String(row[10] || '').trim()] || 'mekhail';
    var paymentMethod = PAYMENT_CODES[String(row[11] || '').trim()] || 'instapay';
    var timestamp =
      row[13] instanceof Date
        ? Utilities.formatDate(row[13], 'Africa/Cairo', 'yyyy/MM/dd HH:mm:ss.SSS')
        : String(row[13] || '').trim();
    var seqNoNum = Number(row[14] || 0);
    var requestId = String(row[15] || '').trim();
    var testTag = String(row[16] || '').trim().toUpperCase();
    var isTest = testTag === 'TEST' || requestId.indexOf('test_') === 0;
    var birthDate = normalizeBirthDate_(row[17]);

    if (!byId[regId]) {
      byId[regId] = {
        id: regId,
        requestId: requestId || undefined,
        seqNo: seqNoNum > 0 ? seqNoNum : undefined,
        isTest: isTest,
        isServant: isServant || undefined,
        isGroup: isGroup,
        members: [],
        bus: bus,
        colorGroup: colorGroup,
        recipient: recipient,
        paymentMethod: paymentMethod,
        timestamp: timestamp,
      };
      orderedIds.push(regId);
    }

    byId[regId].members.push({
      id: memberId,
      name: name,
      phone: phone,
      birthDate: birthDate || undefined,
      isMain: isMain,
      paid: paid,
      cancelled: cancelled,
      bus: bus,
      colorGroup: colorGroup,
    });
  }

  // ترتيب حسب رقم الطابور التنازلي (الأحدث أولاً)، وعند التساوي حسب الكود
  orderedIds.sort(function (a, b) {
    var sa = Number(byId[a].seqNo || 0);
    var sb = Number(byId[b].seqNo || 0);
    if (sb !== sa) return sb - sa;
    return b - a;
  });

  return orderedIds.map(function (id) {
    var r = byId[id];
    if (r.members.length > 1) r.isGroup = true;
    return r;
  });
}

function rebuildSummarySheet_(ss, registrations) {
  let summary = ss.getSheetByName(SHEET_SUMMARY);
  var isNew = false;
  if (!summary) {
    summary = ss.insertSheet(SHEET_SUMMARY);
    isNew = true;
  } else if (summary.getLastRow() === 0) {
    isNew = true;
  }

  function calcStats(recFilter) {
    var s = {
      active: 0,
      paid: 0,
      cancelled: 0,
      expectedMoney: 0,
      paidMoney: 0,
      remainingMoney: 0,
      instapay: { paid: 0, expected: 0, persons: 0 },
      orange: { paid: 0, expected: 0, persons: 0 },
      vf: { paid: 0, expected: 0, persons: 0 },
    };

    registrations.forEach(function (r) {
      if (recFilter && r.recipient !== recFilter) return;
      r.members.forEach(function (m) {
        if (m.cancelled) {
          s.cancelled++;
        } else {
          s.active++;
          s.expectedMoney += TICKET_PRICE;
          if (s[r.paymentMethod]) {
            s[r.paymentMethod].expected += TICKET_PRICE;
            s[r.paymentMethod].persons++;
          }
          if (m.paid) {
            s.paid++;
            s.paidMoney += TICKET_PRICE;
            if (s[r.paymentMethod]) {
              s[r.paymentMethod].paid += TICKET_PRICE;
            }
          }
        }
      });
    });

    s.remainingMoney = s.expectedMoney - s.paidMoney;
    return s;
  }

  var mekhail = calcStats('mekhail');
  var fayez = calcStats('fayez');
  var overall = calcStats(null);
  var caps = computeConfirmedCapacities_(registrations);
  var limits = getCapacityLimits_();

  var rows = [
    ['ملخص حسابات رحلة دير الأنبا أنطونيوس - اجتماع شباب الثلاثة فتية', '', '', '', '', '', ''],
    ['آخر تحديث:', nowCairoWithMs_(), '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['المسؤول', 'المطلوب (جنيه)', 'المدفوع (جنيه)', 'المتبقي (جنيه)', 'النشطين', 'المؤكدين بالدفع', 'الملغيين'],
    ['ميخائيل إدور', mekhail.expectedMoney, mekhail.paidMoney, mekhail.remainingMoney, mekhail.active, mekhail.paid, mekhail.cancelled],
    ['فايز فيكتور', fayez.expectedMoney, fayez.paidMoney, fayez.remainingMoney, fayez.active, fayez.paid, fayez.cancelled],
    ['الإجمالي العام', overall.expectedMoney, overall.paidMoney, overall.remainingMoney, overall.active, overall.paid, overall.cancelled],
    ['', '', '', '', '', '', ''],
    ['طريقة الدفع', 'المدفوع (جنيه)', 'المطلوب (جنيه)', 'عدد الأفراد النشطين', '', '', ''],
    ['إنستا باي', overall.instapay.paid, overall.instapay.expected, overall.instapay.persons, '', '', ''],
    ['أورانج كاش', overall.orange.paid, overall.orange.expected, overall.orange.persons, '', '', ''],
    ['فودافون كاش', overall.vf.paid, overall.vf.expected, overall.vf.persons, '', '', ''],
    ['', '', '', '', '', '', ''],
    ['الباص', 'المؤكدين بالدفع', 'السعة القصوى', 'المتبقي', 'الحالة', '', ''],
    ['الباص الأول', caps.buses.bus1, limits.buses.bus1, Math.max(0, limits.buses.bus1 - caps.buses.bus1), caps.buses.bus1 >= limits.buses.bus1 ? 'البص اتملا' : 'متاح', '', ''],
    ['الباص الثاني', caps.buses.bus2, limits.buses.bus2, Math.max(0, limits.buses.bus2 - caps.buses.bus2), caps.buses.bus2 >= limits.buses.bus2 ? 'البص اتملا' : 'متاح', '', ''],
    ['', '', '', '', '', '', ''],
    ['القروب اللوني', 'المؤكدين بالدفع', 'السعة القصوى', 'المتبقي', 'الحالة', '', ''],
    ['قروب وردي', caps.colors.pink, limits.colors.pink, Math.max(0, limits.colors.pink - caps.colors.pink), caps.colors.pink >= limits.colors.pink ? 'القروب اكتمل' : 'متاح', '', ''],
    ['قروب أسود', caps.colors.black, limits.colors.black, Math.max(0, limits.colors.black - caps.colors.black), caps.colors.black >= limits.colors.black ? 'القروب اكتمل' : 'متاح', '', ''],
    ['قروب أصفر', caps.colors.yellow, limits.colors.yellow, Math.max(0, limits.colors.yellow - caps.colors.yellow), caps.colors.yellow >= limits.colors.yellow ? 'القروب اكتمل' : 'متاح', '', ''],
    ['قروب أخضر', caps.colors.green, limits.colors.green, Math.max(0, limits.colors.green - caps.colors.green), caps.colors.green >= limits.colors.green ? 'القروب اكتمل' : 'متاح', '', ''],
    ['', '', '', '', '', '', ''],
    ['توزيع طرق الدفع حسب المستلم', 'المدفوع (جنيه)', 'المطلوب (جنيه)', 'عدد الأفراد النشطين', '', '', ''],
    ['إنستا باي — ميخائيل إدور', mekhail.instapay.paid, mekhail.instapay.expected, mekhail.instapay.persons, '', '', ''],
    ['إنستا باي — فايز فيكتور', fayez.instapay.paid, fayez.instapay.expected, fayez.instapay.persons, '', '', ''],
    ['أورانج كاش — ميخائيل إدور', mekhail.orange.paid, mekhail.orange.expected, mekhail.orange.persons, '', '', ''],
    ['فودافون كاش — فايز فيكتور', fayez.vf.paid, fayez.vf.expected, fayez.vf.persons, '', '', ''],
  ];

  summary.getRange(1, 1, rows.length, 7).setValues(rows);

  if (isNew) {
    summary.setRightToLeft(true);
    summary.getRange(1, 1).setFontWeight('bold').setFontSize(13);
    [4, 9, 14, 18, 24].forEach(function (rIdx) {
      summary.getRange(rIdx, 1, 1, 7).setFontWeight('bold').setBackground('#EFEAE1');
    });
    summary.setColumnWidth(1, 240);
    for (var c = 2; c <= 7; c++) {
      summary.setColumnWidth(c, 130);
    }
  }
}

/**
 * دالة مساعدة لتحديث عمود «القروب اللوني» في الشيت الفعلي من (أحمر -> وردي) و(أزرق -> أسود)
 * بما في ذلك تحديث المسجلين (نونسيا ناصر كرزون، مارينا ماجد لمعي، ديانا موسى توفيق،
 * لليان موسى توفيق، بطه امين بشاي، سانتي امين بشاي) إلى «وردي».
 */
function migrateColorsToPinkAndBlack() {
  const ss = getSpreadsheet_();
  const sheet = ensureRegistrationsSheet_(ss);
  const values = readRawRows_(sheet);
  if (values.length === 0) return;

  var colorCol = [];
  var changed = false;
  for (var i = 0; i < values.length; i++) {
    var raw = String(values[i][8] || '').trim();
    var mappedKey = COLOR_CODES[raw] || COLOR_CODES[raw.toLowerCase()];
    var nextLabel = mappedKey ? COLOR_LABELS[mappedKey] : raw;
    if (nextLabel !== raw) {
      changed = true;
      values[i][8] = nextLabel;
    }
    colorCol.push([nextLabel]);
  }

  if (changed) {
    sheet.getRange(2, 9, values.length, 1).setValues(colorCol);
  }
  const updated = parseRegistrationsFromValues_(values);
  rebuildSummarySheet_(ss, updated);
}

// ============================================================================
// نظام تسجيل الحضور (الذهاب والعودة) وإدارة صلاحيات المساعدين
// متوافق بالكامل مع هيكل الشيت (الأعمدة T و U) + كل التحديثات (الخدام، النقل، الرابط الخاص)
// ============================================================================

function sha256Hex_(input) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input || ''),
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = digest[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    if (s.length === 1) s = '0' + s;
    hex += s;
  }
  return hex;
}

function constantTimeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function hashAttendancePassword_(password, saltOverride) {
  var salt = saltOverride || Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var hash = sha256Hex_(salt + ':' + String(password || ''));
  return { salt: salt, hash: hash };
}

function verifyAttendancePassword_(userObj, plainPassword) {
  var raw = String(plainPassword || '').trim();
  if (!raw || !userObj) return false;
  if (userObj.passwordHash && userObj.passwordSalt) {
    var computed = sha256Hex_(userObj.passwordSalt + ':' + raw);
    return constantTimeEquals_(computed, userObj.passwordHash);
  }
  // توافق مرحلي إذا وُجد مستخدم قديم محفوظ بنص صريح في الخصائص
  if (userObj.password) {
    return constantTimeEquals_(String(userObj.password), raw);
  }
  return false;
}

function getAttendanceUsersList_() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty(PROP_ATTENDANCE_USERS);
  var users = [];
  var changed = false;

  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) users = parsed;
    } catch (e) {
      users = [];
    }
  }

  // ترقية أي كلمات مرور نصية قديمة تلقائياً إلى SHA-256 + Salt وضبط الصلاحيات الجديدة
  for (var i = 0; i < users.length; i++) {
    if (!users[i]) continue;
    if (users[i].password && !users[i].passwordHash) {
      var hashed = hashAttendancePassword_(users[i].password);
      users[i].passwordSalt = hashed.salt;
      users[i].passwordHash = hashed.hash;
      delete users[i].password;
      changed = true;
    }
    var isSuperItem = users[i].role === 'super_admin';
    var normPhones = isSuperItem ? true : Boolean(users[i].canViewPhones);
    var normGoing = isSuperItem ? true : users[i].canTakeGoing !== false;
    var normReturning = isSuperItem ? true : users[i].canTakeReturning !== false;
    var normReset = isSuperItem ? true : Boolean(users[i].canResetAttendance);
    if (
      users[i].canViewPhones !== normPhones ||
      users[i].canTakeGoing !== normGoing ||
      users[i].canTakeReturning !== normReturning ||
      users[i].canResetAttendance !== normReset
    ) {
      users[i].canViewPhones = normPhones;
      users[i].canTakeGoing = normGoing;
      users[i].canTakeReturning = normReturning;
      users[i].canResetAttendance = normReset;
      changed = true;
    }
  }

  // ضمان وجود حساب ميخائيل إدور كسوبر أدمن دائماً
  var hasSuperAdmin = users.some(function (u) {
    return u && u.role === 'super_admin';
  });
  if (!hasSuperAdmin) {
    var superUsername = String(
      props.getProperty(PROP_ATTENDANCE_SUPER_USER) || DEFAULT_ATTENDANCE_SUPER_USER
    )
      .trim()
      .toLowerCase();
    var superPass = String(
      props.getProperty(PROP_ATTENDANCE_SUPER_PASS) || DEFAULT_ATTENDANCE_SUPER_PASS
    ).trim();
    var superHash = hashAttendancePassword_(superPass);

    users.unshift({
      id: 'super_mekhail',
      displayName: 'ميخائيل إدور',
      username: superUsername,
      passwordSalt: superHash.salt,
      passwordHash: superHash.hash,
      role: 'super_admin',
      scope: 'all',
      canViewPhones: true,
      canTakeGoing: true,
      canTakeReturning: true,
      canResetAttendance: true,
      active: true,
      createdAt: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy/MM/dd HH:mm'),
    });
    changed = true;
  }

  if (changed) {
    props.setProperty(PROP_ATTENDANCE_USERS, JSON.stringify(users));
  }

  return users;
}

function saveAttendanceUsersList_(users) {
  PropertiesService.getScriptProperties().setProperty(
    PROP_ATTENDANCE_USERS,
    JSON.stringify(users)
  );
}

function getAttendanceSessionsMap_() {
  var raw = PropertiesService.getScriptProperties().getProperty(PROP_ATTENDANCE_SESSIONS);
  if (!raw) return {};
  try {
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveAttendanceSessionsMap_(sessions) {
  var now = Date.now();
  var pruned = {};
  var keys = Object.keys(sessions || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (sessions[k] && Number(sessions[k].expiresAt || 0) > now) {
      pruned[k] = sessions[k];
    }
  }
  PropertiesService.getScriptProperties().setProperty(
    PROP_ATTENDANCE_SESSIONS,
    JSON.stringify(pruned)
  );
}

function createAttendanceSession_(userId) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var sessions = getAttendanceSessionsMap_();
  sessions[token] = {
    userId: userId,
    expiresAt: Date.now() + ATTENDANCE_SESSION_TTL_MS,
  };
  saveAttendanceSessionsMap_(sessions);
  return token;
}

function revokeAttendanceSessionToken_(token) {
  var clean = String(token || '').trim();
  if (!clean) return;
  var sessions = getAttendanceSessionsMap_();
  if (sessions[clean]) {
    delete sessions[clean];
    saveAttendanceSessionsMap_(sessions);
  }
}

function revokeUserAttendanceSessions_(userId) {
  var targetId = String(userId || '').trim();
  if (!targetId) return;
  var sessions = getAttendanceSessionsMap_();
  var changed = false;
  var keys = Object.keys(sessions);
  for (var i = 0; i < keys.length; i++) {
    if (sessions[keys[i]] && sessions[keys[i]].userId === targetId) {
      delete sessions[keys[i]];
      changed = true;
    }
  }
  if (changed) {
    saveAttendanceSessionsMap_(sessions);
  }
}

function authenticateAttendanceCredentials_(username, password) {
  var uName = String(username || '').trim().toLowerCase();
  var uPass = String(password || '').trim();
  if (!uName || !uPass) return null;

  var users = getAttendanceUsersList_();
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (
      String(u.username || '').trim().toLowerCase() === uName &&
      u.active !== false &&
      verifyAttendancePassword_(u, uPass)
    ) {
      return u;
    }
  }
  return null;
}

function authenticateAttendanceRequest_(body) {
  var token = String((body && body.authToken) || '').trim();
  if (token) {
    var sessions = getAttendanceSessionsMap_();
    var entry = sessions[token];
    if (entry && Number(entry.expiresAt || 0) > Date.now()) {
      var users = getAttendanceUsersList_();
      for (var i = 0; i < users.length; i++) {
        if (users[i].id === entry.userId && users[i].active !== false) {
          return users[i];
        }
      }
    }
    return null;
  }

  // توافق خلفي إذا تم الإرسال باسم المستخدم وكلمة المرور مباشرة
  if (body && body.authUsername && body.authPassword) {
    return authenticateAttendanceCredentials_(body.authUsername, body.authPassword);
  }

  return null;
}

function userCanViewPhones_(user) {
  return Boolean(user && (user.role === 'super_admin' || user.canViewPhones === true));
}

function userCanTakePhase_(user, phase) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (phase === 'going') return user.canTakeGoing !== false;
  if (phase === 'returning') return user.canTakeReturning !== false;
  return false;
}

function userCanResetAttendance_(user) {
  return Boolean(user && (user.role === 'super_admin' || user.canResetAttendance === true));
}

function safeSheetText_(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

function getAttendanceActiveRounds_() {
  var fallback = { going: { bus1: 1, bus2: 1 }, returning: { bus1: 1, bus2: 1 } };
  var raw = PropertiesService.getScriptProperties().getProperty(PROP_ATTENDANCE_ACTIVE_ROUNDS);
  if (!raw) return fallback;
  try {
    var parsed = JSON.parse(raw);
    var g = parsed && parsed.going ? parsed.going : {};
    var r = parsed && parsed.returning ? parsed.returning : {};
    return {
      going: {
        bus1: Math.max(1, Math.floor(Number(g.bus1) || 1)),
        bus2: Math.max(1, Math.floor(Number(g.bus2) || 1)),
      },
      returning: {
        bus1: Math.max(1, Math.floor(Number(r.bus1) || 1)),
        bus2: Math.max(1, Math.floor(Number(r.bus2) || 1)),
      },
    };
  } catch (e) {
    return fallback;
  }
}

function saveAttendanceActiveRounds_(rounds) {
  PropertiesService.getScriptProperties().setProperty(
    PROP_ATTENDANCE_ACTIVE_ROUNDS,
    JSON.stringify(rounds)
  );
}

function ensureAttendanceRoundsSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_ATTENDANCE_ROUNDS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_ATTENDANCE_ROUNDS);
    sheet.setRightToLeft(true);
    sheet.getRange(1, 1, 1, ATTENDANCE_ROUNDS_HEADERS.length).setValues([ATTENDANCE_ROUNDS_HEADERS]);
    sheet.getRange(1, 1, 1, ATTENDANCE_ROUNDS_HEADERS.length).setFontWeight('bold').setBackground('#EDF8FA');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureAttendanceRoundDetailsSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_ATTENDANCE_ROUND_DETAILS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_ATTENDANCE_ROUND_DETAILS);
    sheet.setRightToLeft(true);
    sheet
      .getRange(1, 1, 1, ATTENDANCE_ROUND_DETAILS_HEADERS.length)
      .setValues([ATTENDANCE_ROUND_DETAILS_HEADERS]);
    sheet
      .getRange(1, 1, 1, ATTENDANCE_ROUND_DETAILS_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#FAF4EC');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readAttendanceRoundsForUser_(ss, user) {
  var sheet = ss.getSheetByName(SHEET_ATTENDANCE_ROUNDS);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var rows = sheet.getRange(2, 1, lastRow - 1, ATTENDANCE_ROUNDS_HEADERS.length).getValues();
  var isBusHelper =
    user && user.role !== 'super_admin' && (user.scope === 'bus1' || user.scope === 'bus2');
  var list = [];

  for (var i = rows.length - 1; i >= 0; i--) {
    var row = rows[i];
    var id = String(row[0] || '').trim();
    if (!id) continue;

    var roundNumber = Math.max(1, Math.floor(Number(row[1]) || 1));
    var rawPhase = String(row[2] || '').trim();
    var phase = rawPhase === 'returning' || rawPhase.indexOf('العودة') !== -1 ? 'returning' : 'going';
    var rawScope = String(row[3] || '').trim();
    var scope =
      rawScope === 'bus1' || rawScope === 'الباص الأول'
        ? 'bus1'
        : rawScope === 'bus2' || rawScope === 'الباص الثاني'
          ? 'bus2'
          : 'all';

    if (isBusHelper && scope !== 'all' && scope !== user.scope) {
      continue;
    }

    var label = String(row[4] || '').replace(/^'/, '').trim();
    var archivedAt = String(row[5] || '').trim();
    var archivedBy = String(row[6] || '').replace(/^'/, '').trim();
    var entries = [];
    try {
      var parsedEntries = JSON.parse(String(row[12] || '[]'));
      if (Array.isArray(parsedEntries)) entries = parsedEntries;
    } catch (e) {
      entries = [];
    }

    if (isBusHelper && scope === 'all') {
      entries = entries.filter(function (entry) {
        return (
          entry &&
          !entry.isServant &&
          (entry.bus === user.scope || entry.boardedBus === user.scope)
        );
      });
    }

    var totalCount = entries.length > 0 ? entries.length : Math.max(0, Number(row[9]) || 0);
    var presentCount =
      entries.length > 0
        ? entries.filter(function (e) {
            return Boolean(e && e.present);
          }).length
        : Math.max(0, Number(row[7]) || 0);
    var absentCount = Math.max(0, totalCount - presentCount);
    var bus1Total = entries.filter(function (e) {
      return e && e.bus === 'bus1';
    }).length;
    var bus1Present = entries.filter(function (e) {
      return e && e.bus === 'bus1' && e.present;
    }).length;
    var bus2Total = entries.filter(function (e) {
      return e && e.bus === 'bus2';
    }).length;
    var bus2Present = entries.filter(function (e) {
      return e && e.bus === 'bus2' && e.present;
    }).length;

    list.push({
      id: id,
      phase: phase,
      scope: scope,
      roundNumber: roundNumber,
      label: label,
      archivedAt: archivedAt,
      archivedBy: archivedBy,
      totalCount: totalCount,
      presentCount: presentCount,
      absentCount: absentCount,
      bus1Present: bus1Present,
      bus1Total: bus1Total,
      bus2Present: bus2Present,
      bus2Total: bus2Total,
      entries: entries,
    });
  }

  return list;
}

function parseAttendanceCell_(cellVal, fallbackBus) {
  var s = String(cellVal || '').trim();
  if (s.indexOf('حاضر') !== 0) {
    return { present: false, recordedBus: '' };
  }
  if (s.indexOf('الباص الأول') !== -1 || s.indexOf('bus1') !== -1) {
    return { present: true, recordedBus: 'bus1' };
  }
  if (s.indexOf('الباص الثاني') !== -1 || s.indexOf('bus2') !== -1) {
    return { present: true, recordedBus: 'bus2' };
  }
  return { present: true, recordedBus: fallbackBus || '' };
}

function formatAttendanceCell_(present, recordedBus) {
  if (!present) return 'غائب';
  if (recordedBus === 'bus1') return 'حاضر (الباص الأول)';
  if (recordedBus === 'bus2') return 'حاضر (الباص الثاني)';
  return 'حاضر';
}

function sanitizeAttendanceUser_(u) {
  var isSuper = u.role === 'super_admin';
  return {
    id: u.id,
    displayName: u.displayName,
    username: u.username,
    role: u.role,
    scope: isSuper ? 'all' : u.scope,
    canViewPhones: isSuper ? true : Boolean(u.canViewPhones),
    canTakeGoing: isSuper ? true : u.canTakeGoing !== false,
    canTakeReturning: isSuper ? true : u.canTakeReturning !== false,
    canResetAttendance: isSuper ? true : Boolean(u.canResetAttendance),
    active: u.active !== false,
    createdAt: u.createdAt || '',
  };
}

function handleAttendanceLogin_(body) {
  var user = authenticateAttendanceCredentials_(body.username, body.password);
  if (!user) {
    return { ok: false, success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  }
  var authToken = createAttendanceSession_(user.id);
  return {
    ok: true,
    success: true,
    authToken: authToken,
    user: sanitizeAttendanceUser_(user),
  };
}

function handleAttendanceLogout_(body) {
  revokeAttendanceSessionToken_(body.authToken);
  return { ok: true, success: true };
}

function buildAttendancePayloadForUser_(ss, sheet, user) {
  var rows = readRawRows_(sheet);
  var list = [];
  var allowPhones = userCanViewPhones_(user);
  var isBusScopedHelper =
    user.role !== 'super_admin' && (user.scope === 'bus1' || user.scope === 'bus2');

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var regId = String(row[0] || '').trim();
    if (!regId) continue;

    // استبعاد الملغيين وسجلات اختبار الضغط
    if (String(row[6] || '').trim() === 'نعم') continue;
    var testTag = String(row[16] || '').trim().toUpperCase();
    var reqId = String(row[15] || '').trim();
    if (testTag === 'TEST' || reqId.indexOf('test_') === 0) continue;

    var roleLabel = String(row[4] || '').trim();
    var typeLabel = String(row[9] || '').trim();
    var isServant = roleLabel === 'خادم' || typeLabel === 'خادم';

    var rawBus = String(row[7] || '').trim();
    var busCode = BUS_CODES[rawBus] || BUS_CODES[rawBus.toLowerCase()] || '';
    var effectiveBus = isServant ? busCode : busCode || 'bus1';

    var rawColor = String(row[8] || '').trim();
    var colorCode = COLOR_CODES[rawColor] || COLOR_CODES[rawColor.toLowerCase()] || '';

    // مساعدو الباصات يرون ركاب الباصين لدعم التحضير المتبادل بين الباص الأول والثاني (مع استبعاد الخدام)
    if (isBusScopedHelper && (isServant || !effectiveBus)) {
      continue;
    }

    var memberId = String(row[1] || regId + '_' + i).trim();
    var name = String(row[2] || '').trim();
    // حماية خصوصية الهواتف من السيرفر: لا يُرسل رقم الهاتف أبداً لمن لا يملك صلاحية canViewPhones
    var phone = allowPhones ? String(row[3] || '').replace(/^'/, '').trim() : '';
    var paid = String(row[5] || '').trim() === 'مدفوع';
    var goingParsed = parseAttendanceCell_(row[ATT_COL_GOING], effectiveBus);
    var returnParsed = parseAttendanceCell_(row[ATT_COL_RETURN], effectiveBus);

    list.push({
      memberId: memberId,
      regId: regId,
      name: name,
      phone: phone,
      roleInGroup: roleLabel || (isServant ? 'خادم' : 'رئيسي'),
      isServant: isServant,
      bus: effectiveBus,
      colorGroup: colorCode,
      paid: paid,
      going: goingParsed.present,
      returning: returnParsed.present,
      goingBus: goingParsed.recordedBus,
      returnBus: returnParsed.recordedBus,
    });
  }

  // ترتيب أبجدي عربي لسهولة البحث والتحضير السريع
  list.sort(function (a, b) {
    return a.name.localeCompare(b.name, 'ar');
  });

  var primaryList = isBusScopedHelper
    ? list.filter(function (item) {
        return item.bus === user.scope;
      })
    : list;

  var goingPresent = 0;
  var returnPresent = 0;
  var bus1 = { total: 0, goingPresent: 0, returnPresent: 0 };
  var bus2 = { total: 0, goingPresent: 0, returnPresent: 0 };
  var servants = { total: 0, goingPresent: 0, returnPresent: 0 };

  for (var j = 0; j < primaryList.length; j++) {
    var item = primaryList[j];
    if (item.going) goingPresent++;
    if (item.returning) returnPresent++;

    if (item.bus === 'bus1') {
      bus1.total++;
      if (item.going) bus1.goingPresent++;
      if (item.returning) bus1.returnPresent++;
    } else if (item.bus === 'bus2') {
      bus2.total++;
      if (item.going) bus2.goingPresent++;
      if (item.returning) bus2.returnPresent++;
    } else if (item.isServant) {
      servants.total++;
      if (item.going) servants.goingPresent++;
      if (item.returning) servants.returnPresent++;
    }
  }

  var payload = {
    ok: true,
    success: true,
    user: sanitizeAttendanceUser_(user),
    members: list,
    activeRounds: getAttendanceActiveRounds_(),
    rounds: readAttendanceRoundsForUser_(ss, user),
    summary: {
      total: primaryList.length,
      goingPresent: goingPresent,
      goingAbsent: primaryList.length - goingPresent,
      returnPresent: returnPresent,
      returnAbsent: primaryList.length - returnPresent,
      bus1: bus1,
      bus2: bus2,
      servants: servants,
    },
  };

  if (user.role === 'super_admin') {
    payload.attendanceUsers = getAttendanceUsersList_().map(sanitizeAttendanceUser_);
  }

  return payload;
}

function handleGetAttendanceData_(ss, sheet, body) {
  var user = authenticateAttendanceRequest_(body);
  if (!user) {
    return {
      ok: false,
      success: false,
      unauthorized: true,
      error: 'انتهت الجلسة أو بيانات الدخول غير صحيحة',
    };
  }
  return buildAttendancePayloadForUser_(ss, sheet, user);
}

function handleToggleAttendance_(ss, sheet, body) {
  var user = authenticateAttendanceRequest_(body);
  if (!user) {
    return {
      ok: false,
      success: false,
      unauthorized: true,
      error: 'غير مصرح لك بتسجيل الحضور',
    };
  }

  var targetMemberId = String(body.memberId || '').trim();
  var phase = String(body.phase || '').trim();
  var present = Boolean(body.present);

  if (!targetMemberId || (phase !== 'going' && phase !== 'returning')) {
    return { ok: false, success: false, error: 'بيانات الحضور غير مكتملة' };
  }

  // التحقق الصارم من صلاحية المرحلة (الذهاب / العودة) من جهة السيرفر
  if (!userCanTakePhase_(user, phase)) {
    return {
      ok: false,
      success: false,
      error:
        phase === 'going'
          ? 'ليس لديك صلاحية تسجيل حضور مرحلة الذهاب (المشية)'
          : 'ليس لديك صلاحية تسجيل حضور مرحلة العودة (الرجعة)',
    };
  }

  var rows = readRawRows_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][1] || '').trim() === targetMemberId) {
      if (String(rows[i][6] || '').trim() === 'نعم') {
        return { ok: false, success: false, error: 'هذا الشخص ملغي من الرحلة' };
      }

      var roleLabel = String(rows[i][4] || '').trim();
      var typeLabel = String(rows[i][9] || '').trim();
      var isServant = roleLabel === 'خادم' || typeLabel === 'خادم';
      var rawBus = String(rows[i][7] || '').trim();
      var busCode = BUS_CODES[rawBus] || BUS_CODES[rawBus.toLowerCase()] || '';
      var effectiveBus = isServant ? busCode : busCode || 'bus1';

      var isBusScopedHelper =
        user.role !== 'super_admin' && (user.scope === 'bus1' || user.scope === 'bus2');
      if (isBusScopedHelper && (isServant || !effectiveBus)) {
        return { ok: false, success: false, error: 'ليس لديك صلاحية تسجيل حضور للخدام' };
      }

      var requestedBoardedBus = BUS_CODES[String(body.boardedBus || '').trim()] || '';
      var recordedBus = '';
      if (present) {
        if (isBusScopedHelper) {
          // مسؤول الباص يختم دائماً باسم الباص المسؤول عنه (يدعم تسجيل راكب من الباص الآخر)
          recordedBus = user.scope;
        } else {
          recordedBus = requestedBoardedBus || effectiveBus;
        }
      }

      var rowNum = i + 2;
      var colNumber = phase === 'going' ? ATT_COL_GOING + 1 : ATT_COL_RETURN + 1;
      sheet.getRange(rowNum, colNumber).setValue(formatAttendanceCell_(present, recordedBus));
      SpreadsheetApp.flush();

      return buildAttendancePayloadForUser_(ss, sheet, user);
    }
  }

  return { ok: false, success: false, error: 'لم يتم العثور على الفرد المطلوب' };
}

/**
 * تفريغ حضور مرحلة (الذهاب أو العودة) لبدء نداء جديد بلا عدد محدود:
 * 1. التحقق الصارم من صلاحية canResetAttendance + صلاحية المرحلة + نطاق الباص.
 * 2. حفظ نسخة كاملة ودائمة للنداء السابق في شيت «سجل_جولات_الحضور» و«تفاصيل_جولات_الحضور» (لا تُحذف أبداً).
 * 3. تفريغ عمود المرحلة المختارة فقط للصفوف المطابقة للنطاق، دون المساس بالمرحلة الأخرى.
 */
function handleResetAttendancePhase_(ss, sheet, body) {
  var user = authenticateAttendanceRequest_(body);
  if (!user) {
    return {
      ok: false,
      success: false,
      unauthorized: true,
      error: 'انتهت الجلسة أو غير مصرح لك بتفريغ الحضور',
    };
  }

  if (!userCanResetAttendance_(user)) {
    return {
      ok: false,
      success: false,
      error: 'ليس لديك صلاحية تفريغ الحضور وبدء نداء جديد',
    };
  }

  var phase = String(body.phase || '').trim();
  if (phase !== 'going' && phase !== 'returning') {
    return { ok: false, success: false, error: 'المرحلة المطلوبة غير صحيحة' };
  }

  if (!userCanTakePhase_(user, phase)) {
    return {
      ok: false,
      success: false,
      error:
        phase === 'going'
          ? 'ليس لديك صلاحية تفريغ حضور مرحلة الذهاب (المشية)'
          : 'ليس لديك صلاحية تفريغ حضور مرحلة العودة (الرجعة)',
    };
  }

  var requestedScope = String(body.targetScope || 'all').trim().toLowerCase();
  if (['all', 'bus1', 'bus2'].indexOf(requestedScope) === -1) {
    requestedScope = 'all';
  }
  // تقييد إلزامي لنطاق المساعدين المرتبطين بباص محدد من جهة السيرفر
  var targetScope =
    user.role === 'super_admin' || user.scope === 'all' ? requestedScope : user.scope;

  var cleanLabel = String(body.label || '').trim().slice(0, 80);
  var rows = readRawRows_(sheet);
  var colIdx = phase === 'going' ? ATT_COL_GOING : ATT_COL_RETURN;
  var colNumber = colIdx + 1;

  var entries = [];
  var nextColumnValues = [];
  var anyCleared = false;

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var currentCell = row[colIdx];
    var nextCellVal = currentCell;

    var regId = String(row[0] || '').trim();
    var isCancelled = String(row[6] || '').trim() === 'نعم';
    var testTag = String(row[16] || '').trim().toUpperCase();
    var reqId = String(row[15] || '').trim();
    var isTestRow = testTag === 'TEST' || reqId.indexOf('test_') === 0;

    if (regId && !isCancelled && !isTestRow) {
      var roleLabel = String(row[4] || '').trim();
      var typeLabel = String(row[9] || '').trim();
      var isServant = roleLabel === 'خادم' || typeLabel === 'خادم';
      var rawBus = String(row[7] || '').trim();
      var busCode = BUS_CODES[rawBus] || BUS_CODES[rawBus.toLowerCase()] || '';
      var effectiveBus = isServant ? busCode : busCode || 'bus1';

      var parsedCell = parseAttendanceCell_(currentCell, effectiveBus);
      var matchesScope =
        targetScope === 'all'
          ? true
          : !isServant &&
            (effectiveBus === targetScope || parsedCell.recordedBus === targetScope);

      if (matchesScope) {
        entries.push({
          memberId: String(row[1] || regId + '_' + i).trim(),
          name: String(row[2] || '').trim(),
          bus: effectiveBus,
          isServant: isServant,
          present: parsedCell.present,
          boardedBus: parsedCell.present ? parsedCell.recordedBus || effectiveBus : '',
        });
        nextCellVal = 'غائب';
        anyCleared = true;
      }
    }

    nextColumnValues.push([nextCellVal]);
  }

  entries.sort(function (a, b) {
    return a.name.localeCompare(b.name, 'ar');
  });

  var activeRounds = getAttendanceActiveRounds_();
  var phaseRounds = activeRounds[phase];
  var roundNumber =
    targetScope === 'bus1'
      ? phaseRounds.bus1
      : targetScope === 'bus2'
        ? phaseRounds.bus2
        : Math.max(phaseRounds.bus1, phaseRounds.bus2);

  if (targetScope === 'bus1') {
    activeRounds[phase].bus1 = phaseRounds.bus1 + 1;
  } else if (targetScope === 'bus2') {
    activeRounds[phase].bus2 = phaseRounds.bus2 + 1;
  } else {
    activeRounds[phase].bus1 = roundNumber + 1;
    activeRounds[phase].bus2 = roundNumber + 1;
  }

  var nowDate = new Date();
  var archivedAt = Utilities.formatDate(nowDate, 'Africa/Cairo', 'yyyy/MM/dd HH:mm');
  var roundId = 'rnd_' + phase + '_' + targetScope + '_' + roundNumber + '_' + nowDate.getTime();
  var presentCount = entries.filter(function (e) {
    return e.present;
  }).length;
  var totalCount = entries.length;
  var absentCount = Math.max(0, totalCount - presentCount);
  var bus1Total = entries.filter(function (e) {
    return e.bus === 'bus1';
  }).length;
  var bus1Present = entries.filter(function (e) {
    return e.bus === 'bus1' && e.present;
  }).length;
  var bus2Total = entries.filter(function (e) {
    return e.bus === 'bus2';
  }).length;
  var bus2Present = entries.filter(function (e) {
    return e.bus === 'bus2' && e.present;
  }).length;

  var phaseArabic = phase === 'going' ? 'الذهاب (المشية)' : 'العودة (الرجعة)';
  var scopeArabic =
    targetScope === 'bus1' ? 'الباص الأول' : targetScope === 'bus2' ? 'الباص الثاني' : 'كل الباصات';

  // 1. الحفظ الدائم في شيت سجل_جولات_الحضور (إضافة فقط بدون أي مسح)
  var roundsSheet = ensureAttendanceRoundsSheet_(ss);
  roundsSheet.appendRow([
    roundId,
    roundNumber,
    phaseArabic,
    scopeArabic,
    safeSheetText_(cleanLabel),
    archivedAt,
    safeSheetText_(user.displayName || user.username),
    presentCount,
    absentCount,
    totalCount,
    bus1Present + '/' + bus1Total,
    bus2Present + '/' + bus2Total,
    JSON.stringify(entries),
  ]);

  // 2. الحفظ التفصيلي المقروء لكل فرد في شيت تفاصيل_جولات_الحضور
  if (entries.length > 0) {
    var detailsSheet = ensureAttendanceRoundDetailsSheet_(ss);
    var detailRows = entries.map(function (e) {
      var registeredBusLabel = e.isServant
        ? 'خادم'
        : e.bus
          ? BUS_LABELS[e.bus] || e.bus
          : '—';
      var boardedBusLabel = e.present
        ? e.boardedBus
          ? BUS_LABELS[e.boardedBus] || e.boardedBus
          : registeredBusLabel
        : '—';
      return [
        roundId,
        roundNumber,
        phaseArabic,
        scopeArabic,
        safeSheetText_(cleanLabel),
        archivedAt,
        safeSheetText_(user.displayName || user.username),
        e.memberId,
        safeSheetText_(e.name),
        registeredBusLabel,
        e.present ? 'حاضر' : 'غائب',
        boardedBusLabel,
      ];
    });
    detailsSheet
      .getRange(detailsSheet.getLastRow() + 1, 1, detailRows.length, ATTENDANCE_ROUND_DETAILS_HEADERS.length)
      .setValues(detailRows);
  }

  // 3. تفريغ عمود المرحلة المختارة فقط بعد التأكد من الحفظ الدائم
  if (anyCleared && nextColumnValues.length > 0) {
    sheet.getRange(2, colNumber, nextColumnValues.length, 1).setValues(nextColumnValues);
  }

  saveAttendanceActiveRounds_(activeRounds);
  SpreadsheetApp.flush();

  var response = buildAttendancePayloadForUser_(ss, sheet, user);
  response.archivedRound = {
    id: roundId,
    phase: phase,
    scope: targetScope,
    roundNumber: roundNumber,
    label: cleanLabel,
    archivedAt: archivedAt,
    archivedBy: user.displayName || user.username,
    totalCount: totalCount,
    presentCount: presentCount,
    absentCount: absentCount,
    bus1Present: bus1Present,
    bus1Total: bus1Total,
    bus2Present: bus2Present,
    bus2Total: bus2Total,
    entries: entries,
  };
  return response;
}

function handleGetAttendanceUsers_(body) {
  var user = authenticateAttendanceRequest_(body);
  if (!user) {
    return { ok: false, success: false, unauthorized: true, error: 'انتهت الجلسة' };
  }
  if (user.role !== 'super_admin') {
    return { ok: false, success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }
  return {
    ok: true,
    success: true,
    attendanceUsers: getAttendanceUsersList_().map(sanitizeAttendanceUser_),
  };
}

function handleAddAttendanceUser_(body) {
  var admin = authenticateAttendanceRequest_(body);
  if (!admin) {
    return { ok: false, success: false, unauthorized: true, error: 'انتهت الجلسة' };
  }
  if (admin.role !== 'super_admin') {
    return { ok: false, success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  var displayName = String(body.displayName || '').trim();
  var newUsername = String(body.newUsername || '').trim().toLowerCase();
  var newPassword = String(body.newPassword || '').trim();
  var scope = String(body.scope || 'all').trim();
  var canViewPhones = Boolean(body.canViewPhones);
  var canTakeGoing = body.canTakeGoing !== false;
  var canTakeReturning = body.canTakeReturning !== false;
  var canResetAttendance = Boolean(body.canResetAttendance);

  if (!displayName || !newUsername || !newPassword) {
    return { ok: false, success: false, error: 'يجب إدخال الاسم واسم المستخدم وكلمة المرور' };
  }
  if (!/^[a-z0-9._-]{3,}$/.test(newUsername)) {
    return {
      ok: false,
      success: false,
      error: 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية أو أرقام على الأقل بدون مسافات',
    };
  }
  if (newPassword.length < 4) {
    return { ok: false, success: false, error: 'كلمة المرور يجب أن تكون 4 أحرف أو أرقام على الأقل' };
  }
  if (['all', 'bus1', 'bus2'].indexOf(scope) === -1) {
    return { ok: false, success: false, error: 'نطاق الصلاحية غير صحيح' };
  }
  if (!canTakeGoing && !canTakeReturning) {
    return { ok: false, success: false, error: 'يجب تفعيل صلاحية حضور الذهاب أو العودة على الأقل' };
  }

  var users = getAttendanceUsersList_();
  var exists = users.some(function (u) {
    return String(u.username || '').toLowerCase() === newUsername;
  });
  if (exists) {
    return { ok: false, success: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر' };
  }

  var hashed = hashAttendancePassword_(newPassword);
  users.push({
    id: 'usr_' + Date.now(),
    displayName: displayName,
    username: newUsername,
    passwordSalt: hashed.salt,
    passwordHash: hashed.hash,
    role: 'helper',
    scope: scope,
    canViewPhones: canViewPhones,
    canTakeGoing: canTakeGoing,
    canTakeReturning: canTakeReturning,
    canResetAttendance: canResetAttendance,
    active: true,
    createdAt: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy/MM/dd HH:mm'),
  });

  saveAttendanceUsersList_(users);
  return {
    ok: true,
    success: true,
    attendanceUsers: users.map(sanitizeAttendanceUser_),
  };
}

function handleUpdateAttendanceUser_(body) {
  var admin = authenticateAttendanceRequest_(body);
  if (!admin) {
    return { ok: false, success: false, unauthorized: true, error: 'انتهت الجلسة' };
  }
  if (admin.role !== 'super_admin') {
    return { ok: false, success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  var targetId = String(body.userId || '').trim();
  var users = getAttendanceUsersList_();
  var found = false;
  var shouldRevokeSessions = false;

  for (var i = 0; i < users.length; i++) {
    if (users[i].id === targetId) {
      if (body.displayName && String(body.displayName).trim()) {
        users[i].displayName = String(body.displayName).trim();
      }
      if (body.newPassword && String(body.newPassword).trim()) {
        var cleanPass = String(body.newPassword).trim();
        if (cleanPass.length < 4) {
          return {
            ok: false,
            success: false,
            error: 'كلمة المرور الجديدة يجب أن تكون 4 أحرف أو أرقام على الأقل',
          };
        }
        var hashed = hashAttendancePassword_(cleanPass);
        users[i].passwordSalt = hashed.salt;
        users[i].passwordHash = hashed.hash;
        delete users[i].password;
        if (users[i].id !== admin.id) {
          shouldRevokeSessions = true;
        }
      }
      if (users[i].role !== 'super_admin') {
        if (['all', 'bus1', 'bus2'].indexOf(body.scope) !== -1) {
          users[i].scope = body.scope;
        }
        if (typeof body.canViewPhones === 'boolean') {
          users[i].canViewPhones = body.canViewPhones;
        }
        var nextGoing =
          typeof body.canTakeGoing === 'boolean'
            ? body.canTakeGoing
            : users[i].canTakeGoing !== false;
        var nextReturning =
          typeof body.canTakeReturning === 'boolean'
            ? body.canTakeReturning
            : users[i].canTakeReturning !== false;
        if (!nextGoing && !nextReturning) {
          return {
            ok: false,
            success: false,
            error: 'يجب تفعيل صلاحية حضور الذهاب أو العودة على الأقل',
          };
        }
        users[i].canTakeGoing = nextGoing;
        users[i].canTakeReturning = nextReturning;
        if (typeof body.canResetAttendance === 'boolean') {
          users[i].canResetAttendance = body.canResetAttendance;
        }
        if (typeof body.active === 'boolean') {
          users[i].active = body.active;
          if (!body.active) {
            shouldRevokeSessions = true;
          }
        }
      }
      found = true;
      break;
    }
  }

  if (!found) return { ok: false, success: false, error: 'المستخدم غير موجود' };

  saveAttendanceUsersList_(users);
  if (shouldRevokeSessions) {
    revokeUserAttendanceSessions_(targetId);
  }

  return {
    ok: true,
    success: true,
    attendanceUsers: users.map(sanitizeAttendanceUser_),
  };
}

function handleDeleteAttendanceUser_(body) {
  var admin = authenticateAttendanceRequest_(body);
  if (!admin) {
    return { ok: false, success: false, unauthorized: true, error: 'انتهت الجلسة' };
  }
  if (admin.role !== 'super_admin') {
    return { ok: false, success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  var targetId = String(body.userId || '').trim();
  var users = getAttendanceUsersList_();
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].id === targetId) {
      target = users[i];
      break;
    }
  }

  if (!target) return { ok: false, success: false, error: 'المستخدم غير موجود' };
  if (target.role === 'super_admin') {
    return { ok: false, success: false, error: 'لا يمكن حذف حساب المسؤول الرئيسي (ميخائيل إدور)' };
  }

  var filtered = users.filter(function (u) {
    return u.id !== targetId;
  });
  saveAttendanceUsersList_(filtered);
  revokeUserAttendanceSessions_(targetId);

  return {
    ok: true,
    success: true,
    attendanceUsers: filtered.map(sanitizeAttendanceUser_),
  };
}



