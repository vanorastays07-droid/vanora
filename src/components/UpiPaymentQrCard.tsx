import { useState } from 'react';
import { Check, Copy, Maximize2, X } from 'lucide-react';
import type { PlatformSettings } from '../types/vanora';

function isSafeImageUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface UpiPaymentQrCardProps {
  settings: PlatformSettings;
  amountDue?: number;
  compact?: boolean;
  fallbackText?: string;
}

export function UpiPaymentQrCard({ settings, amountDue, compact = false, fallbackText }: UpiPaymentQrCardProps) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const safeQrUrl = isSafeImageUrl(settings.upiQrCodeUrl) && !imgFailed ? settings.upiQrCodeUrl.trim() : null;
  const hasUpiId = Boolean(settings.upiId && settings.upiId.trim());

  async function handleCopyUpi() {
    if (!settings.upiId) return;
    try {
      await navigator.clipboard.writeText(settings.upiId.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!safeQrUrl && !hasUpiId) {
    return (
      <p className="text-[#525B54]">
        {fallbackText ||
          'Message Fast Host Chat (40-min reply SLA) if you need live UPI/bank transfer details before uploading your receipt.'}
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      <div
        className={`flex flex-col ${
          compact ? 'gap-3' : 'sm:flex-row sm:items-center gap-4'
        } bg-white border border-[#E2DDD3] rounded-xl p-3.5`}
      >
        {safeQrUrl && (
          <div className="flex flex-col items-center shrink-0">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="group relative bg-white border border-[#E2DDD3] rounded-lg p-2 hover:border-[#234232] transition-colors"
              title="Tap to enlarge QR code"
            >
              <img
                src={safeQrUrl}
                alt="Vanora Stays UPI Payment QR Code"
                onError={() => setImgFailed(true)}
                className={`${compact ? 'w-36 h-36' : 'w-40 h-40'} object-contain`}
              />
              <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#525B54] group-hover:text-[#234232]">
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
                Enlarge QR
              </span>
            </button>
          </div>
        )}

        <div className="space-y-2 text-xs flex-1 min-w-0">
          {safeQrUrl && (
            <p className="font-semibold text-[#1D231F]">
              Scan with GPay, PhonePe, Paytm, or any UPI app
            </p>
          )}
          {typeof amountDue === 'number' && amountDue > 0 && (
            <p className="text-[#525B54] tabular-nums">
              Amount to pay: <strong className="text-[#1D231F]">₹{amountDue.toLocaleString('en-IN')}</strong>
            </p>
          )}
          {hasUpiId && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#525B54]">
                UPI ID: <strong className="font-mono text-[#1D231F] break-all">{settings.upiId}</strong>
              </span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2DDD3] bg-[#F7F6F2] text-[11px] font-medium text-[#1D231F] hover:bg-[#EFECE6]"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-[#234232]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
          )}
          {settings.upiPayeeName && (
            <p className="text-[#525B54]">
              Payee Name: <strong className="text-[#1D231F]">{settings.upiPayeeName}</strong>
            </p>
          )}
          {settings.manualPaymentInstructions && (
            <p className="text-[#525B54] leading-relaxed">{settings.manualPaymentInstructions}</p>
          )}
        </div>
      </div>

      {expanded && safeQrUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label="UPI Payment QR Code"
        >
          <div
            className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl text-[#1D231F]">Scan to Pay</h3>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1.5 rounded-lg border border-[#E2DDD3] text-[#525B54] hover:text-[#1D231F]"
                aria-label="Close QR preview"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-white border border-[#E2DDD3] rounded-xl p-3 flex justify-center">
              <img
                src={safeQrUrl}
                alt="Vanora Stays UPI Payment QR Code"
                className="w-full max-w-[280px] aspect-square object-contain"
              />
            </div>
            <div className="text-xs space-y-1">
              {settings.upiPayeeName && (
                <p className="font-semibold text-[#1D231F]">{settings.upiPayeeName}</p>
              )}
              {hasUpiId && (
                <p className="font-mono text-[#525B54] break-all">{settings.upiId}</p>
              )}
              {typeof amountDue === 'number' && amountDue > 0 && (
                <p className="font-semibold text-[#234232] tabular-nums">
                  ₹{amountDue.toLocaleString('en-IN')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
