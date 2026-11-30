import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  KeyRound,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AttendanceScope, AttendanceUser } from '../types/trip';
import {
  getAttendanceScopeLabel,
  validateNewAttendanceUserInput,
} from '../utils/attendance';

interface AttendanceUsersManagerProps {
  users: AttendanceUser[];
  onAddUser: (input: {
    displayName: string;
    newUsername: string;
    newPassword: string;
    scope: AttendanceScope;
  }) => Promise<string | null>;
  onUpdateUser: (input: {
    userId: string;
    displayName?: string;
    newPassword?: string;
    scope?: AttendanceScope;
    active?: boolean;
  }) => Promise<string | null>;
  onDeleteUser: (userId: string) => Promise<string | null>;
}

const SCOPE_OPTIONS: { value: AttendanceScope; label: string }[] = [
  { value: 'all', label: 'حضور عام — كل الأسماء والباصات (all)' },
  { value: 'bus1', label: 'الباص الأول فقط (bus1)' },
  { value: 'bus2', label: 'الباص الثاني فقط (bus2)' },
];

export function AttendanceUsersManager({
  users,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
}: AttendanceUsersManagerProps) {
  const [displayName, setDisplayName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [scope, setScope] = useState<AttendanceScope>('bus1');
  const [isAdding, setIsAdding] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editScope, setEditScope] = useState<AttendanceScope>('all');
  const [editPassword, setEditPassword] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<AttendanceUser | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((cur) => (cur === msg ? '' : cur));
    }, 3500);
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFeedback('');

    const validationError = validateNewAttendanceUserInput({
      displayName,
      newUsername,
      newPassword,
      scope,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsAdding(true);
    try {
      const err = await onAddUser({
        displayName: displayName.trim(),
        newUsername: newUsername.trim().toLowerCase(),
        newPassword: newPassword.trim(),
        scope,
      });
      if (err) {
        setFormError(err);
      } else {
        setDisplayName('');
        setNewUsername('');
        setNewPassword('');
        setScope('bus1');
        showTempFeedback('تمت إضافة مسؤول الحضور بنجاح.');
      }
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (user: AttendanceUser) => {
    setFormError('');
    setEditingUserId(user.id);
    setEditDisplayName(user.displayName);
    setEditScope(user.scope);
    setEditPassword('');
    setEditActive(user.active !== false);
  };

  const handleSaveEdit = async (user: AttendanceUser) => {
    setFormError('');
    const trimmedName = editDisplayName.trim();
    const trimmedPass = editPassword.trim();
    if (trimmedName.length < 2) {
      setFormError('الاسم يجب أن يحتوي على حرفين على الأقل.');
      return;
    }
    if (trimmedPass && trimmedPass.length < 4) {
      setFormError('كلمة المرور الجديدة يجب أن تكون 4 أحرف أو أرقام على الأقل.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const err = await onUpdateUser({
        userId: user.id,
        displayName: trimmedName,
        newPassword: trimmedPass || undefined,
        scope: user.role === 'super_admin' ? 'all' : editScope,
        active: user.role === 'super_admin' ? true : editActive,
      });
      if (err) {
        setFormError(err);
      } else {
        setEditingUserId(null);
        setEditPassword('');
        showTempFeedback(`تم تحديث بيانات وصلاحيات «${trimmedName}» بنجاح.`);
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setFormError('');
    setIsDeleting(true);
    try {
      const deletedName = pendingDelete.displayName;
      const err = await onDeleteUser(pendingDelete.id);
      if (err) {
        setFormError(err);
      } else {
        setPendingDelete(null);
        showTempFeedback(`تم حذف حساب «${deletedName}» بنجاح.`);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Helper Card */}
      <section className="rounded-xl border border-[#E4DDD2] bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2.5 border-b border-[#EFEAE1] pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EDF8FA] text-[#0B7285]">
            <UserPlus className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#1E1A16]">
              إضافة مسؤول حضور جديد
            </h2>
            <p className="text-xs text-[#6B6155]">
              أنشئ حساباً لمساعدي الباصات وحدد نطاق الصلاحية بدقة (الباص الأول، الباص الثاني، أو عام).
            </p>
          </div>
        </div>

        <form onSubmit={handleAddSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="newAttDisplayName"
              className="mb-1.5 block text-xs font-bold text-[#1E1A16]"
            >
              الاسم
            </label>
            <input
              id="newAttDisplayName"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="مثال: مينا جرجس"
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2.5 text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="newAttUsername"
              className="mb-1.5 block text-xs font-bold text-[#1E1A16]"
            >
              اسم المستخدم (Username)
            </label>
            <input
              id="newAttUsername"
              type="text"
              dir="ltr"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="mina_bus1"
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2.5 text-left font-mono-num text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="newAttPassword"
              className="mb-1.5 block text-xs font-bold text-[#1E1A16]"
            >
              كلمة المرور
            </label>
            <input
              id="newAttPassword"
              type="password"
              dir="ltr"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2.5 text-left text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="newAttScope"
              className="mb-1.5 block text-xs font-bold text-[#1E1A16]"
            >
              نطاق الصلاحية
            </label>
            <select
              id="newAttScope"
              value={scope}
              onChange={(e) => setScope(e.target.value as AttendanceScope)}
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2.5 text-sm font-semibold text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="min-h-[20px]">
              {formError && (
                <p role="alert" className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </p>
              )}
              {feedback && !formError && (
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{feedback}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isAdding}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0B7285] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#095C6B] disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>{isAdding ? 'جارٍ الإضافة...' : 'إضافة المسؤول'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Existing Users List */}
      <section className="rounded-xl border border-[#E4DDD2] bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-[#EFEAE1] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FAF4EC] text-[#9A5B25]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#1E1A16]">
                مسؤولو الحضور الحاليون ({users.length})
              </h2>
              <p className="text-xs text-[#6B6155]">
                يمكنك تعديل نطاق الباص أو تغيير كلمة المرور أو تعطيل وحذف أي مساعد فوراً.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 divide-y divide-[#EFEAE1]">
          {users.map((u) => {
            const isEditing = editingUserId === u.id;
            const isSuper = u.role === 'super_admin';

            return (
              <div key={u.id} className="py-4 first:pt-2 last:pb-1">
                {isEditing ? (
                  <div className="rounded-lg border border-[#0B7285]/30 bg-[#F7FCFD] p-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label
                          htmlFor={`edit-name-${u.id}`}
                          className="mb-1 block text-xs font-bold text-[#1E1A16]"
                        >
                          الاسم
                        </label>
                        <input
                          id={`edit-name-${u.id}`}
                          type="text"
                          value={editDisplayName}
                          onChange={(e) => setEditDisplayName(e.target.value)}
                          className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2 text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-pass-${u.id}`}
                          className="mb-1 block text-xs font-bold text-[#1E1A16]"
                        >
                          كلمة مرور جديدة (اختياري)
                        </label>
                        <input
                          id={`edit-pass-${u.id}`}
                          type="password"
                          dir="ltr"
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2 text-left text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
                        />
                      </div>

                      {!isSuper && (
                        <div>
                          <label
                            htmlFor={`edit-scope-${u.id}`}
                            className="mb-1 block text-xs font-bold text-[#1E1A16]"
                          >
                            نطاق الصلاحية
                          </label>
                          <select
                            id={`edit-scope-${u.id}`}
                            value={editScope}
                            onChange={(e) => setEditScope(e.target.value as AttendanceScope)}
                            className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3 py-2 text-sm font-semibold text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
                          >
                            {SCOPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {!isSuper && (
                        <div className="flex items-end pb-1">
                          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1E1A16] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editActive}
                              onChange={(e) => setEditActive(e.target.checked)}
                              className="h-4 w-4 rounded border-[#D4CBBF] accent-[#0B7285]"
                            />
                            <span>الحساب مفعل</span>
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingUserId(null)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D4CBBF] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5C5349] hover:bg-[#F5F1E9] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>إلغاء</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() => void handleSaveEdit(u)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B7285] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#095C6B] disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{isSavingEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-[#1E1A16]">
                          {u.displayName}
                        </span>
                        <span
                          dir="ltr"
                          className="rounded-md bg-[#F5F1E9] px-2 py-0.5 font-mono-num text-xs font-semibold text-[#5C5349]"
                        >
                          @{u.username}
                        </span>
                        {isSuper ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#9A5B25]/30 bg-[#FAF4EC] px-2 py-0.5 text-[11px] font-bold text-[#7C4518]">
                            <Shield className="h-3 w-3" />
                            <span>تحكم كامل (سوبر أدمن)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-[#0B7285]/30 bg-[#EDF8FA] px-2 py-0.5 text-[11px] font-bold text-[#0B5D6B]">
                            {getAttendanceScopeLabel(u.scope)}
                          </span>
                        )}
                        {!u.active && (
                          <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">
                            معطل
                          </span>
                        )}
                      </div>
                      {u.createdAt && (
                        <p className="text-[11px] text-[#7A6F63]">
                          تاريخ الإنشاء: <span className="font-mono-num">{u.createdAt}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(u)}
                        aria-label={`تعديل صلاحيات ${u.displayName}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D4CBBF] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E1A16] transition-colors hover:bg-[#F5F1E9] cursor-pointer"
                      >
                        {isSuper ? (
                          <KeyRound className="h-3.5 w-3.5 text-[#7C4518]" />
                        ) : (
                          <Pencil className="h-3.5 w-3.5 text-[#0B7285]" />
                        )}
                        <span>{isSuper ? 'تغيير كلمة المرور' : 'تعديل الصلاحية'}</span>
                      </button>

                      {!isSuper && (
                        <button
                          type="button"
                          onClick={() => setPendingDelete(u)}
                          aria-label={`حذف ${u.displayName}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* In-App Delete Confirmation Dialog */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-att-user-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E4DDD2] bg-white p-6 shadow-xl">
            <h3
              id="delete-att-user-title"
              className="font-display text-lg font-extrabold text-[#1E1A16]"
            >
              تأكيد حذف مسؤول الحضور
            </h3>
            <p className="mt-2 text-sm text-[#5C5349]">
              هل أنت متأكد من حذف حساب{' '}
              <strong className="text-[#1E1A16]">{pendingDelete.displayName}</strong> (@
              {pendingDelete.username})؟ لن يتمكن من تسجيل الدخول لصفحة الحضور بعد ذلك.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDelete(null)}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-[#D4CBBF] bg-white px-4 py-2 text-xs font-semibold text-[#1E1A16] hover:bg-[#F5F1E9] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isDeleting ? 'جارٍ الحذف...' : 'تأكيد الحذف'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
