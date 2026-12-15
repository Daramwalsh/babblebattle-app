import { signOut as mobileSignOut } from "@/mobile/push";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Ban } from "lucide-react";

/** Signs out suspended players and shows the admin's reason. */
const SuspensionGuard = () => {
  const navigate = useNavigate();
  const [reason, setReason] = useState<string | null>(null);

  const check = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await (supabase.from as any)("user_suspensions")
      .select("reason")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) {
      setReason(data.reason || "Your account has been suspended.");
      await mobileSignOut();
      navigate("/auth", { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    check();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") setTimeout(check, 0);
    });
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  return (
    <AlertDialog open={!!reason} onOpenChange={(o) => !o && setReason(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-destructive" /> Account suspended
          </AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-wrap">{reason}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setReason(null)}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default SuspensionGuard;
