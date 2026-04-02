import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { MessagesSquare, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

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
}

// Decode base64-encoded message from DB
function decodeMessage(encoded: string): string {
  try {
    return decodeURIComponent(escape(atob(encoded)));
  } catch {
    // Fallback for messages stored before encoding was enabled
    return encoded;
  }
}

// Sanitize message for safe display (strip any residual HTML)
function sanitizeForDisplay(text: string): string {
  const div = document.createElement("div");
  div.textContent = text; // textContent escapes HTML
  return div.textContent || "";
}

// Sanitize input before sending
function sanitizeInput(text: string): string {
  return text
    .replace(/<[^>]*>/g, "") // strip HTML tags
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "") // strip control chars
    .trim();
}

const GameChat = ({ gameId, userId, profiles }: GameChatProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, 50);
  }, []);

  // Load messages
  useEffect(() => {
    const loadMessages = async () => {
      const { data } = await supabase
        .from("game_messages")
        .select("id, user_id, message, created_at")
        .eq("game_id", gameId)
        .order("created_at", { ascending: true });
      if (data) setMessages(data);
    };
    loadMessages();
  }, [gameId]);

  // Real-time subscription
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
          scrollToBottom();
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [gameId, userId, scrollToBottom]);

  // Track open state for unread counting
  useEffect(() => {
    wasOpenRef.current = isOpen;
    if (isOpen) {
      setUnreadCount(0);
      scrollToBottom();
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, scrollToBottom]);

  // Lock body scroll & adjust for keyboard when chat is open
  useEffect(() => {
    if (!isOpen) {
      setKeyboardOffset(0);
      return;
    }

    // Prevent background scrolling
    const originalOverflow = document.body.style.overflow;
    const originalPosition = document.body.style.position;
    const originalTop = document.body.style.top;
    const originalWidth = document.body.style.width;
    const scrollY = window.scrollY;
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";

    const vv = window.visualViewport;
    const handleResize = () => {
      if (!vv) return;
      const offset = Math.max(0, window.innerHeight - vv.height);
      setKeyboardOffset(offset);
      scrollToBottom();
    };

    if (vv) {
      vv.addEventListener("resize", handleResize);
      handleResize();
    }

    return () => {
      if (vv) vv.removeEventListener("resize", handleResize);
      document.body.style.overflow = originalOverflow;
      document.body.style.position = originalPosition;
      document.body.style.top = originalTop;
      document.body.style.width = originalWidth;
      window.scrollTo(0, scrollY);
    };
  }, [isOpen, scrollToBottom]);

  const handleSend = async () => {
    const sanitized = sanitizeInput(newMessage);
    if (!sanitized || sending) return;
    if (sanitized.length > 500) return; // enforce max length client-side
    
    setSending(true);
    setNewMessage("");
    try {
      // Server-side trigger handles base64 encoding and further sanitization
      await supabase.from("game_messages").insert({ 
        game_id: gameId, 
        user_id: userId, 
        message: sanitized 
      });
    } catch (error) {
      console.error("Error sending message:", error);
    } finally {
      setSending(false);
      // Re-focus input to keep mobile keyboard open after sending
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* Chat toggle button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative flex items-center justify-center w-8 h-8 rounded-full bg-primary hover:bg-primary/80 transition-colors"
        aria-label="Toggle chat"
      >
        <MessagesSquare className="h-4 w-4 text-white" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1 animate-scale-in">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Chat panel - portaled to body to escape stacking context */}
      {isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" style={{ bottom: keyboardOffset }}>
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60" style={{ bottom: -keyboardOffset }} onClick={() => setIsOpen(false)} />

          {/* Chat window */}
          <div className="relative w-full max-w-md mx-2 mb-2 sm:mb-0 bg-card border border-border rounded-2xl shadow-2xl flex flex-col animate-scale-in overflow-hidden" style={{ maxHeight: `calc(70vh - ${keyboardOffset}px)` }}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <MessagesSquare className="h-4 w-4 text-primary" />
                Game Chat
              </h3>
              <button onClick={() => setIsOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2 min-h-[200px]">
              {messages.length === 0 && (
                <div className="flex items-center justify-center h-full text-muted-foreground text-sm py-12">
                  No messages yet. Say hi! 👋
                </div>
              )}
              {messages.map((msg, i) => {
                const isMe = msg.user_id === userId;
                const profile = profiles[msg.user_id];
                const showAvatar = !isMe && (i === 0 || messages[i - 1]?.user_id !== msg.user_id);
                const isLastInGroup = i === messages.length - 1 || messages[i + 1]?.user_id !== msg.user_id;

                // Decode and sanitize message for display
                const displayText = sanitizeForDisplay(decodeMessage(msg.message));

                return (
                  <div key={msg.id} className={`flex items-end gap-1.5 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
                    <div className="w-6 flex-shrink-0">
                      {showAvatar && !isMe && (
                        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center overflow-hidden ring-1 ring-primary/30">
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

                    <div
                      className={`max-w-[75%] px-3 py-1.5 text-sm break-words ${
                        isMe
                          ? `bg-primary text-primary-foreground ${isLastInGroup ? "rounded-2xl rounded-br-md" : "rounded-2xl"}`
                          : `bg-secondary text-secondary-foreground ${isLastInGroup ? "rounded-2xl rounded-bl-md" : "rounded-2xl"}`
                      }`}
                    >
                      {displayText}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Input */}
            <div className="border-t border-border px-3 py-2 flex items-center gap-2">
              <input
                ref={inputRef}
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
                disabled={!newMessage.trim() || sending}
                className="rounded-full h-9 w-9 flex-shrink-0"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default GameChat;
