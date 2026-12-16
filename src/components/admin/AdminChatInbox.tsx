import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, ExternalLink, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import {
  adminResolveChatThread,
  sendChatMessage,
  subscribeToChatMessages,
} from '../../lib/firestoreService';
import type { ChatMessage, ChatThread, Property } from '../../types/vanora';

interface Props {
  threads: ChatThread[];
  properties: Property[];
  whatsappNumber: string;
  onRefresh: () => Promise<void>;
}

export function AdminChatInbox({ threads, properties, whatsappNumber, onRefresh }: Props) {
  const [selectedId, setSelectedId] = useState<string>(threads[0]?.id || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const sortedThreads = useMemo(() => {
    return [...threads].sort((a, b) => {
      const aWaiting = a.lastSenderRole === 'guest' && a.status !== 'resolved';
      const bWaiting = b.lastSenderRole === 'guest' && b.status !== 'resolved';
      if (aWaiting !== bWaiting) return aWaiting ? -1 : 1;
      if (aWaiting && bWaiting) {
        return (a.slaDeadlineAtMs || Number.MAX_SAFE_INTEGER) - (b.slaDeadlineAtMs || Number.MAX_SAFE_INTEGER);
      }
      return (b.firstGuestMessageAtMs || 0) - (a.firstGuestMessageAtMs || 0);
    });
  }, [threads]);

  useEffect(() => {
    if (!selectedId && sortedThreads.length > 0) {
      setSelectedId(sortedThreads[0].id);
    } else if (selectedId && !sortedThreads.some((t) => t.id === selectedId) && sortedThreads[0]) {
      setSelectedId(sortedThreads[0].id);
    }
  }, [sortedThreads, selectedId]);

  const activeThread = sortedThreads.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    if (!activeThread) {
      setMessages([]);
      return;
    }
    const unsub = subscribeToChatMessages(
      activeThread.id,
      (list) => setMessages(list),
      (err) => setMsg(err instanceof Error ? err.message : 'Unable to sync thread messages.')
    );
    return () => unsub();
  }, [activeThread?.id]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    setMsg('');
    try {
      await sendChatMessage({
        threadId: activeThread.id,
        senderRole: 'admin',
        text: replyText,
        propertyId: activeThread.propertyId,
        destination: activeThread.destination,
      });
      setReplyText('');
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  }

  function renderSlaBadge(t: ChatThread) {
    if (t.status === 'resolved') {
      return <span className="text-[11px] text-[#525B54]">Resolved</span>;
    }
    if (t.lastSenderRole === 'admin') {
      return <span className="text-[11px] text-[#234232] font-medium">Host Replied</span>;
    }
    if (!t.slaDeadlineAtMs) {
      return <span className="text-[11px] text-[#8C6D46]">Open</span>;
    }
    const remMs = t.slaDeadlineAtMs - nowMs;
    const remMins = Math.ceil(remMs / 60000);
    if (remMs <= 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-red-700 font-semibold">
          <ShieldAlert className="w-3 h-3" aria-hidden="true" />
          SLA Overdue ({Math.abs(remMins)}m)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#8C6D46] font-medium tabular-nums">
        <Clock className="w-3 h-3" aria-hidden="true" />
        {remMins}m left (40m SLA)
      </span>
    );
  }

  const cleanWa = whatsappNumber.replace(/[^\d]/g, '');

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 bg-[#EFECE6] border border-[#E2DDD3] rounded-lg text-xs text-[#1D231F]">
          {msg}
        </div>
      )}

      {sortedThreads.length === 0 ? (
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-10 text-center space-y-2">
          <MessageSquare className="w-6 h-6 text-[#525B54] mx-auto" aria-hidden="true" />
          <h2 className="font-serif-display text-2xl text-[#1D231F]">No Fast Chat Threads Yet</h2>
          <p className="text-xs text-[#525B54]">
            Guest messages from the sticky Dehradun / Gurgaon fast chat bar appear here with a live 40-minute reply SLA timer.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Thread List */}
          <div className="lg:col-span-4 bg-white border border-[#E2DDD3] rounded-xl divide-y divide-[#E2DDD3] max-h-[600px] overflow-y-auto">
            {sortedThreads.map((t) => {
              const prop = properties.find((p) => p.id === t.propertyId);
              const isSelected = activeThread?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left p-4 transition-colors space-y-1 ${
                    isSelected ? 'bg-[#F7F6F2]' : 'hover:bg-[#F7F6F2]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#1D231F] truncate">{t.guestName}</p>
                    {renderSlaBadge(t)}
                  </div>
                  <p className="text-[11px] text-[#525B54] truncate">
                    {t.destination || prop?.city || 'General'} · {t.guestEmail}
                  </p>
                  <p className="text-xs text-[#1D231F] truncate">
                    {t.lastMessageText || 'Thread started — awaiting message'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Thread Conversation */}
          <div className="lg:col-span-8 bg-white border border-[#E2DDD3] rounded-xl overflow-hidden flex flex-col">
            {activeThread && (
              <>
                <div className="p-4 border-b border-[#E2DDD3] bg-[#F7F6F2] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif-display text-2xl text-[#1D231F]">{activeThread.guestName}</h2>
                    <p className="text-xs text-[#525B54]">
                      {activeThread.guestEmail} · {activeThread.destination || 'General'} · {renderSlaBadge(activeThread)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {cleanWa && (
                      <a
                        href={`https://wa.me/${cleanWa}?text=${encodeURIComponent(
                          `Vanora Stays Admin Note for ${activeThread.guestName} (${activeThread.destination || 'Stay'})`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DDD3] bg-white rounded-lg hover:bg-[#EFECE6]"
                      >
                        WhatsApp Check
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {activeThread.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveChatThread(activeThread.id);
                          setMsg(`Marked ${activeThread.guestName} chat resolved.`);
                          await onRefresh();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#234232] text-white rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Mark Resolved
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-2.5 max-h-[380px] min-h-[240px] overflow-y-auto bg-[#F7F6F2]/50 text-xs">
                  {messages.length === 0 ? (
                    <p className="text-[#525B54]">No messages posted in this thread yet.</p>
                  ) : (
                    messages.map((m) => {
                      const isAdmin = m.senderRole === 'admin';
                      return (
                        <div key={m.id} className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}>
                          <span className="text-[10px] text-[#525B54] mb-0.5 px-1">
                            {isAdmin ? 'You (Host)' : m.senderName}
                          </span>
                          <div
                            className={`max-w-[80%] px-3.5 py-2 rounded-xl leading-relaxed ${
                              isAdmin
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

                <form onSubmit={handleSendReply} className="p-4 border-t border-[#E2DDD3] flex gap-2 bg-white">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to ${activeThread.guestName} (clears 40m SLA timer)...`}
                    maxLength={1000}
                    className="flex-1 h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 h-10 bg-[#234232] text-white text-xs font-medium rounded-lg disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    {sending ? 'Sending...' : 'Send Reply'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
