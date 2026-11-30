# نظام تسجيل الحضور وإدارة صلاحيات الباصات (الذهاب والعودة)
## رحلة دير الأنبا أنطونيوس - اجتماع شباب الثلاث فتية

---

## الجزء الأول: الإضافات المطلوبة في Google Apps Script (`Code.gs`)

> **ملاحظة:** هذه الإضافات متوافقة تماماً مع الشيت الحالي، وتضيف عمودي الحضور (`حضور الذهاب` و`حضور العودة`) تلقائياً في نهاية الشيت بدون مسح أي بيانات مسجلة مسبقاً.

### 1. أضف هذين السطرين في نهاية كائن `COL` وفي مصفوفة `HEADERS` و`CONFIG`:

```javascript
// داخل CONFIG أضف بيانات حساب السوبر أدمن الافتراضي (يمكنك تغيير كلمة السر):
// SUPER_ADMIN_USER: 'mekhail',
// SUPER_ADMIN_PASS: 'Mekhail@2026',

// داخل COL أضف:
// ATTENDANCE_GOING: 17,   // R: حضور الذهاب (حاضر / غائب)
// ATTENDANCE_RETURN: 18   // S: حضور العودة (حاضر / غائب)

// داخل HEADERS أضف في النهاية:
// 'حضور الذهاب',
// 'حضور العودة'
```

### 2. أضف هذه السطور داخل دالة `doPost(e)` (قبل سطر التحقق من `body.secret !== CONFIG.ADMIN_SECRET`):

```javascript
    // --- أوامر صفحة الحضور وإدارة المستخدمين (مؤمّنة بحسابات الدخول) ---
    if (action === 'attendanceLogin') {
      return jsonResponse(handleAttendanceLogin(body));
    }
    if (action === 'getAttendanceData') {
      return jsonResponse(handleGetAttendanceData(sheet, body));
    }
    if (action === 'toggleAttendance') {
      return jsonResponse(handleToggleAttendance(sheet, body));
    }
    if (action === 'getAttendanceUsers') {
      return jsonResponse(handleGetAttendanceUsers(body));
    }
    if (action === 'addAttendanceUser') {
      return jsonResponse(handleAddAttendanceUser(body));
    }
    if (action === 'updateAttendanceUser') {
      return jsonResponse(handleUpdateAttendanceUser(body));
    }
    if (action === 'deleteAttendanceUser') {
      return jsonResponse(handleDeleteAttendanceUser(body));
    }
```

### 3. الصق هذا القسم الكامل في نهاية ملف `Code.gs`:

