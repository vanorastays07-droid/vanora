import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Clock,
  Copy,
  ExternalLink,
  MessageSquare,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import {
  CHAT_SLA_MINUTES,
  getOrCreateGuestChatThread,
  markChatThreadFallback,
  sendChatMessage,
  subscribeToChatMessages,
  subscribeToChatThread,
} from '../lib/firestoreService';
import type { ChatMessage, ChatThread } from '../types/vanora';

function formatRemaining(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FastHostChatBar() {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, authReady, signInWithGoogle } = useAuth();
  const { properties, settings } = useCatalog();

  const [selectedDest, setSelectedDest] = useState<'Dehradun' | 'Gurgaon'>('Dehradun');
  const [chatOpen, setChatOpen] = useState(false);

  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fallbackShown, setFallbackShown] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const isHiddenRoute =
    pathname.startsWith('/admin') || pathname.startsWith('/booking/confirmation');
  const isBookingPage = pathname.startsWith('/book');

  const activeProperties = useMemo(() => properties.filter((p) => p.isActive), [properties]);

  const dehradunProp = useMemo(
    () =>
      activeProperties.find((p) => p.id === 'vanora-dehradun' || (p.city || p.name).toLowerCase().includes('dehradun')) ||
      activeProperties[0],
    [activeProperties]
  );

  const gurgaonProp = useMemo(
    () =>
      activeProperties.find((p) => p.id === 'vanora-gurgaon' || (p.city || p.name).toLowerCase().includes('gurgaon')) ||
      activeProperties[1] ||
      activeProperties[0],
    [activeProperties]
  );

  const selectedProp = selectedDest === 'Gurgaon' ? gurgaonProp : dehradunProp;

  useEffect(() => {
    const qProp = (searchParams.get('propertyId') || searchParams.get('destination') || '').toLowerCase();
    if (pathname.includes('gurgaon') || qProp.includes('gurgaon')) {
      setSelectedDest('Gurgaon');
    } else if (pathname.includes('dehradun') || qProp.includes('dehradun')) {
      setSelectedDest('Dehradun');
    }
  }, [pathname, searchParams]);

  // Initialize deterministic guest thread ONLY after authReady & user & chatOpen
  useEffect(() => {
    if (!chatOpen || !authReady || !user || isHiddenRoute) return;
    let active = true;
    setChatError('');

    getOrCreateGuestChatThread({
      propertyId: selectedProp?.id || '',
      destination: selectedDest,
    })
      .then((t) => {
        if (active) {
          setThread(t);
          setThreadId(t.id);
        }
      })
      .catch((err) => {
        if (active) {
          setChatError(err instanceof Error ? err.message : 'Unable to start fast host chat.');
        }
      });

    return () => {
      active = false;
    };
  }, [chatOpen, authReady, user, isHiddenRoute, selectedProp?.id, selectedDest]);

  // Attach real-time thread & messages listeners once parent thread doc is guaranteed to exist
  useEffect(() => {
    if (!chatOpen || !authReady || !user || !threadId || isHiddenRoute) return;

    const unsubThread = subscribeToChatThread(
      threadId,
      (t) => setThread(t),
      (err) => setChatError(err instanceof Error ? err.message : 'Chat sync error.')
    );
    const unsubMsgs = subscribeToChatMessages(
      threadId,
      (list) => setMessages(list),
      (err) => setChatError(err instanceof Error ? err.message : 'Messages sync error.')
    );

    return () => {
      unsubThread();
      unsubMsgs();
    };
  }, [chatOpen, authReady, user, threadId, isHiddenRoute]);

  const waitingForHost =
    Boolean(thread) &&
    thread?.lastSenderRole === 'guest' &&
    (thread?.slaDeadlineAtMs || 0) > 0 &&
    thread?.status !== 'resolved';

  // Live 1s SLA countdown timer strictly when chat drawer is open and waiting on host
  useEffect(() => {
    if (!chatOpen || !waitingForHost) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [chatOpen, waitingForHost]);

  if (isHiddenRoute) return null;

  const remainingMs =
    waitingForHost && thread ? (thread.slaDeadlineAtMs || 0) - nowMs : CHAT_SLA_MINUTES * 60 * 1000;
  const slaOverdue = waitingForHost && remainingMs <= 0;
  const slaNear = waitingForHost && remainingMs > 0 && remainingMs <= 5 * 60 * 1000;

  const cleanWa = (settings.whatsappNumber || '').replace(/[^\d]/g, '');
  const summaryText = `Hello Vanora Stays Host, quick stay enquiry for ${selectedDest}${
    selectedProp ? ` (${selectedProp.name})` : ''
  }.${draft.trim() ? ` Note: ${draft.trim()}` : ''}`;
  const waHref = cleanWa ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(summaryText)}` : '';

  function handleEnquireNav() {
    const targetUrl = selectedProp
      ? `/book?propertyId=${selectedProp.id}&destination=${selectedDest}`
      : `/book?destination=${selectedDest}`;
    navigate(targetUrl);
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !user) return;
    setChatError('');
    setSending(true);
    try {
      const targetThreadId =
        threadId ||
        (
          await getOrCreateGuestChatThread({
            propertyId: selectedProp?.id || '',
            destination: selectedDest,
          })
        ).id;
      setThreadId(targetThreadId);
      await sendChatMessage({
        threadId: targetThreadId,
        senderRole: 'guest',
        text: draft,
        propertyId: selectedProp?.id || '',
        destination: selectedDest,
      });
      setDraft('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleTriggerFallback() {
    setFallbackShown(true);
    if (user && threadId) {
      try {
        await markChatThreadFallback(threadId, Boolean(cleanWa));
      } catch {
        // Non-blocking fallback escalation
      }
    }
    if (waHref) {
      window.open(waHref, '_blank', 'noopener,noreferrer');
    }
  }

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  }

  return (
    <>
      {/* Slide-up Fast Host Chat Drawer */}
      {chatOpen && (
        <div
          className="fixed bottom-16 md:bottom-20 right-3 sm:right-5 z-50 w-[calc(100vw-1.5rem)] max-w-sm bg-white border border-[#E2DDD3] rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[75vh]"
          role="dialog"
          aria-label="Fast Host Chat"
        >
          <div className="bg-[#234232] text-white px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold leading-tight">Fast Host Chat · {selectedDest}</p>
              <p className="text-[11px] text-white/85 flex items-center gap-1 mt-0.5 tabular-nums">
                <Clock className="w-3 h-3" aria-hidden="true" />
                {waitingForHost
                  ? slaOverdue
                    ? '40-min SLA elapsed · Fallback ready'
                    : `Host reply SLA: ${formatRemaining(remainingMs)} left`
                  : '40-minute reply SLA · Direct host support'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="p-1.5 rounded-lg hover:bg-white/10"
              aria-label="Close fast chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!user ? (
            <div className="p-4 space-y-3 text-xs bg-[#F7F6F2]">
              <p className="text-[#1D231F] leading-relaxed">
                Ask about Dehradun or Gurgaon availability, group rules, or manual UPI/bank settlement. Hosts reply within{' '}
                <strong>40 minutes</strong>, with instant admin fallback anytime.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="w-full py-2.5 bg-[#234232] text-white font-medium rounded-lg hover:bg-[#1A3326]"
              >
                Sign In with Google to Chat
              </button>
              <div className="pt-2 border-t border-[#E2DDD3] space-y-2">
                <p className="text-[11px] font-medium text-[#525B54]">Immediate Admin Fallback</p>
                <div className="flex gap-2">
                  {waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-white border border-[#E2DDD3] rounded-lg font-medium text-[#234232] hover:bg-[#EFECE6]"
                    >
                      WhatsApp Host
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <Link
                      to={`/contact?destination=${selectedDest}`}
                      onClick={() => setChatOpen(false)}
                      className="flex-1 text-center py-2 bg-white border border-[#E2DDD3] rounded-lg font-medium text-[#234232] hover:bg-[#EFECE6]"
                    >
                      Direct Contact Form
                    </Link>
                  )}
                  <Link
                    to={`/book?destination=${selectedDest}`}
                    onClick={() => setChatOpen(false)}
                    className="flex-1 text-center py-2 bg-[#EFECE6] rounded-lg font-medium text-[#1D231F]"
                  >
                    Enquire Now
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Messages Feed */}
              <div className="flex-1 min-h-[190px] max-h-[300px] overflow-y-auto p-3.5 space-y-2.5 bg-[#F7F6F2] text-xs">
                {messages.length === 0 ? (
                  <div className="p-3 bg-white border border-[#E2DDD3] rounded-lg text-[#525B54] leading-relaxed">
                    Start a message regarding <strong className="text-[#1D231F]">{selectedProp?.name || selectedDest}</strong>. Exact addresses stay locked until full payment is verified, and our host responds within 40 minutes.
                  </div>
                ) : (
                  messages.map((m) => {
                    const isGuest = m.senderRole === 'guest';
                    return (
                      <div key={m.id} className={`flex flex-col ${isGuest ? 'items-end' : 'items-start'}`}>
                        <span className="text-[10px] text-[#525B54] mb-0.5 px-1">
                          {isGuest ? 'You' : 'Vanora Stays Host'}
                        </span>
                        <div
                          className={`max-w-[85%] px-3 py-2 rounded-xl leading-relaxed ${
                            isGuest
                              ? 'bg-[#234232] text-white'
                              : 'bg-white border border-[#E2DDD3] text-[#1D231F]'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* SLA Warning / Admin Fallback Strip */}
              {(slaOverdue || slaNear || fallbackShown || thread?.status === 'needs_fallback') && (
                <div className="px-3.5 py-2.5 bg-[#EFECE6] border-t border-[#E2DDD3] text-[11px] space-y-1.5">
                  <div className="flex items-start gap-1.5 text-[#8C6D46] font-medium">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {slaOverdue
                        ? '40-minute SLA reached — direct admin escalation is open below.'
                        : 'Direct admin fallback active for faster host coordination.'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#234232] text-white rounded font-medium"
                      >
                        WhatsApp Admin
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2DDD3] rounded text-[#1D231F]"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      {copiedSummary ? 'Copied' : 'Copy Enquiry'}
                    </button>
                    <Link
                      to="/contact"
                      onClick={() => setChatOpen(false)}
                      className="px-2.5 py-1 bg-white border border-[#E2DDD3] rounded text-[#1D231F]"
                    >
                      {settings.contactEmail || 'Contact Page'}
                    </Link>
                  </div>
                </div>
              )}

              {chatError && (
                <p className="px-3.5 py-1.5 bg-red-50 text-red-700 text-[11px] border-t border-red-200">
                  {chatError}
                </p>
              )}

              {/* Message Composer + Persistent Admin Fallback link */}
              <form onSubmit={handleSend} className="p-3 border-t border-[#E2DDD3] bg-white space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Message host (${selectedDest})...`}
                    maxLength={1000}
                    className="flex-1 h-9 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="px-3 h-9 bg-[#234232] text-white rounded-lg inline-flex items-center justify-center disabled:opacity-50"
                    aria-label="Send message"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#525B54]">
                  <button
                    type="button"
                    onClick={handleTriggerFallback}
                    className="underline hover:text-[#1D231F]"
                  >
                    Need immediate help? Admin Fallback
                  </button>
                  <button
                    type="button"
                    onClick={handleEnquireNav}
                    className="font-medium text-[#234232] hover:underline"
                  >
                    Book {selectedDest} →
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}

      {/* Sticky Property-Selector Enquiry Bar (Mobile h-14 compact row; Desktop compact bottom-right card) */}
      <div className="fixed bottom-0 inset-x-0 md:inset-x-auto md:bottom-5 md:right-5 z-40 print:hidden">
        <div className="h-14 md:h-auto bg-[#F7F6F2]/95 backdrop-blur-sm border-t md:border border-[#E2DDD3] md:rounded-xl md:shadow-lg px-3 md:p-2 flex items-center justify-between md:justify-start gap-2">
          {/* Property Selector */}
          <div
            className="inline-flex p-0.5 bg-[#EFECE6] border border-[#E2DDD3] rounded-lg text-[11px] shrink-0"
            role="group"
            aria-label="Select property for quick enquiry"
          >
            {(['Dehradun', 'Gurgaon'] as const).map((dest) => (
              <button
                key={dest}
                type="button"
                onClick={() => setSelectedDest(dest)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                  selectedDest === dest ? 'bg-white text-[#1D231F] shadow-sm' : 'text-[#525B54]'
                }`}
              >
                {dest}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isBookingPage && (
              <button
                type="button"
                onClick={handleEnquireNav}
                className="px-3.5 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] whitespace-nowrap"
              >
                Enquire
              </button>
            )}

            <button
              type="button"
              onClick={() => setChatOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E2DDD3] text-[#1D231F] text-xs font-medium rounded-lg hover:bg-[#EFECE6] whitespace-nowrap tabular-nums"
              aria-expanded={chatOpen}
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
              <span>{waitingForHost && !slaOverdue ? `Chat ${formatRemaining(remainingMs)}` : 'Chat · 40m'}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
