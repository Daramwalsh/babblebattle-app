import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { MessagesSquare, Send, X, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocation } from "react-router-dom";
import GifPicker from "./GifPicker";
import { supabase } from "@/integrations/supabase/client";
import { requestBadgeRefresh, syncNativeBadge } from "@/lib/pushLifecycle";
import { onNativeMessage } from "@/lib/nativeBridge";



interface ChatMessage {
  id: string;
  user_id: string;
  message: string;
  created_at: string;
}

interface GameChatProps {
  gameId: string;
  userId: string;
  profiles: Record<string, { displayName: string; avatarUrl: string | null }>;
  triggerLabel?: string;
}

function decodeMessage(encoded: string): string {
  try {
    return decodeURIComponent(escape(atob(encoded)));
  } catch {
    return encoded;
  }
}

function sanitizeForDisplay(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.textContent || "";
}

function sanitizeInput(text: string): string {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim();
}

const LAST_READ_KEY = (gameId: string) => `chat-last-read-${gameId}`;

const GIF_PREFIX = "[gif]";

const CHAT_PLAYER_STYLES = [
  "chat-player-1",
  "chat-player-2",
  "chat-player-3",
  "chat-player-4",
] as const;

const GameChat = ({ gameId, userId, profiles, triggerLabel }: GameChatProps) => {
  const location = useLocation();
  const shouldOpenFromNotification = new URLSearchParams(location.search).get("chat") === "1";
  const [isOpen, setIsOpen] = useState(shouldOpenFromNotification);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [gifInitialQuery, setGifInitialQuery] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(typeof window !== "undefined" ? window.innerHeight : 0);
  const [viewportTop, setViewportTop] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const proxyInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);
  const hasPositionedOpenRef = useRef(false);
  const shouldFocusRef = useRef(false);
  const sentMessageToRevealRef = useRef<string | null>(null);
  const lastReadRef = useRef<string>(localStorage.getItem(LAST_READ_KEY(gameId)) || "");

  useEffect(() => {
    if (shouldOpenFromNotification) {
      hasPositionedOpenRef.current = false;
      setIsOpen(true);
    }
  }, [shouldOpenFromNotification]);

  const countUnread = useCallback((msgs: ChatMessage[]) => {
    const lastRead = lastReadRef.current;
    return msgs.filter(m => m.user_id !== userId && (!lastRead || m.created_at > lastRead)).length;
  }, [userId]);

  const persistRead = useCallback(async (timestamp: string) => {
    try {
      await supabase
        .from("game_chat_reads")
        .upsert(
          { user_id: userId, game_id: gameId, last_read_at: timestamp },
          { onConflict: "user_id,game_id" }
        );
    } catch (e) {
      console.warn("[Chat] failed to persist read state", e);
    }
    requestBadgeRefresh();
    syncNativeBadge(gameId);
  }, [gameId, userId]);

  const markAsRead = useCallback((msgs: ChatMessage[]) => {
    if (msgs.length === 0) return;
    const latest = msgs[msgs.length - 1].created_at;
    if (latest <= lastReadRef.current) return;
    lastReadRef.current = latest;
    localStorage.setItem(LAST_READ_KEY(gameId), latest);
    setUnreadCount(0);
    persistRead(latest);
  }, [gameId, persistRead]);


  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const applyScroll = () => {
      const messageList = scrollRef.current;
      if (!messageList) return;
      messageList.scrollTo({ top: messageList.scrollHeight, behavior });
    };

    // Initial positioning must happen before paint. The repeated frame handles
    // the portal and mobile keyboard changing the available chat height.
    if (behavior === "auto") applyScroll();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        applyScroll();
      });
    });
  }, []);

  // Seed the server-side read marker from any pre-existing local state
  useEffect(() => {
    const seed = async () => {
      const local = localStorage.getItem(LAST_READ_KEY(gameId));
      if (!local) return;
      const { data } = await supabase
        .from("game_chat_reads")
        .select("id")
        .eq("game_id", gameId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!data) {
        await supabase
          .from("game_chat_reads")
          .upsert(
            { user_id: userId, game_id: gameId, last_read_at: local },
            { onConflict: "user_id,game_id" }
          );
        requestBadgeRefresh();
      }
    };
    seed();
  }, [gameId, userId]);

  const loadMessages = useCallback(async () => {
    const { data } = await supabase
      .from("game_messages")
      .select("id, user_id, message, created_at")
      .eq("game_id", gameId)
      .order("created_at", { ascending: true });
    if (data) {
      setMessages((prev) => (prev.length === data.length && prev[prev.length - 1]?.id === data[data.length - 1]?.id ? prev : data));
      if (wasOpenRef.current) {
        markAsRead(data);
      } else {
        setUnreadCount(countUnread(data));
      }
    }
  }, [gameId, countUnread, markAsRead]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Realtime can silently die (backgrounded tab, native WebView, zombie socket).
  // Refetch whenever the app resumes, a push arrives, or on a periodic poll.
  useEffect(() => {
    const refresh = () => loadMessages();
    const onVisibility = () => { if (document.visibilityState === "visible") refresh(); };
    const onSwMessage = (e: MessageEvent) => {
      if (e.data?.type === "PUSH_RECEIVED" || e.data?.type === "NOTIFICATION_CLICKED") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);
    const offNative = onNativeMessage((msg) => {
      if (msg.type === "PUSH_RECEIVED" || msg.type === "NOTIFICATION_CLICKED" || msg.type === "APP_RESUMED") refresh();
    });
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 20000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
      offNative();
      clearInterval(interval);
    };
  }, [loadMessages]);



  useEffect(() => {
    const channel = supabase
      .channel(`game-chat-${gameId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "game_messages", filter: `game_id=eq.${gameId}` },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          if (msg.user_id !== userId && !wasOpenRef.current) {
            setUnreadCount((c) => c + 1);
          }
          if (wasOpenRef.current) {
            markAsRead([msg]);
          }
          scrollToBottom();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [gameId, userId, scrollToBottom, markAsRead]);

  useLayoutEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (!isOpen) {
      hasPositionedOpenRef.current = false;
      return;
    }

    if (isOpen && messages.length > 0) {
      markAsRead(messages);
      const isInitialPosition = !wasOpen || !hasPositionedOpenRef.current;
      scrollToBottom(isInitialPosition ? "auto" : "smooth");

      if (isInitialPosition) {
        const settleTimers = [100, 300, 700].map((delay) => window.setTimeout(() => {
          scrollToBottom("auto");
          if (delay === 700) hasPositionedOpenRef.current = true;
        }, delay));
        return () => settleTimers.forEach(window.clearTimeout);
      }
    }
  }, [isOpen, scrollToBottom, messages, markAsRead]);

  useEffect(() => {
    if (!isOpen) {
      setViewportHeight(typeof window !== "undefined" ? window.innerHeight : 0);
      setViewportTop(0);
      return;
    }

    const html = document.documentElement;
    const origBodyOverflow = document.body.style.overflow;
    const origHtmlOverflow = html.style.overflow;
    document.body.style.overflow = "hidden";
    html.style.overflow = "hidden";

    const handleViewportChange = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportHeight(vv.height);
        setViewportTop(vv.offsetTop);
      } else {
        setViewportHeight(window.innerHeight);
        setViewportTop(0);
      }
      scrollToBottom();
    };

    const vv = window.visualViewport;
    vv?.addEventListener("resize", handleViewportChange);
    vv?.addEventListener("scroll", handleViewportChange);
    window.addEventListener("resize", handleViewportChange);
    handleViewportChange();

    return () => {
      vv?.removeEventListener("resize", handleViewportChange);
      vv?.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
      document.body.style.overflow = origBodyOverflow;
      html.style.overflow = origHtmlOverflow;
    };
  }, [isOpen, scrollToBottom]);

  const handleSend = async () => {
    const sanitized = sanitizeInput(newMessage);
    if (!sanitized || sending) return;
    if (sanitized.length > 500) return;

    setSending(true);
    setNewMessage("");
    try {
      const { data, error } = await supabase
        .from("game_messages")
        .insert({ game_id: gameId, user_id: userId, message: sanitized })
        .select("id, user_id, message, created_at")
        .single();
      if (error) throw error;
      sentMessageToRevealRef.current = data.id;
      setMessages((prev) => prev.some((message) => message.id === data.id) ? prev : [...prev, data]);
      scrollToBottom();
    } catch (error) {
      console.error("Error sending message:", error);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleSendGif = async (url: string) => {
    setShowGifPicker(false);
    if (!/^https:\/\//.test(url)) return;
    try {
      const { data, error } = await supabase
        .from("game_messages")
        .insert({ game_id: gameId, user_id: userId, message: `${GIF_PREFIX}${url}` })
        .select("id, user_id, message, created_at")
        .single();
      if (error) throw error;
      sentMessageToRevealRef.current = data.id;
      setMessages((prev) => prev.some((message) => message.id === data.id) ? prev : [...prev, data]);
      scrollToBottom();
    } catch (error) {
      console.error("Error sending GIF:", error);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      handleSend();
    }
  };

  // ─── Swipe-back gesture: horizontal swipe closes the chat and keeps the user in the game ───
  const panelRef = useRef<HTMLDivElement>(null);
  const swipeStartX = useRef<number | null>(null);
  const swipeStartY = useRef<number>(0);
  const swiping = useRef(false);

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    swipeStartX.current = t.clientX;
    swipeStartY.current = t.clientY;
    swiping.current = true;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!swiping.current || swipeStartX.current === null) return;
    const t = e.touches[0];
    const dx = t.clientX - swipeStartX.current;
    const dy = Math.abs(t.clientY - swipeStartY.current);
    // Only engage for a clearly horizontal swipe
    if (Math.abs(dx) > 10 && dy < Math.abs(dx) * 0.6 && panelRef.current) {
      panelRef.current.style.transition = "none";
      panelRef.current.style.transform = `translateX(${dx}px)`;
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!swiping.current) return;
    swiping.current = false;
    const panel = panelRef.current;
    const dx = swipeStartX.current !== null ? e.changedTouches[0].clientX - swipeStartX.current : 0;
    const dy = Math.abs(e.changedTouches[0].clientY - swipeStartY.current);
    swipeStartX.current = null;
    if (Math.abs(dx) > 80 && dy < Math.abs(dx) * 0.6) {
      // Committed swipe — close the chat
      setIsOpen(false);
    } else if (panel) {
      panel.style.transition = "transform 150ms ease-out";
      panel.style.transform = "translateX(0)";
      setTimeout(() => {
        if (panelRef.current) {
          panelRef.current.style.transition = "";
          panelRef.current.style.transform = "";
        }
      }, 160);
    }
  };

  return (
    <>
      {/* Hidden proxy input to capture iOS keyboard on tap */}
      <input
        ref={proxyInputRef}
        type="text"
        aria-hidden="true"
        tabIndex={-1}
        className="fixed opacity-0 pointer-events-none"
        style={{ fontSize: "16px", top: "-9999px", left: "-9999px" }}
      />
      <button
        onClick={() => {
          const opening = !isOpen;
          if (opening) {
            // Focus proxy input synchronously in the tap gesture so iOS opens keyboard
            proxyInputRef.current?.focus();
            shouldFocusRef.current = true;
            hasPositionedOpenRef.current = false;
          }
          setIsOpen(opening);
        }}
        className={`relative flex items-center justify-center rounded-full bg-primary hover:bg-primary/80 transition-colors ${triggerLabel ? "h-10 w-full gap-2 px-4 text-sm font-semibold text-primary-foreground" : "w-8 h-8"}`}
        aria-label="Toggle chat"
      >
        <MessagesSquare className="h-4 w-4 text-primary-foreground" />
        {triggerLabel && <span>{triggerLabel}</span>}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1 animate-scale-in">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && createPortal(
        <div
          className="fixed inset-x-0 z-[10000] overflow-hidden"
          style={{
            top: `${viewportTop}px`,
            height: `${viewportHeight}px`,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div
            ref={panelRef}
            className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-card"
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <MessagesSquare className="h-4 w-4 text-primary" />
                Game Chat
              </h3>
              <button aria-label="Close chat" onClick={() => setIsOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              ref={scrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3 space-y-2 [touch-action:pan-y]"
            >
              {messages.length === 0 && (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm py-12">
                  No messages yet. Say hi! 👋
                </div>
              )}
              {messages.map((msg, i) => {
                const isMe = msg.user_id === userId;
                const profile = profiles[msg.user_id];
                const playerIds = Object.keys(profiles).sort();
                const playerIndex = Math.max(0, playerIds.indexOf(msg.user_id));
                const playerStyle = CHAT_PLAYER_STYLES[playerIndex % CHAT_PLAYER_STYLES.length];
                const showAvatar = !isMe && (i === 0 || messages[i - 1]?.user_id !== msg.user_id);
                const isLastInGroup = i === messages.length - 1 || messages[i + 1]?.user_id !== msg.user_id;
                const isFirstInGroup = i === 0 || messages[i - 1]?.user_id !== msg.user_id;
                const senderName = isMe ? "You" : (profile?.displayName || "?");
                const displayText = sanitizeForDisplay(decodeMessage(msg.message));
                const gifUrl = displayText.startsWith(GIF_PREFIX) && /^https:\/\//.test(displayText.slice(GIF_PREFIX.length))
                  ? displayText.slice(GIF_PREFIX.length)
                  : null;
                const msgTime = new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

                return (
                  <div key={msg.id} className={`flex items-end gap-1.5 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
                    <div className="w-6 flex-shrink-0 sm:w-8">
                      {showAvatar && !isMe && (
                        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center overflow-hidden ring-1 ring-primary/30 sm:h-8 sm:w-8">
                          {profile?.avatarUrl ? (
                            <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[10px] font-bold text-muted-foreground">
                              {(profile?.displayName || "?").charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className={`flex max-w-[82%] flex-col sm:max-w-[72%] lg:max-w-[64%] ${isMe ? "items-end" : "items-start"}`}>
                      {isFirstInGroup && (
                        <span className="mb-0.5 px-1 text-[11px] font-semibold text-muted-foreground sm:text-xs">
                          {senderName}
                        </span>
                      )}
                      {gifUrl ? (
                        <img
                          src={gifUrl}
                          alt="GIF"
                          loading="lazy"
                          onLoad={() => {
                            if (!hasPositionedOpenRef.current || sentMessageToRevealRef.current === msg.id) {
                              scrollToBottom("auto");
                              if (sentMessageToRevealRef.current === msg.id) sentMessageToRevealRef.current = null;
                            }
                          }}
                          className="max-h-48 w-auto max-w-full rounded-2xl object-contain shadow-sm sm:max-h-64"
                        />
                      ) : (
                        <div
                          className={`${playerStyle} break-words px-3 py-1.5 text-sm leading-relaxed shadow-sm sm:px-4 sm:py-2.5 sm:text-base lg:px-5 lg:py-3 lg:text-lg ${
                            isLastInGroup
                              ? `rounded-2xl ${isMe ? "rounded-br-md" : "rounded-bl-md"}`
                              : "rounded-2xl"
                          }`}
                        >
                          {displayText}
                        </div>
                      )}
                      {isLastInGroup && (
                        <span className="mt-0.5 px-1 text-[10px] text-muted-foreground sm:text-[11px]">
                          {msgTime}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="sticky bottom-0 shrink-0 border-t border-border bg-card px-3 py-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  // Default the GIF search to the most recently solved word, for all
                  // players — cleared once someone else has played a turn since.
                  void (async () => {
                    try {
                      const { data } = await supabase
                        .from("game_guesses")
                        .select("guess, is_correct, user_id, created_at")
                        .eq("game_id", gameId)
                        .order("created_at", { ascending: false })
                        .limit(30);
                      let word = "";
                      if (data && data.length > 0) {
                        const solveIdx = data.findIndex((g) => g.is_correct);
                        if (solveIdx !== -1) {
                          const solvedBy = data[solveIdx].user_id;
                          const otherPlayedSince = data
                            .slice(0, solveIdx)
                            .some((g) => g.user_id !== solvedBy);
                          if (!otherPlayedSince) word = data[solveIdx].guess.toUpperCase();
                        }
                      }
                      setGifInitialQuery(word);
                    } catch {
                      setGifInitialQuery("");
                    }
                    setShowGifPicker(true);
                  })();
                }}
                aria-label="Send a GIF"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-colors hover:text-foreground"
              >
                <ImageIcon className="h-4 w-4" />
              </button>
              <input aria-label="Chat message"
                ref={(el) => {
                  inputRef.current = el;
                  if (el && shouldFocusRef.current) {
                    shouldFocusRef.current = false;
                    // Transfer focus from proxy to real input – keyboard stays open
                    requestAnimationFrame(() => el.focus());
                  }
                }}
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value.slice(0, 500))}
                onKeyDown={handleKeyDown}
                placeholder="Type a message..."
                maxLength={500}
                className="flex-1 bg-secondary text-foreground text-base rounded-full px-4 py-2 outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground"
              />
              <Button
                size="icon"
                onMouseDown={(e) => e.preventDefault()}
                onTouchStart={(e) => e.preventDefault()}
                onClick={handleSend}
                aria-label="Send message"
                disabled={!newMessage.trim() || sending}
                className="rounded-full h-9 w-9 flex-shrink-0"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>

            {showGifPicker && (
              <GifPicker onSelect={handleSendGif} onClose={() => setShowGifPicker(false)} initialQuery={gifInitialQuery} />
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default GameChat;
