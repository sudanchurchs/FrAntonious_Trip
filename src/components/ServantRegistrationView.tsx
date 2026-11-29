import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Phone,
  RotateCcw,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_WHATSAPP_NUMBERS,
  LABELS,
  PAYMENT_OPTIONS,
  TICKET_PRICE,
  type MemberRecord,
  type PaymentOptionId,
  type RegistrationRecord,
  type WhatsAppConfig,
} from '../types/trip';
import {
  buildWhatsAppDetails,
  getActiveExistingSets,
  normalizeArabicText,
  validateServantName,
} from '../utils/validation';
import { MonasteryBannerImage } from './MonasteryBannerImage';
import { PaymentMethodIcon } from './PaymentMethodIcon';
import { generateRequestId, type RetryStatusCallback } from '../services/sheetsApi';
import type { SubmitBookingResult } from './RegistrationView';

interface ServantRegistrationViewProps {
  registrations: RegistrationRecord[];
  whatsappNumbers: WhatsAppConfig;
  onSubmittingChange?: (submitting: boolean) => void;
  onAddRegistration: (
    record: RegistrationRecord,
    requestId: string,
    onRetryStatus?: RetryStatusCallback
  ) => Promise<SubmitBookingResult>;
}

export function ServantRegistrationView({
  registrations,
  whatsappNumbers,
  onSubmittingChange,
  onAddRegistration,
}: ServantRegistrationViewProps) {
  const [fullName, setFullName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [selectedPaymentOptionId, setSelectedPaymentOptionId] = useState<PaymentOptionId | ''>('');

  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryStatusText, setRetryStatusText] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<RegistrationRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [redirectSeconds, setRedirectSeconds] = useState<number | null>(null);
  const [autoRedirectDone, setAutoRedirectDone] = useState(false);
  const whatsappLinkRef = useRef<HTMLAnchorElement | null>(null);
  const manualRedirectRef = useRef(false);

  const selectedPaymentOption = useMemo(
    () => PAYMENT_OPTIONS.find((opt) => opt.id === selectedPaymentOptionId) ?? null,
    [selectedPaymentOptionId]
  );
  const paymentMethod = selectedPaymentOption?.method ?? '';
  const assignedRecipient = selectedPaymentOption?.recipient ?? null;
  const assignedWhatsAppRaw =
    selectedPaymentOption && assignedRecipient
      ? whatsappNumbers[assignedRecipient]?.[selectedPaymentOption.method] ||
        DEFAULT_WHATSAPP_NUMBERS[assignedRecipient][selectedPaymentOption.method]
      : '';
  const assignedWhatsAppDisplay = assignedWhatsAppRaw
    ? `+${assignedWhatsAppRaw.replace(/^\+/, '')}`
    : '';

  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
  }, [isSubmitting, onSubmittingChange]);

  useEffect(() => {
    if (formError) setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullName, selectedPaymentOptionId]);

  const existingActiveSets = useMemo(
    () => getActiveExistingSets(registrations),
    [registrations]
  );

  const nameError = useMemo(() => {
    const base = validateServantName(fullName);
    if (!base.valid) return base.message;
    const key = normalizeArabicText(fullName);
    if (key && existingActiveSets.names.has(key)) {
      return 'تم تسجيل هذا الاسم من قبل — الاسم ده موجود بالفعل';
    }
    return '';
  }, [fullName, existingActiveSets]);

  const nameValid = nameError === '';

  const scrollToForm = () => {
    const formSection = document.getElementById('registration-form');
    if (formSection) {
      formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setTimeout(() => {
      document.getElementById('servantFullName')?.focus({ preventScroll: true });
    }, 450);
  };

  const resetForm = () => {
    setFullName('');
    setNameTouched(false);
    setSelectedPaymentOptionId('');
    setSubmitAttempted(false);
    setRetryStatusText('');
    setFormError('');
    setConfirmedBooking(null);
    setCopied(false);
    setRedirectSeconds(null);
    setAutoRedirectDone(false);
    manualRedirectRef.current = false;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitAttempted(true);
    setFormError('');

    if (!nameValid) {
      setFormError(nameError);
      return;
    }

    if (!paymentMethod || !assignedRecipient) {
      setFormError('يرجى اختيار طريقة الدفع');
      return;
    }

    const regId = Date.now();
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const members: MemberRecord[] = [
      {
        id: `${regId}_0`,
        name: cleanName,
        phone: '',
        isMain: true,
        paid: false,
        cancelled: false,
      },
    ];

    const requestId = generateRequestId();
    const newRecord: RegistrationRecord = {
      id: regId,
      requestId,
      isServant: true,
      isGroup: false,
      members,
      recipient: assignedRecipient,
      paymentMethod,
      timestamp: new Date().toLocaleString('ar-EG'),
    };

    setIsSubmitting(true);
    setRetryStatusText('');
    try {
      const result = await onAddRegistration(newRecord, requestId, (attempt) => {
        setRetryStatusText(
          `جاري تثبيت تسجيلك... يرجى عدم إغلاق الصفحة (محاولة ${attempt})`
        );
      });
      if (!result.ok) {
        setFormError(result.error || 'تعذر حفظ التسجيل، يرجى المحاولة مرة أخرى.');
        return;
      }
      setConfirmedBooking(result.created ?? newRecord);
      document
        .getElementById('registration-form')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setIsSubmitting(false);
      setRetryStatusText('');
    }
  };

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const whatsappDetails = confirmedBooking
    ? buildWhatsAppDetails(confirmedBooking, whatsappNumbers)
    : null;

  useEffect(() => {
    if (!confirmedBooking || !whatsappDetails) return;

    manualRedirectRef.current = false;
    setAutoRedirectDone(false);
    setRedirectSeconds(1);

    const redirectTimer = window.setTimeout(() => {
      if (manualRedirectRef.current) return;
      setRedirectSeconds(0);
      setAutoRedirectDone(true);

      let inIframe = false;
      try {
        inIframe = window.self !== window.top;
      } catch {
        inIframe = true;
      }

      if (inIframe) {
        whatsappLinkRef.current?.click();
      } else {
        window.location.assign(whatsappDetails.url);
      }
    }, 1200);

    return () => {
      window.clearTimeout(redirectTimer);
    };
  }, [confirmedBooking, whatsappDetails?.url]);

  return (
    <div className="space-y-10 pb-16 pt-8 md:pt-12">
      {/* Unified Hero Header matching the main registration page */}
      <section className="mx-auto max-w-[960px] text-center">
        <p className="inline-flex items-center rounded-md border border-[#DFD2C0] bg-[#FAF4EC] px-3 py-1 text-xs font-extrabold text-[#7C4518]">
          رابط تسجيل الخدام المسؤولين عن الرحلة
        </p>

        <h1 className="mt-3 font-display text-4xl font-extrabold leading-tight tracking-tight text-[#7C4518] sm:text-5xl lg:text-6xl">
          اجتماع شباب الثلاثة فتية
        </h1>

        <p className="mt-4 font-display text-xl font-bold text-[#1E1A16] sm:text-2xl lg:text-3xl">
          رحلة دير القديس العظيم الأنبا أنطونيوس بالبحر الأحمر
        </p>

        <p className="mt-3 text-base font-medium text-[#5C5349]">
          قيمة الاشتراك:{' '}
          <strong className="font-mono-num text-lg font-bold text-[#1E1A16]">
            {TICKET_PRICE} جنيه للفرد
          </strong>
        </p>

        <div className="mt-6 flex items-center justify-center">
          <button
            type="button"
            onClick={scrollToForm}
            className="inline-flex min-h-[48px] items-center gap-2.5 rounded-lg bg-[#9A5B25] px-8 py-3 text-base font-bold text-white transition-colors hover:bg-[#7C4518] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B25] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>سجّل الآن</span>
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Exact 960x740 Monastery Image directly above the registration details */}
      <MonasteryBannerImage caption="بوابة دير القديس العظيم الأنبا أنطونيوس العامر — البحر الأحمر" />

      {/* Servants Registration Form Directly Below the Image */}
      <section id="registration-form" className="mx-auto max-w-[820px] scroll-mt-24">
        {confirmedBooking && whatsappDetails ? (
          <div className="rounded-xl border border-emerald-200 bg-white p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold text-[#1E1A16]">
                تم تسجيل بياناتك بنجاح
              </h2>
              {(typeof confirmedBooking.seqNo === 'number' || confirmedBooking.timestamp) && (
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                  {typeof confirmedBooking.seqNo === 'number' && confirmedBooking.seqNo > 0 && (
                    <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-900">
                      رقم الطابور:{' '}
                      <strong className="font-mono-num">#{confirmedBooking.seqNo}</strong>
                    </span>
                  )}
                  {confirmedBooking.timestamp && (
                    <span className="rounded-md border border-[#E4DDD2] bg-[#FAF8F4] px-2.5 py-1 font-medium text-[#4E463D]">
                      وقت التثبيت:{' '}
                      <strong className="font-mono-num" dir="ltr">
                        {confirmedBooking.timestamp}
                      </strong>
                    </span>
                  )}
                </div>
              )}
              <p className="mt-2 text-sm text-[#5C5349]">
                كود الحجز:{' '}
                <strong className="font-mono-num text-[#1E1A16]">{confirmedBooking.id}</strong> ·
                يرجى الضغط على زر الواتساب أدناه لإرسال رسالة التأكيد وإتمام الدفع لدى{' '}
                <strong>{LABELS.recipients[confirmedBooking.recipient]}</strong> على الرقم{' '}
                <strong className="font-mono-num text-[#1E1A16]" dir="ltr">
                  +{whatsappDetails.phoneNum}
                </strong>
                .
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 border-y border-[#ECE6DC] py-5 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#6B6155]">اسم الخادم</p>
                <p className="mt-1 font-bold text-[#1E1A16]">
                  {confirmedBooking.members[0]?.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B6155]">المسؤول ووسيلة الدفع</p>
                <div className="mt-1 flex items-center gap-2 font-bold text-[#1E1A16]">
                  <PaymentMethodIcon
                    method={confirmedBooking.paymentMethod}
                    className="h-6 w-6 shrink-0"
                  />
                  <span>
                    {LABELS.recipients[confirmedBooking.recipient]} ·{' '}
                    {LABELS.payments[confirmedBooking.paymentMethod]}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs text-[#6B6155]">الإجمالي المطلوب</p>
                <p className="mt-1 font-mono-num text-base font-bold text-[#9A5B25]">
                  {confirmedBooking.members.length * TICKET_PRICE} جنيه
                </p>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold text-[#6B6155]">نص رسالة تأكيد الواتساب</p>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-[#E4DDD2] bg-[#FAF8F4] p-4 font-sans text-sm leading-relaxed text-[#2C2620]">
                {whatsappDetails.message}
              </pre>
            </div>

            <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-center text-xs font-semibold text-emerald-900">
              {autoRedirectDone ? (
                <span>
                  تم تحويلك إلى واتساب ({LABELS.recipients[confirmedBooking.recipient]}) تلقائياً —
                  إذا لم يُفتح التطبيق اضغط زر التحويل أدناه.
                </span>
              ) : (
                <span>
                  سيتم تحويلك تلقائياً إلى واتساب ({LABELS.recipients[confirmedBooking.recipient]})
                  خلال <strong className="font-mono-num">{redirectSeconds ?? 2}</strong> ثانية...
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                ref={whatsappLinkRef}
                href={whatsappDetails.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  manualRedirectRef.current = true;
                  setRedirectSeconds(0);
                  setAutoRedirectDone(true);
                }}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
              >
                <span>التحويل إلى واتساب ({LABELS.recipients[confirmedBooking.recipient]})</span>
                <ExternalLink className="h-4 w-4" />
              </a>

              <button
                type="button"
                onClick={() => handleCopyMessage(whatsappDetails.message)}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#D8CFC0] bg-white px-5 py-3 text-sm font-semibold text-[#1E1A16] transition-colors hover:bg-[#F5F1E9] whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-700" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copied ? 'تم النسخ' : 'نسخ الرسالة'}</span>
              </button>

              <button
                type="button"
                onClick={resetForm}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#D8CFC0] bg-white px-5 py-3 text-sm font-semibold text-[#5C5349] transition-colors hover:bg-[#F5F1E9] whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>تسجيل خادم جديد</span>
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="rounded-xl border border-[#E4DDD2] bg-white p-6 sm:p-8"
          >
            <div className="mb-6 border-b border-[#ECE6DC] pb-4 text-center">
              <h2 className="font-display text-2xl font-extrabold text-[#1E1A16]">
                استمارة تسجيل الخدام المسؤولين عن الرحلة
              </h2>
              <p className="mt-1 text-xs text-[#6B6155]">
                سجّل اسمك واختر طريقة الدفع المناسبة لإضافة الفاتورة والتحويل مباشرة إلى الواتساب.
              </p>
            </div>

            {/* Section 1: Name Only */}
            <div>
              <h3 className="font-display text-lg font-bold text-[#1E1A16]">
                1. بيانات الخادم
              </h3>

              <div className="mt-4">
                <label
                  htmlFor="servantFullName"
                  className="mb-1.5 block text-sm font-semibold text-[#1E1A16]"
                >
                  الاسم <span className="text-red-600">*</span>
                </label>
                <input
                  id="servantFullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (!nameTouched) setNameTouched(true);
                  }}
                  onBlur={() => setNameTouched(true)}
                  placeholder="مثال: مينا جرجس بولس"
                  aria-invalid={(nameTouched || submitAttempted) && !nameValid}
                  className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-[#1E1A16] transition-colors focus:outline-none ${
                    (nameTouched || submitAttempted) && !nameValid
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600'
                      : nameTouched && nameValid
                        ? 'border-emerald-600 bg-emerald-50/20 focus:border-emerald-700'
                        : 'border-[#D4CBBF] bg-white focus:border-[#9A5B25]'
                  }`}
                />
                {(nameTouched || submitAttempted) && !nameValid && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{nameError}</span>
                  </p>
                )}
                {nameTouched && nameValid && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>الاسم صحيح</span>
                  </p>
                )}
              </div>
            </div>

            {/* Section 2: Payment Method & Organizer Account Selection */}
            <div className="mt-8 border-t border-[#ECE6DC] pt-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[#1E1A16]">
                  2. اختيار طريقة الدفع <span className="text-red-600">*</span>
                </h3>
                <span className="text-xs text-[#6B6155]">
                  تُضاف الفاتورة مباشرة عند المسؤول الذي تختاره (ميخائيل إدور أو فايز فيكتور)
                </span>
              </div>

              <div
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
                role="radiogroup"
                aria-label="طريقة الدفع للخدام"
              >
                {PAYMENT_OPTIONS.map((option) => {
                  const isSelected = selectedPaymentOptionId === option.id;
                  const rawPhone =
                    whatsappNumbers[option.recipient]?.[option.method] ||
                    DEFAULT_WHATSAPP_NUMBERS[option.recipient][option.method];
                  const formattedPhone = rawPhone
                    ? `+${rawPhone.replace(/^\+/, '')}`
                    : option.defaultPhoneDisplay;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedPaymentOptionId(option.id)}
                      className={`flex items-center gap-3.5 rounded-xl border p-3.5 text-right transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#9A5B25] bg-[#FAF4EC] ring-1 ring-[#9A5B25]/25'
                          : 'border-[#E4DDD2] bg-white hover:border-[#C8BCAE]'
                      }`}
                    >
                      <PaymentMethodIcon method={option.method} className="h-11 w-11 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-sm font-extrabold text-[#1E1A16]">
                          {option.label} ({option.enLabel})
                        </p>
                        <p className="mt-1 text-xs font-semibold text-[#7C4518]">
                          الاسم: {option.recipientName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4E463D]">
                          رقم الهاتف:{' '}
                          <span className="font-mono-num font-bold text-[#1E1A16]" dir="ltr">
                            {formattedPhone}
                          </span>
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {paymentMethod && assignedRecipient && (
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#DFD4C4] bg-[#FAF8F4] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <PaymentMethodIcon method={paymentMethod} className="h-9 w-9 shrink-0" />
                    <div>
                      <p className="flex items-center gap-1.5 text-xs text-[#6B6155]">
                        <UserCheck className="h-3.5 w-3.5 text-[#9A5B25]" />
                        <span>المسؤول عن استلام الاشتراك ({LABELS.payments[paymentMethod]})</span>
                      </p>
                      <p className="font-display text-base font-bold text-[#1E1A16]">
                        {LABELS.recipients[assignedRecipient]}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-lg border border-[#E4DDD2] bg-white px-3.5 py-2">
                    <Phone className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span className="font-mono-num text-sm font-bold text-[#1E1A16]" dir="ltr">
                      {assignedWhatsAppDisplay}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Price Summary & Submit */}
            <div className="mt-8 border-t border-[#ECE6DC] pt-6">
              {formError && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-col items-stretch justify-between gap-4 rounded-xl border border-[#E4DDD2] bg-[#FAF8F4] px-5 py-4 sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  <span className="text-[#5C5349]">
                    الإجمالي المطلوب:{' '}
                    <strong className="font-mono-num text-lg font-extrabold text-[#9A5B25]">
                      {TICKET_PRICE} جنيه
                    </strong>
                  </span>
                  {assignedRecipient && (
                    <span className="text-[#5C5349]">
                      الفاتورة لدى:{' '}
                      <strong className="font-bold text-[#1E1A16]">
                        {LABELS.recipients[assignedRecipient]}
                      </strong>
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-[46px] items-center justify-center rounded-lg bg-[#9A5B25] px-7 py-3 text-sm font-bold text-white transition-colors hover:bg-[#7C4518] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B25] disabled:opacity-70 cursor-pointer"
                >
                  {isSubmitting
                    ? retryStatusText || 'جارٍ تثبيت التسجيل... يرجى عدم إغلاق الصفحة'
                    : 'تأكيد التسجيل والتحويل للواتساب'}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
