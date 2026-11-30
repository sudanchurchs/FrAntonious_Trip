import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ClipboardCheck,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react';

interface AttendanceLoginGateProps {
  isCloudConnected: boolean;
  onLogin: (username: string, password: string) => Promise<string | null>;
  onExitToPublic: () => void;
}

export function AttendanceLoginGate({
  isCloudConnected,
  onLogin,
  onExitToPublic,
}: AttendanceLoginGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const now = Date.now();
    if (lockedUntil > now) {
      const secs = Math.ceil((lockedUntil - now) / 1000);
      setError(`تم إيقاف المحاولات مؤقتاً — حاول مرة أخرى بعد ${secs} ثانية.`);
      return;
    }

    const cleanUser = username.trim().toLowerCase();
    const cleanPass = password.trim();
    if (!cleanUser || !cleanPass) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور للمتابعة.');
      return;
    }

    setIsSubmitting(true);
    try {
      const err = await onLogin(cleanUser, cleanPass);
      if (err) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setLockedUntil(Date.now() + 30_000);
          setFailedAttempts(0);
          setError('تم إدخال بيانات غير صحيحة 5 مرات — تم قفل المحاولة لمدة 30 ثانية.');
        } else {
          setError(err);
        }
      } else {
        setFailedAttempts(0);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-10 sm:py-16">
      <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF8FA] text-[#0B7285]">
            <ClipboardCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-[#1E1A16]">
            نظام حضور الباصات
          </h1>
          <p className="mt-1.5 text-sm text-[#6B6155]">
            تحضير الذهاب والعودة — تسجيل الدخول مخصص لمسؤولي الحضور المعتمدين فقط.
          </p>
          {!isCloudConnected && (
            <p className="mt-2 rounded-md border border-[#E4DDD2] bg-[#FAF7F2] px-3 py-1 text-[11px] font-semibold text-[#7C4518]">
              وضع التخزين المحلي نشط (المعاينة المحلية)
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="attendanceUsername"
              className="mb-1.5 block text-sm font-semibold text-[#1E1A16]"
            >
              اسم المستخدم (Username)
            </label>
            <input
              id="attendanceUsername"
              type="text"
              dir="ltr"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="mekhail"
              autoComplete="username"
              className="w-full rounded-lg border border-[#D4CBBF] bg-white px-3.5 py-2.5 text-left font-mono-num text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="attendancePassword"
              className="mb-1.5 block text-sm font-semibold text-[#1E1A16]"
            >
              كلمة المرور (Password)
            </label>
            <div className="relative">
              <input
                id="attendancePassword"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full rounded-lg border border-[#D4CBBF] bg-white py-2.5 pl-11 pr-3.5 text-left font-mono-num text-sm text-[#1E1A16] focus:border-[#0B7285] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#6B6155] hover:bg-[#F5F1E9] hover:text-[#1E1A16] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B7285] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#095C6B] disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Lock className="h-4 w-4 animate-pulse" />
                <span>جارٍ التحقق من الصلاحيات...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                <span>تسجيل الدخول</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-5 border-t border-[#ECE6DC] pt-4 text-center">
          <button
            type="button"
            onClick={onExitToPublic}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6155] hover:text-[#1E1A16] cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة إلى الصفحة الرئيسية</span>
          </button>
        </div>
      </div>
    </div>
  );
}
