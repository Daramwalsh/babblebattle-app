import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Menu, X, Play, Users, ChevronRight, Zap, Trophy, HelpCircle, LogIn } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import logo from "@/assets/babble-battle-logo.png";
import boardImage from "@/assets/homeimage.webp.asset.json";

const Tile = ({ letter, className }: { letter: string; className: string }) => (
  <span className={`inline-flex h-8 w-8 items-center justify-center rounded-md border-2 font-bold text-base text-foreground ${className}`}>
    {letter}
  </span>
);

const Index = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invite = searchParams.get("invite");
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const authLink = invite ? `/auth?invite=${invite}` : "/auth";
  useEscapeKey(() => setMenuOpen(false), menuOpen);

  useEffect(() => {
    if (invite) {
      localStorage.setItem("babble_invite_token", invite);
      navigate(`/auth?invite=${invite}`, { replace: true });
      return;
    }
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) navigate("/dashboard", { replace: true });
      else setReady(true);
    });
  }, [navigate, invite]);

  if (!ready) return null;

  const steps = [
    {
      title: "Choose a word",
      text: "Pick any unsolved or partly solved word on the board.",
      icon: (
        <div className="flex gap-1">
          <Tile letter="A" className="bg-green-600 border-green-400" />
          <Tile letter="B" className="bg-orange-500 border-orange-300" />
          <Tile letter="C" className="bg-muted border-muted-foreground/40" />
        </div>
      ),
    },
    {
      title: "Reveal clues",
      text: "Correct letters score points and uncover hints.",
      icon: <Tile letter="A" className="bg-green-600 border-green-400 shadow-[0_0_16px_hsl(48_96%_53%/0.7)]" />,
    },
    {
      title: "Claim the word",
      text: "Solve the full word to win its complete Scrabble-style score.",
      icon: <Trophy className="h-9 w-9 text-yellow-400 drop-shadow-[0_0_10px_hsl(48_96%_53%/0.6)]" />,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-6 pb-10 sm:px-8">
        <header className="flex items-center justify-between py-4">
          <img src={logo} alt="BabbleBattle" className="h-7" />
          <div className="flex items-center gap-4">
            <Link to={authLink} className="text-muted-foreground hover:text-foreground">Log In</Link>
            <button aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="text-foreground">
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </header>

        {menuOpen && (
          <>
            <div aria-hidden="true" className="fixed inset-0 z-[99] bg-black/50" onClick={() => setMenuOpen(false)} />
            <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-y-0 right-0 w-3/4 z-[100] bg-background flex flex-col animate-in slide-in-from-right duration-200">
              {/* Logo + Close */}
              <div className="flex items-center justify-between p-4">
                <img src={logo} alt="BabbleBattle" className="h-10" />
                <button aria-label="Close menu" onClick={() => setMenuOpen(false)} className="text-white hover:text-white/80 h-10 w-10 flex items-center justify-center">
                  <X className="h-6 w-6" />
                </button>
              </div>

              {/* Menu items */}
              <div className="flex flex-col items-center gap-4 px-8 pt-2">
                <Link
                  to="/how-to-play"
                  className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-border text-foreground text-lg font-medium transition-colors hover:bg-accent"
                >
                  <HelpCircle className="h-6 w-6 text-primary" />
                  How to Play
                </Link>
                <Link
                  to={authLink}
                  className="w-full max-w-xs flex items-center gap-4 px-6 py-4 rounded-xl bg-card border border-border text-foreground text-lg font-medium transition-colors hover:bg-accent"
                >
                  <LogIn className="h-6 w-6 text-primary" />
                  Log In / Sign Up
                </Link>
              </div>
            </div>
          </>
        )}

        <section className="text-center mt-2">
          <h1 className="font-black tracking-tight leading-none text-3xl sm:text-4xl">
            <span className="text-foreground">Crack the word.</span>
            <br />
            <span className="text-primary">Steal the points.</span>
          </h1>
          <p className="mt-3 text-muted-foreground text-base leading-snug">
            A head-to-head word game where every guess reveals clues, but only one player claims the full word.
          </p>
        </section>

        {/* Board showcase */}
        <div className="mt-5 overflow-hidden rounded-2xl border-2 border-primary shadow-[0_0_30px_hsl(var(--primary)/0.5)] bg-card">
          <img
            src={boardImage.url}
            alt="Word board with solved words glowing in green, orange and grey tiles"
            width={1211}
            height={600}
            className="block h-auto w-full object-cover"
          />
        </div>

        <Link to={authLink} className="mt-5 flex items-center justify-center gap-3 rounded-2xl bg-primary py-3.5 text-xl font-bold text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.45)] hover:bg-primary/90">
          <Play className="h-6 w-6 fill-current" /> Play Now
        </Link>
        <Link to={authLink} className="mt-3 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5 text-foreground hover:bg-muted">
          <span className="flex items-center gap-3 text-sm font-semibold"><Users className="h-5 w-5 shrink-0" /> Challenge a Friend or Play Solo</span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>

        <div className="mt-4 flex items-center gap-3 rounded-xl border border-primary/30 px-3.5 py-2.5 text-sm">
          <Zap className="h-4 w-4 text-primary fill-current shrink-0" />
          <span className="h-4 w-px bg-border shrink-0" />
          <p className="text-foreground">Every clue helps you. <span className="text-primary font-semibold">Every clue helps your rival.</span></p>
        </div>

        <section className="mt-8">
          <h2 className="text-2xl font-black text-foreground mb-2">How It Works</h2>
          <ol>
            {steps.map((s, i) => (
              <li key={s.title} className="flex items-center gap-3 py-3.5 border-b border-border last:border-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-primary text-primary text-lg">{i + 1}</span>
                <div className="w-24 shrink-0 flex justify-center">{s.icon}</div>
                <div>
                  <h3 className="font-bold text-foreground">{s.title}</h3>
                  <p className="text-sm text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link to="/how-to-play" className="mt-4 inline-flex items-center gap-1 text-primary font-semibold">
            Read the full rules <ChevronRight className="h-4 w-4" />
          </Link>
        </section>
      </div>
    </div>
  );
};

export default Index;
