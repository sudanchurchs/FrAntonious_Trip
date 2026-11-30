import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import {
  buildWhatsAppVariantUrl,
  detectWhatsAppPlatform,
  type WhatsAppPlatform,
} from '../utils/attendance';

export function WhatsAppOfficialIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16.004 2.667C8.65 2.667 2.667 8.647 2.667 16c0 2.352.616 4.648 1.785 6.671L2.667 29.333l6.835-1.76A13.285 13.285 0 0 0 16.004 29.333c7.353 0 13.33-5.98 13.33-13.333 0-7.353-5.977-13.333-13.33-13.333Zm0 24.413c-2.063 0-4.084-.555-5.845-1.603l-.42-.249-4.055 1.045 1.084-3.95-.274-.435A10.978 10.978 0 0 1 4.92 16c0-6.11 4.972-11.08 11.084-11.08 6.11 0 11.079 4.97 11.079 11.08 0 6.11-4.97 11.08-11.08 11.08Z"
        fill="currentColor"
      />
      <path
        d="M22.078 18.898c-.332-.166-1.964-.97-2.268-1.08-.304-.111-.525-.166-.747.166-.221.333-.858 1.08-1.052 1.302-.194.222-.387.25-.719.083-.332-.166-1.402-.517-2.671-1.648-.987-.881-1.654-1.97-1.848-2.302-.194-.333-.02-.512.146-.678.149-.148.332-.388.498-.581.166-.194.221-.333.332-.554.11-.222.055-.416-.028-.582-.083-.166-.747-1.799-1.024-2.464-.269-.648-.544-.56-.747-.57-.194-.01-.415-.012-.637-.012-.221 0-.581.083-.885.415-.305.333-1.162 1.136-1.162 2.77 0 1.635 1.19 3.214 1.356 3.435.166.222 2.342 3.575 5.672 5.013.792.342 1.41.546 1.893.7.795.252 1.519.217 2.091.131.638-.095 1.964-.803 2.241-1.578.277-.776.277-1.44.194-1.579-.083-.138-.305-.221-.637-.387Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function WhatsAppBusinessIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16.004 2.667C8.65 2.667 2.667 8.647 2.667 16c0 2.352.616 4.648 1.785 6.671L2.667 29.333l6.835-1.76A13.285 13.285 0 0 0 16.004 29.333c7.353 0 13.33-5.98 13.33-13.333 0-7.353-5.977-13.333-13.33-13.333Zm0 24.413c-2.063 0-4.084-.555-5.845-1.603l-.42-.249-4.055 1.045 1.084-3.95-.274-.435A10.978 10.978 0 0 1 4.92 16c0-6.11 4.972-11.08 11.084-11.08 6.11 0 11.079 4.97 11.079 11.08 0 6.11-4.97 11.08-11.08 11.08Z"
        fill="currentColor"
      />
      <path
        d="M11.6 10.2h5.1c2.42 0 4.02 1.24 4.02 3.12 0 1.25-.67 2.2-1.82 2.6 1.44.36 2.34 1.43 2.34 2.93 0 2.09-1.67 3.48-4.38 3.48H11.6V10.2Zm2.58 4.82h2.15c1.14 0 1.82-.53 1.82-1.42 0-.9-.68-1.4-1.82-1.4h-2.15v2.82Zm0 5.3h2.42c1.27 0 2.04-.55 2.04-1.56 0-1.02-.77-1.58-2.04-1.58h-2.42v3.14Z"
        fill="currentColor"
      />
    </svg>
  );
}

interface WhatsAppChooserModalProps {
  target: { name: string; phone: string } | null;
  onClose: () => void;
}

export function WhatsAppChooserModal({ target, onClose }: WhatsAppChooserModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const platform: WhatsAppPlatform = detectWhatsAppPlatform();
  const standardHref = buildWhatsAppVariantUrl(target.phone, 'whatsapp', platform);
  const businessHref = buildWhatsAppVariantUrl(target.phone, 'business', platform);
  const webHref = buildWhatsAppVariantUrl(target.phone, 'web', platform);

  if (!standardHref || !businessHref || !webHref) return null;

  const isExternalHttp = (href: string) => href.startsWith('https://');

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(target.phone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1A16]/55 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-chooser-title"
        data-testid="whatsapp-chooser-modal"
        className="w-full max-w-md rounded-2xl border border-[#E4DDD2] bg-white p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EFEAE1] pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-xs">
              <WhatsAppOfficialIcon className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h2
                id="whatsapp-chooser-title"
                className="font-display text-base font-extrabold text-[#1E1A16]"
              >
                اختر تطبيق واتساب للتواصل
              </h2>
              <p className="truncate text-xs font-bold text-[#5C5349]">{target.name}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة اختيار واتساب"
            className="rounded-lg p-1.5 text-[#7A6F63] transition-colors hover:bg-[#F5F1E9] hover:text-[#1E1A16] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Phone Number Bar */}
        <div className="mt-3.5 flex items-center justify-between gap-2 rounded-xl border border-[#EFEAE1] bg-[#FAF8F4] px-3.5 py-2.5">
          <span dir="ltr" className="font-mono-num text-sm font-bold text-[#1E1A16]">
            {target.phone}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyPhone()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4CBBF] bg-white px-2.5 py-1 text-[11px] font-bold text-[#5C5349] transition-colors hover:bg-[#F5F1E9] cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>نسخ الرقم</span>
              </>
            )}
          </button>
        </div>

        {/* Two Primary App Choices */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <a
            href={standardHref}
            target={isExternalHttp(standardHref) ? '_blank' : undefined}
            rel={isExternalHttp(standardHref) ? 'noopener noreferrer' : undefined}
            onClick={onClose}
            data-testid="whatsapp-option-standard"
            className="flex min-h-[76px] items-center gap-3 rounded-xl border-2 border-[#25D366]/40 bg-[#25D366]/10 p-3.5 text-right transition-all hover:border-[#25D366] hover:bg-[#25D366]/15"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-xs">
              <WhatsAppOfficialIcon className="h-6 w-6" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-sm font-extrabold text-[#1E1A16]">
                واتساب
              </span>
              <span className="block text-[11px] font-semibold text-[#5C5349]">
                WhatsApp العادي
              </span>
            </span>
          </a>

          <a
            href={businessHref}
            target={isExternalHttp(businessHref) ? '_blank' : undefined}
            rel={isExternalHttp(businessHref) ? 'noopener noreferrer' : undefined}
            onClick={onClose}
            data-testid="whatsapp-option-business"
            className="flex min-h-[76px] items-center gap-3 rounded-xl border-2 border-[#075E54]/35 bg-[#075E54]/8 p-3.5 text-right transition-all hover:border-[#075E54] hover:bg-[#075E54]/14"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#075E54] text-white shadow-xs">
              <WhatsAppBusinessIcon className="h-6 w-6" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-sm font-extrabold text-[#1E1A16]">
                واتساب بيزنس
              </span>
              <span className="block text-[11px] font-semibold text-[#5C5349]">
                WhatsApp Business
              </span>
            </span>
          </a>
        </div>

        {/* Universal Web Fallback */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFEAE1] pt-3">
          <a
            href={webHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B5D6B] hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>فتح عبر المتصفح (wa.me)</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D4CBBF] bg-white px-3 py-1.5 text-xs font-bold text-[#5C5349] transition-colors hover:bg-[#F5F1E9] cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