```javascript
// ==========================================================
// نظام الحضور (الذهاب والعودة) وإدارة صلاحيات المساعدين
// ==========================================================

const ATT_COL_GOING = 17;  // العمود R (index 17)
const ATT_COL_RETURN = 18; // العمود S (index 18)

function ensureAttendanceColumns(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 19) {
    sheet.getRange(1, 18).setValue('حضور الذهاب')
      .setBackground('#2c3e50').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    sheet.getRange(1, 19).setValue('حضور العودة')
      .setBackground('#2c3e50').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    SpreadsheetApp.flush();
  }
}

function getAttendanceUsersList() {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('ATTENDANCE_USERS_LIST');
  let users = [];

  if (raw) {
    try {
      users = JSON.parse(raw);
    } catch (e) {
      users = [];
    }
  }

  // ضمان وجود حساب ميخائيل إدور كسوبر أدمن دائماً
  const hasSuperAdmin = users.some(function(u) { return u.role === 'super_admin'; });
  if (!hasSuperAdmin) {
    users.unshift({
      id: 'super_mekhail',
      displayName: 'ميخائيل إدور',
      username: (CONFIG.SUPER_ADMIN_USER || 'mekhail'),
      password: (CONFIG.SUPER_ADMIN_PASS || 'Mekhail@2026'),
      role: 'super_admin', // تحكم كامل + إدارة المستخدمين
      scope: 'all',        // all | bus1 | bus2
      active: true,
      createdAt: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy/MM/dd HH:mm')
    });
    props.setProperty('ATTENDANCE_USERS_LIST', JSON.stringify(users));
  }

  return users;
}

function saveAttendanceUsersList(users) {
  PropertiesService.getScriptProperties().setProperty('ATTENDANCE_USERS_LIST', JSON.stringify(users));
}

function authenticateAttendanceUser(username, password) {
  const uName = String(username || '').trim().toLowerCase();
  const uPass = String(password || '').trim();
  if (!uName || !uPass) return null;

  const users = getAttendanceUsersList();
  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    if (String(u.username).trim().toLowerCase() === uName && String(u.password) === uPass && u.active !== false) {
      return u;
    }
  }
  return null;
}

function sanitizeUserForClient(u) {
  return {
    id: u.id,
    displayName: u.displayName,
    username: u.username,
    role: u.role,
    scope: u.scope,
    active: u.active !== false,
    createdAt: u.createdAt || ''
  };
}

// 1) تسجيل الدخول لصفحة الحضور
function handleAttendanceLogin(body) {
  const user = authenticateAttendanceUser(body.username, body.password);
  if (!user) {
    return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  }
  return {
    success: true,
    user: sanitizeUserForClient(user)
  };
}

// 2) جلب قائمة الحضور حسب صلاحية المستخدم (عام / الباص الأول / الباص الثاني)
function handleGetAttendanceData(sheet, body) {
  const user = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!user) {
    return { success: false, unauthorized: true, error: 'انتهت الجلسة أو بيانات الدخول غير صحيحة' };
  }

  ensureAttendanceColumns(sheet);
  const data = sheet.getDataRange().getValues();
  const list = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const regId = String(row[COL.REG_ID] || '').trim();
    if (!regId) continue;

    // استبعاد الملغيين وسجلات اختبار الضغط
    if (row[COL.REG_STATUS] === 'ملغي') continue;
    if (String(row[COL.IS_TEST]) === 'TEST') continue;

    const bus = String(row[COL.BUS] || '');

    // تطبيق صلاحية الباص من جهة السيرفر للأمان الكامل
    if (user.role !== 'super_admin' && user.scope !== 'all' && bus !== user.scope) {
      continue;
    }

    list.push({
      memberId: String(row[COL.MEMBER_ID]),
      regId: regId,
      name: String(row[COL.NAME]),
      phone: String(row[COL.PHONE]),
      roleInGroup: String(row[COL.ROLE]),
      bus: bus,
      colorGroup: String(row[COL.COLOR]),
      paid: row[COL.PAID_STATUS] === 'مدفوع',
      going: String(row[ATT_COL_GOING] || '') === 'حاضر',
      returning: String(row[ATT_COL_RETURN] || '') === 'حاضر'
    });
  }

  // ترتيب أبجدي لسهولة البحث والتحضير
  list.sort(function(a, b) {
    return a.name.localeCompare(b.name, 'ar');
  });

  // حساب الإحصائيات اللحظية
  const summary = {
    total: list.length,
    goingPresent: list.filter(function(x) { return x.going; }).length,
    goingAbsent: list.filter(function(x) { return !x.going; }).length,
    returnPresent: list.filter(function(x) { return x.returning; }).length,
    returnAbsent: list.filter(function(x) { return !x.returning; }).length,
    bus1: {
      total: list.filter(function(x) { return x.bus === 'bus1'; }).length,
      goingPresent: list.filter(function(x) { return x.bus === 'bus1' && x.going; }).length,
      returnPresent: list.filter(function(x) { return x.bus === 'bus1' && x.returning; }).length
    },
    bus2: {
      total: list.filter(function(x) { return x.bus === 'bus2'; }).length,
      goingPresent: list.filter(function(x) { return x.bus === 'bus2' && x.going; }).length,
      returnPresent: list.filter(function(x) { return x.bus === 'bus2' && x.returning; }).length
    }
  };

  const payload = {
    success: true,
    user: sanitizeUserForClient(user),
    members: list,
    summary: summary
  };

  if (user.role === 'super_admin') {
    payload.attendanceUsers = getAttendanceUsersList().map(sanitizeUserForClient);
  }

  return payload;
}

// 3) تسجيل / إلغاء حضور فرد في الذهاب أو العودة
function handleToggleAttendance(sheet, body) {
  const user = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!user) {
    return { success: false, unauthorized: true, error: 'غير مصرح لك بتسجيل الحضور' };
  }

  const targetMemberId = String(body.memberId || '').trim();
  const phase = String(body.phase || '').trim(); // 'going' أو 'returning'
  const present = Boolean(body.present);

  if (!targetMemberId || (phase !== 'going' && phase !== 'returning')) {
    return { success: false, error: 'بيانات الحضور غير مكتملة' };
  }

  ensureAttendanceColumns(sheet);
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][COL.MEMBER_ID]) === targetMemberId) {
      if (data[i][COL.REG_STATUS] === 'ملغي') {
        return { success: false, error: 'هذا الشخص ملغي من الرحلة' };
      }

      const memberBus = String(data[i][COL.BUS] || '');
      if (user.role !== 'super_admin' && user.scope !== 'all' && memberBus !== user.scope) {
        return { success: false, error: 'ليس لديك صلاحية تسجيل حضور لهذا الباص' };
      }

      const rowNum = i + 1;
      const colIndex = (phase === 'going') ? (ATT_COL_GOING + 1) : (ATT_COL_RETURN + 1);
      sheet.getRange(rowNum, colIndex).setValue(present ? 'حاضر' : 'غائب');
      SpreadsheetApp.flush();

      return handleGetAttendanceData(sheet, body);
    }
  }

  return { success: false, error: 'لم يتم العثور على الفرد المطلوب' };
}

// 4) إدارة حسابات مسؤولي الحضور (متاحة لميخائيل إدور فقط - super_admin)
function handleGetAttendanceUsers(body) {
  const user = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!user || user.role !== 'super_admin') {
    return { success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }
  return {
    success: true,
    attendanceUsers: getAttendanceUsersList().map(sanitizeUserForClient)
  };
}

function handleAddAttendanceUser(body) {
  const admin = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!admin || admin.role !== 'super_admin') {
    return { success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  const displayName = String(body.displayName || '').trim();
  const newUsername = String(body.newUsername || '').trim().toLowerCase();
  const newPassword = String(body.newPassword || '').trim();
  const scope = String(body.scope || 'all').trim(); // 'all' | 'bus1' | 'bus2'

  if (!displayName || !newUsername || !newPassword) {
    return { success: false, error: 'يجب إدخال الاسم واسم المستخدم وكلمة المرور' };
  }
  if (['all', 'bus1', 'bus2'].indexOf(scope) === -1) {
    return { success: false, error: 'نطاق الصلاحية غير صحيح' };
  }

  const users = getAttendanceUsersList();
  const exists = users.some(function(u) {
    return String(u.username).toLowerCase() === newUsername;
  });
  if (exists) {
    return { success: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر' };
  }

  users.push({
    id: 'usr_' + Date.now(),
    displayName: displayName,
    username: newUsername,
    password: newPassword,
    role: 'helper',
    scope: scope,
    active: true,
    createdAt: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy/MM/dd HH:mm')
  });

  saveAttendanceUsersList(users);
  return {
    success: true,
    attendanceUsers: users.map(sanitizeUserForClient)
  };
}

function handleUpdateAttendanceUser(body) {
  const admin = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!admin || admin.role !== 'super_admin') {
    return { success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  const targetId = String(body.userId || '').trim();
  const users = getAttendanceUsersList();
  let found = false;

  for (let i = 0; i < users.length; i++) {
    if (users[i].id === targetId) {
      if (body.displayName) users[i].displayName = String(body.displayName).trim();
      if (body.newPassword) users[i].password = String(body.newPassword).trim();
      if (users[i].role !== 'super_admin' && ['all', 'bus1', 'bus2'].indexOf(body.scope) !== -1) {
        users[i].scope = body.scope;
      }
      if (users[i].role !== 'super_admin' && typeof body.active === 'boolean') {
        users[i].active = body.active;
      }
      found = true;
      break;
    }
  }

  if (!found) return { success: false, error: 'المستخدم غير موجود' };

  saveAttendanceUsersList(users);
  return {
    success: true,
    attendanceUsers: users.map(sanitizeUserForClient)
  };
}

function handleDeleteAttendanceUser(body) {
  const admin = authenticateAttendanceUser(body.authUsername, body.authPassword);
  if (!admin || admin.role !== 'super_admin') {
    return { success: false, error: 'هذه الصلاحية مخصصة لميخائيل إدور فقط' };
  }

  const targetId = String(body.userId || '').trim();
  const users = getAttendanceUsersList();
  const target = users.find(function(u) { return u.id === targetId; });

  if (!target) return { success: false, error: 'المستخدم غير موجود' };
  if (target.role === 'super_admin') {
    return { success: false, error: 'لا يمكن حذف حساب المسؤول الرئيسي (ميخائيل إدور)' };
  }

  const filtered = users.filter(function(u) { return u.id !== targetId; });
  saveAttendanceUsersList(filtered);
  return {
    success: true,
    attendanceUsers: filtered.map(sanitizeUserForClient)
  };
}
```

