import { createRoot } from "react-dom/client";
import { native } from "@/mobile/platform";
import App from "./App.tsx";
import "./index.css";

if (!native && import.meta.env.MODE !== "mobile") void import("./pwa");

createRoot(document.getElementById("root")!).render(<App />);
