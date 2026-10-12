import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useToast } from "@/hooks/use-toast";
import { parseThemeFile, validateThemeWords, type ParsedThemeWords } from "@/lib/themeWords";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Loader2, Shield, ShieldOff, Users, Gamepad2, Sparkles, Upload, Download,
  Pencil, Trash2, Plus, Search, AlertTriangle, ImagePlus, X, Ban, CircleCheck,
} from "lucide-react";
import type { GameTheme } from "@/hooks/useActiveThemes";

interface AdminPlayer {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  is_admin: boolean;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  best_score: number;
  active_games: number;
}

interface AdminStats {
  total_players: number;
  total_games: number;
  by_status: Record<string, number>;
  by_type: Record<string, number>;
  evil_games: number;
  themed_games: number;
  players: AdminPlayer[];
}

const emptyDraft = {
  id: "",
  title: "",
  description: "",
  banner_headline: "",
  banner_image_path: "",
  gameboard_banner_path: "",
  banner_subtext: "",
  badge_label: "Special Event",
  start_date: "",
  end_date: "",
  is_active: true,
  words: [] as string[],
};

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const Admin = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isAdmin, checking } = useIsAdmin();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [themes, setThemes] = useState<GameTheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleTarget, setRoleTarget] = useState<AdminPlayer | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const [suspensions, setSuspensions] = useState<Record<string, string>>({});
  const [suspendTarget, setSuspendTarget] = useState<AdminPlayer | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [savingSuspend, setSavingSuspend] = useState(false);

  const [draft, setDraft] = useState<typeof emptyDraft | null>(null);
  const [parsed, setParsed] = useState<ParsedThemeWords | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [deleteTheme, setDeleteTheme] = useState<GameTheme | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [boardBannerFile, setBoardBannerFile] = useState<File | null>(null);
  const [boardBannerPreview, setBoardBannerPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bannerFileRef = useRef<HTMLInputElement>(null);
  const boardBannerFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!checking && !isAdmin) navigate("/dashboard", { replace: true });
  }, [checking, isAdmin, navigate]);

  const loadAll = async () => {
    const [{ data: statsData }, { data: themeData }, { data: suspData }] = await Promise.all([
      (supabase.rpc as any)("get_admin_dashboard_stats"),
      supabase.from("game_themes").select("*").order("start_date", { ascending: false }),
      (supabase.from as any)("user_suspensions").select("user_id, reason"),
    ]);
    setSuspensions(Object.fromEntries(((suspData as any[]) || []).map(r => [r.user_id, r.reason])));
    if (statsData && !statsData.error) setStats(statsData as AdminStats);
    setThemes((themeData as unknown as GameTheme[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    if (isAdmin) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const players = useMemo(() => {
    const list = stats?.players || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(p =>
      p.username.toLowerCase().includes(q) ||
      (p.display_name || "").toLowerCase().includes(q)
    );
  }, [stats, search]);

  const handleToggleAdmin = async () => {
    if (!roleTarget) return;
    setSavingRole(true);
    const { data, error } = await (supabase.rpc as any)("set_user_admin", {
      p_user_id: roleTarget.id,
      p_is_admin: !roleTarget.is_admin,
    });
    setSavingRole(false);
    if (error || data?.error) {
      toast({
        title: "Couldn't change access",
        description: data?.error === "cannot_remove_self" ? "You can't remove your own admin access." : "Please try again.",
        variant: "destructive",
      });
    } else {
      setRoleTarget(null);
      loadAll();
    }
  };

  const handleSuspension = async () => {
    if (!suspendTarget) return;
    const suspending = !suspensions[suspendTarget.id];
    if (suspending && !suspendReason.trim()) return;
    setSavingSuspend(true);
    const { data, error } = await (supabase.rpc as any)("admin_set_suspension", {
      p_user_id: suspendTarget.id,
      p_suspend: suspending,
      p_reason: suspending ? suspendReason.trim() : null,
    });
    setSavingSuspend(false);
    if (error || data?.error) {
      toast({
        title: "Couldn't update suspension",
        description: data?.error === "cannot_suspend_self" ? "You can't suspend yourself." : "Please try again.",
        variant: "destructive",
      });
      return;
    }
    setSuspendTarget(null);
    setSuspendReason("");
    loadAll();
  };

  const openNewTheme = () => {
    const now = new Date();
    const later = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    setParsed(null);
    setBannerFile(null);
    setBannerPreview(null);
    setBoardBannerFile(null);
    setBoardBannerPreview(null);
    setDraft({
      ...emptyDraft,
      start_date: toLocalInput(now.toISOString()),
      end_date: toLocalInput(later.toISOString()),
    });
  };

  const openEditTheme = async (t: GameTheme) => {
    setParsed({ words: t.words || [], skipped: 0, byLength: (t.words || []).reduce((acc, w) => {
      acc[w.length] = (acc[w.length] || 0) + 1; return acc;
    }, {} as Record<number, number>) });
    setBannerFile(null);
    setBannerPreview(null);
    setBoardBannerFile(null);
    setBoardBannerPreview(null);
    if (t.banner_image_path) {
      const { data } = await supabase.storage
        .from("theme-banners")
        .createSignedUrl(t.banner_image_path, 60 * 60);
      setBannerPreview(data?.signedUrl || null);
    }
    if (t.gameboard_banner_path) {
      const { data } = await supabase.storage
        .from("theme-banners")
        .createSignedUrl(t.gameboard_banner_path, 60 * 60);
      setBoardBannerPreview(data?.signedUrl || null);
    }
    setDraft({
      id: t.id,
      title: t.title,
      description: t.description || "",
      banner_headline: t.banner_headline || "",
      banner_image_path: t.banner_image_path || "",
      gameboard_banner_path: t.gameboard_banner_path || "",
      banner_subtext: t.banner_subtext || "",
      badge_label: t.badge_label || "",
      start_date: toLocalInput(t.start_date),
      end_date: toLocalInput(t.end_date),
      is_active: t.is_active,
      words: t.words || [],
    });
  };

  const handleBannerFile = (file: File) => {
    if (file.type !== "image/png" || !file.name.toLowerCase().endsWith(".png")) {
      toast({ title: "Choose a PNG image", description: "Theme banners must be PNG files.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image is too large", description: "Choose a PNG smaller than 5 MB.", variant: "destructive" });
      return;
    }
    if (bannerPreview?.startsWith("blob:")) URL.revokeObjectURL(bannerPreview);
    setBannerFile(file);
    setBannerPreview(URL.createObjectURL(file));
  };

  const clearBanner = () => {
    if (bannerPreview?.startsWith("blob:")) URL.revokeObjectURL(bannerPreview);
    setBannerFile(null);
    setBannerPreview(null);
    setDraft((current) => current ? { ...current, banner_image_path: "" } : current);
    if (bannerFileRef.current) bannerFileRef.current.value = "";
  };

  const handleBoardBannerFile = async (file: File) => {
    if (file.type !== "image/png" || !file.name.toLowerCase().endsWith(".png")) {
      toast({ title: "Choose a PNG image", description: "Game-board banners must be PNG files.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image is too large", description: "Choose a PNG smaller than 5 MB.", variant: "destructive" });
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      if (image.naturalWidth !== 1300 || image.naturalHeight !== 100) {
        toast({ title: "Wrong image size", description: "The game-board banner must be exactly 1300 × 100 pixels.", variant: "destructive" });
        URL.revokeObjectURL(url);
        return;
      }
    } catch {
      toast({ title: "Image couldn't be opened", description: "Choose a valid PNG file.", variant: "destructive" });
      URL.revokeObjectURL(url);
      return;
    }
    if (boardBannerPreview?.startsWith("blob:")) URL.revokeObjectURL(boardBannerPreview);
    setBoardBannerFile(file);
    setBoardBannerPreview(url);
  };

  const clearBoardBanner = () => {
    if (boardBannerPreview?.startsWith("blob:")) URL.revokeObjectURL(boardBannerPreview);
    setBoardBannerFile(null);
    setBoardBannerPreview(null);
    setDraft(current => current ? { ...current, gameboard_banner_path: "" } : current);
    if (boardBannerFileRef.current) boardBannerFileRef.current.value = "";
  };

  const applyWordText = (name: string, text: string) => {
    const result = parseThemeFile(name, text);
    setParsed(result);
    setDraft(d => (d ? { ...d, words: result.words } : d));
    if (result.words.length === 0) {
      toast({ title: "No words found", description: "Check the list has one word per line or a JSON list of words.", variant: "destructive" });
    }
  };

  const handleFile = async (file: File) => applyWordText(file.name, await file.text());

  const [pastedJson, setPastedJson] = useState("");
  const handlePasteApply = () => {
    const text = pastedJson.trim();
    if (!text) return;
    if (text.startsWith("{") || text.startsWith("[")) {
      try { JSON.parse(text); } catch {
        toast({ title: "Invalid JSON", description: "Check the pasted text is valid JSON.", variant: "destructive" });
        return;
      }
    }
    applyWordText("pasted.json", text);
  };

  const downloadTemplate = () => {
    const template = {
      _readme: [
        "Populate the \"words\" array with your theme words and upload this file.",
        "Rules: letters only (A-Z), 2 to 10 characters, no spaces, numbers or punctuation.",
        "Duplicates are removed automatically and words are stored uppercase.",
        "Aim for 60+ words so boards are full and varied.",
      ],
      recommendedMix: {
        "2-3 letters": "at least 10 words - these fill the small gaps between longer words",
        "4 letters": "at least 12 words",
        "5 letters": "at least 15 words - the backbone of the board",
        "6 letters": "at least 12 words",
        "7-8 letters": "around 8 words - the big scoring words",
        "9-10 letters": "around 5 words - rare but exciting finds",
      },
      words: [
        "HERO", "VILLAIN", "CAPE", "MASK", "POWER", "SHIELD", "LASER", "FLIGHT",
        "SIDEKICK", "LAIR", "COMIC", "BATTLE", "RESCUE", "GADGET",
        "MUTANT", "ORIGIN", "SIGNAL", "TRIDENT", "COWL", "ARCHFOE", "TEAM", "DUO",
        "SUPER", "MIGHT", "BRAVE", "QUEST", "ARMOR", "BLAST", "STORM", "TITAN",
      ],
    };
    const blob = new Blob([JSON.stringify(template, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "theme-words-template.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTheme = async () => {
    if (!draft) return;
    const words = draft.words;
    if (!draft.title.trim()) {
      toast({ title: "Add a title", description: "Themes need a name players can see.", variant: "destructive" });
      return;
    }
    if (words.length < 15) {
      toast({ title: "Not enough words", description: "Upload at least 15 usable words to build a board.", variant: "destructive" });
      return;
    }
    setSavingTheme(true);
    const { data: { user } } = await supabase.auth.getUser();
    let bannerImagePath = draft.banner_image_path || null;
    let boardBannerPath = draft.gameboard_banner_path || null;
    let uploadedPath: string | null = null;
    let uploadedBoardPath: string | null = null;

    if (bannerFile && user) {
      uploadedPath = `${user.id}/${crypto.randomUUID()}.png`;
      const { error: uploadError } = await supabase.storage
        .from("theme-banners")
        .upload(uploadedPath, bannerFile, { contentType: "image/png", upsert: false });
      if (uploadError) {
        setSavingTheme(false);
        toast({ title: "Couldn't upload the banner", description: uploadError.message, variant: "destructive" });
        return;
      }
      bannerImagePath = uploadedPath;
    }
    if (boardBannerFile && user) {
      uploadedBoardPath = `${user.id}/${crypto.randomUUID()}.png`;
      const { error: uploadError } = await supabase.storage
        .from("theme-banners")
        .upload(uploadedBoardPath, boardBannerFile, { contentType: "image/png", upsert: false });
      if (uploadError) {
        if (uploadedPath) await supabase.storage.from("theme-banners").remove([uploadedPath]);
        setSavingTheme(false);
        toast({ title: "Couldn't upload the game-board banner", description: uploadError.message, variant: "destructive" });
        return;
      }
      boardBannerPath = uploadedBoardPath;
    }
    const payload = {
      title: draft.title.trim(),
      description: draft.description.trim() || null,
      banner_headline: draft.banner_headline.trim() || null,
      banner_image_path: bannerImagePath,
      gameboard_banner_path: boardBannerPath,
      banner_subtext: draft.banner_subtext.trim() || null,
      badge_label: draft.badge_label.trim() || null,
      words,
      start_date: new Date(draft.start_date).toISOString(),
      end_date: new Date(draft.end_date).toISOString(),
      is_active: draft.is_active,
    };
    const { error } = draft.id
      ? await supabase.from("game_themes").update(payload).eq("id", draft.id)
      : await supabase.from("game_themes").insert({ ...payload, created_by: user?.id });
    setSavingTheme(false);
    if (error) {
      const newPaths = [uploadedPath, uploadedBoardPath].filter((path): path is string => Boolean(path));
      if (newPaths.length) await supabase.storage.from("theme-banners").remove(newPaths);
      toast({ title: "Couldn't save the theme", description: error.message, variant: "destructive" });
      return;
    }
    if (draft.banner_image_path && draft.banner_image_path !== bannerImagePath) {
      await supabase.storage.from("theme-banners").remove([draft.banner_image_path]);
    }
    if (draft.gameboard_banner_path && draft.gameboard_banner_path !== boardBannerPath) {
      await supabase.storage.from("theme-banners").remove([draft.gameboard_banner_path]);
    }
    setDraft(null);
    setParsed(null);
    setBannerFile(null);
    setBannerPreview(null);
    if (boardBannerPreview?.startsWith("blob:")) URL.revokeObjectURL(boardBannerPreview);
    setBoardBannerFile(null);
    setBoardBannerPreview(null);
    loadAll();
  };

  const handleDeleteTheme = async () => {
    if (!deleteTheme) return;
    const { error } = await supabase.from("game_themes").delete().eq("id", deleteTheme.id);
    if (error) {
      toast({ title: "Couldn't delete the theme", description: error.message, variant: "destructive" });
      return;
    }
    const paths = [deleteTheme.banner_image_path, deleteTheme.gameboard_banner_path].filter((path): path is string => Boolean(path));
    if (paths.length) await supabase.storage.from("theme-banners").remove(paths);
    setDeleteTheme(null);
    loadAll();
  };

  if (checking || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin) return null;

  const statusEntries = Object.entries(stats?.by_status || {});
  const typeEntries = Object.entries(stats?.by_type || {});
  const validation = parsed ? validateThemeWords(parsed) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-primary/5 to-accent/5">
      <div className="container mx-auto p-4 space-y-6 max-w-5xl">
        <div className="flex items-center gap-3">
          <Shield className="h-7 w-7 text-primary" />
          <h1 className="text-2xl font-bold">Admin</h1>
          <Button variant="ghost" className="ml-auto" onClick={() => navigate("/dashboard")}>← Back</Button>
        </div>

        <Tabs defaultValue="overview">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="players">Players</TabsTrigger>
            <TabsTrigger value="themes">Themes</TabsTrigger>
          </TabsList>

          {/* ---------------- Overview ---------------- */}
          <TabsContent value="overview" className="space-y-4 mt-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Players", value: stats?.total_players ?? 0, icon: Users },
                { label: "Games", value: stats?.total_games ?? 0, icon: Gamepad2 },
                { label: "Evil mode", value: stats?.evil_games ?? 0, icon: AlertTriangle },
                { label: "Themed", value: stats?.themed_games ?? 0, icon: Sparkles },
              ].map(({ label, value, icon: Icon }) => (
                <Card key={label}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </div>
                    <p className="text-2xl font-bold">{value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">Games by status</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {statusEntries.length === 0 && <p className="text-sm text-muted-foreground">No games yet.</p>}
                  {statusEntries.map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between text-sm">
                      <span className="capitalize">{k}</span>
                      <span className="font-semibold">{v}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Games by type</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {typeEntries.length === 0 && <p className="text-sm text-muted-foreground">No games yet.</p>}
                  {typeEntries.map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between text-sm">
                      <span className="capitalize">{k}</span>
                      <span className="font-semibold">{v}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ---------------- Players ---------------- */}
          <TabsContent value="players" className="space-y-3 mt-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search players..."
                aria-label="Search players"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {players.map((p) => (
              <Card key={p.id}>
                <CardContent className="p-3 flex items-center gap-3">
                  <Avatar className="h-10 w-10 border-2 border-destructive">
                    <AvatarImage src={p.avatar_url || undefined} />
                    <AvatarFallback>{(p.display_name || p.username).charAt(0).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium truncate">{p.display_name || p.username}</p>
                      {p.is_admin && <Badge variant="secondary" className="text-[10px]">Admin</Badge>}
                      {suspensions[p.id] && <Badge variant="destructive" className="text-[10px]">Suspended</Badge>}
                    </div>
                    {suspensions[p.id] && (
                      <p className="text-xs text-destructive truncate">Reason: {suspensions[p.id]}</p>
                    )}
                    <p className="text-xs text-muted-foreground truncate">@{p.username}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.games_played} played · {p.wins}W/{p.losses}L/{p.draws}D · best {p.best_score} · {p.active_games} active
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={p.is_admin ? "outline" : "default"}
                    onClick={() => setRoleTarget(p)}
                    aria-label={p.is_admin ? "Remove admin role" : "Make admin"}
                  >
                    {p.is_admin ? <ShieldOff className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={suspensions[p.id] ? "Unsuspend player" : "Suspend player"}
                    onClick={() => { setSuspendReason(""); setSuspendTarget(p); }}
                  >
                    {suspensions[p.id] ? <CircleCheck className="h-4 w-4" /> : <Ban className="h-4 w-4 text-destructive" />}
                  </Button>
                </CardContent>
              </Card>
            ))}
            {players.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">No players found.</p>}
          </TabsContent>

          {/* ---------------- Themes ---------------- */}
          <TabsContent value="themes" className="space-y-3 mt-4">
            <div className="flex gap-2">
              <Button onClick={openNewTheme} className="flex-1">
                <Plus className="h-4 w-4 mr-2" /> New theme
              </Button>
              <Button onClick={downloadTemplate} variant="outline" className="flex-1">
                <Download className="h-4 w-4 mr-2" /> Download template
              </Button>
            </div>
            {themes.map((t) => {
              const now = Date.now();
              const live = t.is_active && now >= new Date(t.start_date).getTime() && now <= new Date(t.end_date).getTime();
              const upcoming = new Date(t.start_date).getTime() > now;
              return (
                <Card key={t.id}>
                  <CardContent className="p-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium truncate">{t.title}</p>
                        <Badge variant={live ? "default" : "secondary"} className="text-[10px]">
                          {live ? "Live" : upcoming ? "Scheduled" : t.is_active ? "Ended" : "Off"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {(t.words || []).length} words · {new Date(t.start_date).toLocaleDateString()} – {new Date(t.end_date).toLocaleDateString()}
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => openEditTheme(t)} aria-label="Edit theme"><Pencil className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTheme(t)} aria-label="Delete theme"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </CardContent>
                </Card>
              );
            })}
            {themes.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">No themes yet.</p>}
          </TabsContent>
        </Tabs>
      </div>

      {/* Role confirmation */}
      <Dialog open={!!suspendTarget} onOpenChange={(o) => !o && setSuspendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {suspendTarget && suspensions[suspendTarget.id] ? "Unsuspend this player?" : "Suspend this player?"}
            </DialogTitle>
            <DialogDescription>
              {suspendTarget && suspensions[suspendTarget.id]
                ? `${suspendTarget.display_name || suspendTarget.username} will be able to sign in and play again.`
                : `${suspendTarget?.display_name || suspendTarget?.username} will be signed out and can't use the app. Their active games will be resigned and pending invites declined.`}
            </DialogDescription>
          </DialogHeader>
          {suspendTarget && !suspensions[suspendTarget.id] && (
            <div className="space-y-2">
              <Label htmlFor="suspend-reason">Reason (shown to the player)</Label>
              <Textarea
                id="suspend-reason"
                maxLength={500}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="e.g. Repeated abusive chat messages"
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>Cancel</Button>
            <Button
              variant={suspendTarget && suspensions[suspendTarget.id] ? "default" : "destructive"}
              disabled={savingSuspend || (!!suspendTarget && !suspensions[suspendTarget.id] && !suspendReason.trim())}
              onClick={handleSuspension}
            >
              {savingSuspend && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {suspendTarget && suspensions[suspendTarget.id] ? "Unsuspend" : "Suspend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!roleTarget} onOpenChange={(o) => !o && setRoleTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {roleTarget?.is_admin ? "Remove admin access?" : "Make this player an admin?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {roleTarget?.is_admin
                ? `${roleTarget?.display_name || roleTarget?.username} will lose access to this admin area.`
                : `${roleTarget?.display_name || roleTarget?.username} will be able to manage players and themes.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleToggleAdmin} disabled={savingRole}>
              {savingRole ? "Saving..." : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete theme */}
      <AlertDialog open={!!deleteTheme} onOpenChange={(o) => !o && setDeleteTheme(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTheme?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Games already created with this theme keep playing, but it can no longer be promoted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTheme}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Theme editor */}
      <Dialog open={!!draft} onOpenChange={(o) => { if (!o) { setDraft(null); setParsed(null); setBannerFile(null); setBannerPreview(null); if (boardBannerPreview?.startsWith("blob:")) URL.revokeObjectURL(boardBannerPreview); setBoardBannerFile(null); setBoardBannerPreview(null); } }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit theme" : "New theme"}</DialogTitle>
            <DialogDescription>Upload the word list players will be given for this theme.</DialogDescription>
          </DialogHeader>

          {draft && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="theme-title">Title</Label>
                <Input id="theme-title" value={draft.title} placeholder="Super Heroes"
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="theme-desc">Description</Label>
                <Textarea id="theme-desc" rows={2} value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="theme-head">Banner headline</Label>
                  <Input id="theme-head" value={draft.banner_headline} placeholder="Play the Super Hero theme"
                    onChange={(e) => setDraft({ ...draft, banner_headline: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="theme-badge">Badge</Label>
                  <Input id="theme-badge" value={draft.badge_label}
                    onChange={(e) => setDraft({ ...draft, badge_label: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="theme-sub">Banner subtext</Label>
                <Input id="theme-sub" value={draft.banner_subtext} placeholder="Every word is a hero, villain or gadget"
                  onChange={(e) => setDraft({ ...draft, banner_subtext: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Banner image (PNG)</Label>
                <input
                  ref={bannerFileRef}
                  type="file"
                  accept="image/png,.png"
                  className="hidden"
                  onChange={(e) => { const file = e.target.files?.[0]; if (file) handleBannerFile(file); }}
                />
                {bannerPreview ? (
                  <div className="relative overflow-hidden rounded-lg border bg-muted aspect-[3/1]">
                    <img src={bannerPreview} alt="Theme banner preview" className="h-full w-full object-cover" />
                    <Button
                      type="button"
                      size="icon"
                      variant="destructive"
                      className="absolute right-2 top-2 h-8 w-8"
                      onClick={clearBanner}
                      aria-label="Remove banner image"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="outline" className="w-full" onClick={() => bannerFileRef.current?.click()}>
                    <ImagePlus className="mr-2 h-4 w-4" /> Add PNG banner
                  </Button>
                )}
                {bannerPreview && (
                  <Button type="button" variant="outline" className="w-full" onClick={() => bannerFileRef.current?.click()}>
                    <ImagePlus className="mr-2 h-4 w-4" /> Replace image
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">Use a wide image, ideally 1200 × 400 pixels. Maximum 5 MB.</p>
              </div>
              <div className="space-y-2">
                <Label>Game-board banner (PNG)</Label>
                <input
                  ref={boardBannerFileRef}
                  type="file"
                  accept="image/png,.png"
                  className="hidden"
                  onChange={(e) => { const file = e.target.files?.[0]; if (file) void handleBoardBannerFile(file); e.target.value = ""; }}
                />
                {boardBannerPreview ? (
                  <div className="relative overflow-hidden border bg-muted aspect-[13/1]">
                    <img src={boardBannerPreview} alt="Game-board banner preview" className="h-full w-full object-contain" />
                    <Button type="button" size="icon" variant="destructive" className="absolute right-1 top-1 h-6 w-6" onClick={clearBoardBanner} aria-label="Remove game-board banner">
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="outline" className="w-full" onClick={() => boardBannerFileRef.current?.click()}>
                    <ImagePlus className="mr-2 h-4 w-4" /> Add game-board PNG
                  </Button>
                )}
                {boardBannerPreview && (
                  <Button type="button" variant="outline" className="w-full" onClick={() => boardBannerFileRef.current?.click()}>
                    <ImagePlus className="mr-2 h-4 w-4" /> Replace image
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">Exactly 1300 × 100 pixels. Maximum 5 MB. Shown instead of the text strip in themed games.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="theme-start">Starts</Label>
                  <Input id="theme-start" type="datetime-local" value={draft.start_date}
                    onChange={(e) => setDraft({ ...draft, start_date: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="theme-end">Ends</Label>
                  <Input id="theme-end" type="datetime-local" value={draft.end_date}
                    onChange={(e) => setDraft({ ...draft, end_date: e.target.value })} />
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg border bg-muted">
                <Label htmlFor="theme-active" className="flex-1 cursor-pointer">Promote to players</Label>
                <Switch id="theme-active" checked={draft.is_active}
                  onCheckedChange={(v) => setDraft({ ...draft, is_active: v })} />
              </div>

              <div className="space-y-2">
                <Label>Word list (CSV or JSON)</Label>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.json,.txt,text/csv,application/json,text/plain"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                />
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => fileRef.current?.click()}>
                    <Upload className="h-4 w-4 mr-2" /> Choose file
                  </Button>
                  <Button variant="outline" className="flex-1" onClick={downloadTemplate}>
                    <Download className="h-4 w-4 mr-2" /> Download template
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  The template is a JSON file with example words and the recommended spread of word lengths for a good board mix.
                </p>
                <Label htmlFor="theme-paste" className="pt-2 block">Or paste JSON</Label>
                <Textarea id="theme-paste" rows={4} value={pastedJson}
                  placeholder='{ "words": ["HERO", "CAPE", "MASK"] }'
                  className="font-mono text-xs"
                  onChange={(e) => setPastedJson(e.target.value)} />
                <Button variant="outline" className="w-full" disabled={!pastedJson.trim()} onClick={handlePasteApply}>
                  Use pasted words
                </Button>
                {parsed && (
                  <div className="text-xs space-y-1 p-3 rounded-lg border bg-muted">
                    <p className="font-medium text-foreground">{parsed.words.length} usable words</p>
                    {parsed.skipped > 0 && <p className="text-muted-foreground">{parsed.skipped} entries skipped (too long, too short or not letters).</p>}
                    <p className="text-muted-foreground">
                      {Object.keys(parsed.byLength).sort((a, b) => Number(a) - Number(b))
                        .map(len => `${len}-letter: ${parsed.byLength[Number(len)]}`).join(" · ")}
                    </p>
                    {validation?.warnings.map((w) => (
                      <p key={w} className="text-destructive">{w}</p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => { setDraft(null); setParsed(null); setBannerFile(null); setBannerPreview(null); if (boardBannerPreview?.startsWith("blob:")) URL.revokeObjectURL(boardBannerPreview); setBoardBannerFile(null); setBoardBannerPreview(null); }}>Cancel</Button>
            <Button onClick={handleSaveTheme} disabled={savingTheme}>
              {savingTheme ? "Saving..." : "Save theme"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Admin;
