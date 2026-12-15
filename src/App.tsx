import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import HowToPlay from "./pages/HowToPlay";
import Dashboard from "./pages/Dashboard";
import NewGame from "./pages/NewGame";
import Game from "./pages/Game";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import NotFound from "./pages/NotFound";
import PwaInstallPrompt from "./components/PwaInstallPrompt";
import PushNotificationSync from "./components/PushNotificationSync";
import AppBadgeSync from "./components/AppBadgeSync";
import { NativeShell } from "@/mobile/NativeShell";
import { native } from "@/mobile/platform";
import NotificationNavigation from "./components/NotificationNavigation";
import SuspensionGuard from "./components/SuspensionGuard";


const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider defaultTheme="dark" forcedTheme="dark" attribute="class">
      <TooltipProvider>
        <Sonner />
        <Toaster />
        <PwaInstallPrompt />
        <PushNotificationSync />
        <AppBadgeSync />


        <BrowserRouter>
          {native && <NativeShell />}
          <NotificationNavigation />
          <SuspensionGuard />
          <main id="main-content">
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/login" element={<Auth />} />
            <Route path="/how-to-play" element={<HowToPlay />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/new-game" element={<NewGame />} />
            <Route path="/game/:gameId" element={<Game />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/profile/:profileId" element={<Profile />} />
           <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </main>
        </BrowserRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
