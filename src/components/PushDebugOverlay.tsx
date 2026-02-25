import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { usePushNotifications } from "@/hooks/usePushNotifications";

const VAPID_KEY = (import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || "";

const PushDebugOverlay = () => {
  const [userId, setUserId] = useState<string | null>(null);
  const [swState, setSwState] = useState("checking...");
  const [subEndpoint, setSubEndpoint] = useState("checking...");
  const [dbCount, setDbCount] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const { status, permission } = usePushNotifications(userId);

  // Capture console.log/warn/error for [Push] messages
  useEffect(() => {
    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;

    const capture = (level: string) => (...args: any[]) => {
      const msg = args.map(a => (typeof a === "string" ? a : JSON.stringify(a))).join(" ");
      if (msg.includes("[Push]") || msg.includes("[PushSync]")) {
        setLogs(prev => [...prev.slice(-30), `[${level}] ${msg}`]);
      }
    };

    console.log = (...args) => { capture("LOG")(...args); origLog(...args); };
    console.warn = (...args) => { capture("WARN")(...args); origWarn(...args); };
    console.error = (...args) => { capture("ERR")(...args); origError(...args); };

    return () => {
      console.log = origLog;
      console.warn = origWarn;
      console.error = origError;
    };
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null);
    });
  }, []);

  // Check SW state
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      setSwState("unsupported");
      return;
    }
    const check = () => {
      const ctrl = navigator.serviceWorker.controller;
      setSwState(ctrl ? `active (${ctrl.scriptURL.split("/").pop()})` : "no controller");
    };
    check();
    navigator.serviceWorker.addEventListener("controllerchange", check);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", check);
  }, []);

  // Check browser subscription
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then(reg =>
      reg.pushManager.getSubscription().then(sub => {
        setSubEndpoint(sub ? sub.endpoint.slice(0, 50) + "..." : "none");
      })
    ).catch(() => setSubEndpoint("error"));
  }, [status]);

  // Check DB count
  useEffect(() => {
    if (!userId) return;
    (supabase.from("push_subscriptions").select("id", { count: "exact", head: true }) as any)
      .eq("user_id", userId)
      .then(({ count }: any) => setDbCount(count ?? 0));
  }, [userId, status]);

  const badge = status === "subscribed" ? "🟢" : status === "loading" ? "🟡" : "🔴";

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        style={{
          position: "fixed", bottom: 12, left: 12, zIndex: 99999,
          background: "#1e1e2e", color: "#cdd6f4", border: "1px solid #45475a",
          borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer",
        }}
      >
        {badge} Push Debug
      </button>
    );
  }

  return (
    <div
      style={{
        position: "fixed", bottom: 12, left: 12, zIndex: 99999,
        background: "#1e1e2e", color: "#cdd6f4", border: "1px solid #45475a",
        borderRadius: 12, padding: 14, fontSize: 12, maxWidth: 340, width: "90vw",
        fontFamily: "monospace", maxHeight: "70vh", overflowY: "auto",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, gap: 8 }}>
        <strong>{badge} Push Debug</strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={() => {
              const info = [
                `Status: ${status}`,
                `Permission: ${permission}`,
                `User: ${userId ?? "not logged in"}`,
                `VAPID key: ${VAPID_KEY || "MISSING"}`,
                `SW: ${swState}`,
                `Browser sub: ${subEndpoint}`,
                `DB rows: ${dbCount}`,
                "",
                "--- Logs ---",
                ...logs,
              ].join("\n");
              navigator.clipboard.writeText(info).then(
                () => setCopied(true),
                () => alert("Copy failed")
              );
              setTimeout(() => setCopied(false), 2000);
            }}
            style={{ background: "none", border: "1px solid #45475a", color: "#cdd6f4", cursor: "pointer", borderRadius: 4, padding: "2px 8px", fontSize: 11 }}
          >
            {copied ? "✓ Copied" : "📋 Copy"}
          </button>
          <button onClick={() => setExpanded(false)} style={{ background: "none", border: "none", color: "#cdd6f4", cursor: "pointer" }}>✕</button>
        </div>
      </div>
      <div style={{ lineHeight: 1.8 }}>
        <div><b>Status:</b> {status}</div>
        <div><b>Permission:</b> {permission}</div>
        <div><b>User:</b> {userId ? userId.slice(0, 8) + "..." : "not logged in"}</div>
        <div><b>VAPID key:</b> {VAPID_KEY ? VAPID_KEY.slice(0, 8) + "..." : "❌ MISSING"}</div>
        <div><b>SW:</b> {swState}</div>
        <div><b>Browser sub:</b> {subEndpoint}</div>
        <div><b>DB rows:</b> {dbCount !== null ? dbCount : "..."}</div>
      </div>
      {logs.length > 0 && (
        <div style={{ marginTop: 10, borderTop: "1px solid #45475a", paddingTop: 8 }}>
          <b>Logs:</b>
          <div style={{ maxHeight: 200, overflowY: "auto", fontSize: 11, marginTop: 4 }}>
            {logs.map((l, i) => (
              <div key={i} style={{ color: l.startsWith("[ERR]") ? "#f38ba8" : l.startsWith("[WARN]") ? "#fab387" : "#a6e3a1" }}>{l}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default PushDebugOverlay;
