import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import HowToPlayContent from "@/components/HowToPlayContent";
import { Button } from "@/components/ui/button";
import logo from "@/assets/babble-battle-logo.png";

const HowToPlay = () => (
  <div className="min-h-screen bg-background flex flex-col items-center p-4 gap-6">
    <header className="w-full max-w-md flex items-center justify-between">
      <Link to="/"><img src={logo} alt="BabbleBattle home" className="h-9" /></Link>
      <Link to="/" className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
        <ArrowLeft className="h-4 w-4" /> Home
      </Link>
    </header>
    <div className="w-full max-w-md">
      <h1 className="text-2xl font-bold text-foreground mb-4">How to Play</h1>
      <HowToPlayContent />
    </div>
    <Button asChild size="lg" className="w-full max-w-md">
      <Link to="/auth">Play Now</Link>
    </Button>
  </div>
);

export default HowToPlay;
