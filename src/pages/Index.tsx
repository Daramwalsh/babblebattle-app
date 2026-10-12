import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Menu, X, Play, Users, ChevronRight, Zap, Trophy, HelpCircle, LogIn, Image as ImageIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import logo from "@/assets/babble-battle-logo.png";

const Tile = ({ letter, className }: { letter: string; className: string }) => (
  <span className={`inline-flex h-9 w-9 items-center justify-center rounded-md border-2 font-bold text-lg text-foreground ${className}`}>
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
      icon: <Trophy className="h-10 w-10 text-yellow-400 drop-shadow-[0_0_10px_hsl(48_96%_53%/0.6)]" />,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-4 pb-10">
        <header className="flex items-center justify-between py-4">
          <img src={logo} alt="BabbleBattle" className="h-8" />
          <div className="flex items-center gap-4">
            <Link to={authLink} className="text-muted-foreground hover:text-foreground">Log In</Link>
            <button aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="text-foreground">
              {menuOpen ? <X className="h-7 w-7" /> : <Menu className="h-7 w-7" />}
            </button>
          </div>
        </header>
        {menuOpen && (
          <nav className="mb-4 rounded-xl border border-border bg-card p-2 flex flex-col">
            <Link to="/how-to-play" className="px-3 py-2 rounded-md hover:bg-muted">How to Play</Link>
            <Link to={authLink} className="px-3 py-2 rounded-md hover:bg-muted">Log In / Sign Up</Link>
          </nav>
        )}

        <section className="text-center mt-2">
          <h1 className="font-black tracking-tight leading-none text-4xl sm:text-5xl">
            <span className="text-foreground">Crack the word.</span>
            <br />
            <span className="text-primary">Steal the points.</span>
          </h1>
          <p className="mt-4 text-muted-foreground text-lg leading-snug">
            A head-to-head word game where every guess reveals clues, but only one player claims the full word.
          </p>
        </section>

        {/* Board showcase — image to be supplied */}
        <div className="mt-6 rounded-2xl border-2 border-primary shadow-[0_0_30px_hsl(var(--primary)/0.5)] bg-card aspect-[2/1] flex flex-col items-center justify-center text-muted-foreground gap-2">
          <ImageIcon className="h-8 w-8" />
          <span className="text-sm">Board image coming soon</span>
        </div>

        <Link to={authLink} className="mt-6 flex items-center justify-center gap-3 rounded-2xl bg-primary py-4 text-2xl font-bold text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.45)] hover:bg-primary/90">
          <Play className="h-7 w-7 fill-current" /> Play Now
        </Link>
        <Link to={authLink} className="mt-3 flex items-center justify-between rounded-2xl border border-border bg-card px-5 py-4 text-foreground hover:bg-muted">
          <span className="flex items-center gap-3 font-semibold"><Users className="h-5 w-5" /> Challenge a Friend or Play Solo</span>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </Link>

        <div className="mt-4 flex items-center gap-3 rounded-xl border border-primary/30 px-4 py-3 text-sm">
          <Zap className="h-5 w-5 text-primary fill-current shrink-0" />
          <span className="h-5 w-px bg-border" />
          <p className="text-foreground">Every clue helps you. <span className="text-primary font-semibold">Every clue helps your rival.</span></p>
        </div>

        <section className="mt-8">
          <h2 className="text-3xl font-black text-foreground mb-2">How It Works</h2>
          <ol>
            {steps.map((s, i) => (
              <li key={s.title} className="flex items-center gap-4 py-4 border-b border-border last:border-0">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-primary text-primary text-xl">{i + 1}</span>
                <div className="w-28 shrink-0 flex justify-center">{s.icon}</div>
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