> **تذكير بعد الحفظ في Apps Script:** اضغط **Deploy ← Manage deployments ← Edit (أيقونة القلم) ← New version ← Deploy**.

---

## الجزء الثاني: البرومبت والمواصفات الجاهزة لـ Google AI Studio

انسخ النص التالي وأرسله لـ **Google AI Studio** لبناء صفحة الحضور الجديدة وربطها بلوحة المنظمين وGoogle Apps Script:

```text
أضف صفحة/لوحة جديدة مستقلة ومؤمّنة بالكامل لتسجيل "حضور الباصات (المشية والرجعة)" مع نظام دخول وصلاحيات، مرتبطة بـ Google Apps Script API، وفق المتطلبات التالية بدقة:

1. زر الدخول من لوحة المنظمين (?admin=true):
- في أعلى لوحة المنظمين الحالية، أضف زراً واضحاً بعنوان: **"📋 نظام حضور الباصات"** يفتح صفحة الحضور المستقلة (مثلاً عبر الرابط `?attendance=true` في تبويب جديد أو الانتقال المباشر لصفحة الحضور).
- أي شخص يفتح `?attendance=true` مباشرةً تظهر له شاشة تسجيل دخول مؤمّنة بالكامل ولا يرى أي أسماء قبل تسجيل الدخول.

2. شاشة تسجيل الدخول المؤمّنة (Attendance Login):
- حقول الدخول: **اسم المستخدم (Username)** و **كلمة المرور (Password)** وزر **"تسجيل الدخول"**.
- يرسل POST إلى `API_URL` (`headers: { "Content-Type": "text/plain;charset=utf-8" }`) بالجسم:
  `{ action: "attendanceLogin", username, password }`
- عند النجاح (`data.success === true`):
  * احفظ بيانات الجلسة مؤقتاً في `sessionStorage` (`displayName`, `username`, `password`, `role`, `scope`) مع زر **"تسجيل خروج"** في أعلى الصفحة.
  * اجلب بيانات الحضور فوراً عبر POST:
    `{ action: "getAttendanceData", authUsername, authPassword }`

3. واجهة تسجيل الحضور (الذهاب / العودة):
- في أعلى الصفحة اعرض:
  * اسم المستخدم الحالي + شارة صلاحيته (مثلاً: "ميخائيل إدور - تحكم كامل" أو "مسؤول الباص الأول فقط" أو "مسؤول حضور عام").
  * زر تبديل بارز بين مرحلتين:
    - **🚌 الذهاب (المشية)** (`phase = 'going'`)
    - **🏠 العودة (الرجعة)** (`phase = 'returning'`)
- بطاقات إحصائيات لحظية للمرحلة المختارة (تتحدث فور كل ضغطة):
  * **إجمالي الركاب**
  * **دخلوا الباص (حاضر)** باللون الأخضر
  * **لسه ما دخلوش (غائب)** باللون البرتقالي/الأحمر
  * (ولميخائيل إدور أو أصحاب الصلاحية العامة: إحصائية سريعة منفصلة للباص الأول والباص الثاني).
- أدوات البحث والفرز:
  * **مربع بحث فوري بالاسم أو رقم الهاتف**.
  * **فلتر الحالة**: `الكل` | `دخل الباص ✓` | `لسه ما دخلش ⏳`.
  * **فلتر الباص** (`كل الباصات` / `الباص الأول` / `الباص الثاني`): يظهر فقط إذا كان المستخدم يملك صلاحية `super_admin` أو `scope === 'all'`. أما إذا كان المستخدم مخصصاً للباص الأول (`bus1`) أو الباص الثاني (`bus2`) فتظهر له أسماء باصه فقط بدون إمكانية رؤية الباص الآخر.
- قائمة الأسماء:
  * كل شخص يظهر في بطاقة واضحة ومريحة للموبايل تحتوي على:
    - **الاسم الثلاثي** + شارة الباص + شارة اللون + شارة حالة الدفع (`مدفوع` / `لم يدفع`).
    - **مربع تصحيح كبير وواضح (Checkbox)** بجانبه: عند الضغط عليه يتغير لون البطاقة للأخضر فوراً ويرسل POST إلى `API_URL`:
      `{ action: "toggleAttendance", authUsername, authPassword, memberId, phase, present: true/false }`
    - وتُحدَّث العدادات والقائمة فوراً من الرد المرجع (`data.members` و `data.summary`).
- ميزة التحديث اللحظي (Auto-Refresh):
  * أضف زر **"تحديث القائمة 🔄"** + تحديث تلقائي خفيف كل 5 ثوانٍ ليتمكن ميخائيل إدور من متابعة من دخل الباص ومن لسه ما دخلش لحظياً أثناء عمل المساعدين على الباصين.

4. قسم "إدارة مسؤولي الحضور والصلاحيات" (يظهر لميخائيل إدور فقط `user.role === 'super_admin'`):
- أضف تبويباً أو قسماً خاصاً بعنوان **"👥 إدارة مسؤولي الحضور"** لا يظهر إلا لحساب السوبر أدمن (`ميخائيل إدور`).
- يحتوي على نموذج **"إضافة مسؤول حضور جديد"**:
  * **الاسم** (`displayName`)
  * **اسم المستخدم** (`newUsername`)
  * **كلمة المرور** (`newPassword`)
  * **نطاق الصلاحية (`scope`)**:
    1. `حضور عام - كل الأسماء والباصات (all)`
    2. `الباص الأول فقط (bus1)`
    3. `الباص الثاني فقط (bus2)`
  * زر **"إضافة المسؤول"** يرسل POST:
    `{ action: "addAttendanceUser", authUsername, authPassword, displayName, newUsername, newPassword, scope }`
- جدول بأسماء المساعدين المضافين حالياً مع إمكانية:
  * **تغيير صلاحية أي مساعد** بين (`عام` / `الباص الأول` / `الباص الثاني`) أو تغيير كلمة مروره عبر `action: "updateAttendanceUser"`.
  * **حذف المساعد** عبر `action: "deleteAttendanceUser"`.
```
