import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface GifItem {
  id: string;
  title: string;
  preview: string;
  url: string;
}

interface GifPickerProps {
  onSelect: (url: string) => void;
  onClose: () => void;
  initialQuery?: string;
}

const GifPicker = ({ onSelect, onClose, initialQuery }: GifPickerProps) => {
  const [query, setQuery] = useState(initialQuery ?? "");
  const [items, setItems] = useState<GifItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const load = useCallback(async (q: string) => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    const { data, error } = await supabase.functions.invoke("klipy-search", {
      body: { query: q },
    });
    if (id !== reqId.current) return;
    if (error) {
      console.error("[GifPicker] search failed", error);
      setError("Couldn't load GIFs. Try again.");
      setItems([]);
    } else {
      setItems((data?.items ?? []) as GifItem[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(query.trim()), query.trim() ? 350 : 0);
    return () => clearTimeout(t);
  }, [query, load]);

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-card">
      <div className="shrink-0 flex items-center gap-2 border-b border-border px-3 py-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Search GIFs"
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Search GIFs..."
            className="w-full rounded-full bg-secondary py-2 pl-9 pr-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <button
          onClick={onClose}
          aria-label="Close GIF picker"
          className="p-2 text-muted-foreground transition-colors hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-2">
        {loading && (
          <div className="flex h-full items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
        {!loading && error && (
          <div className="flex h-full items-center justify-center py-12 text-sm text-muted-foreground">{error}</div>
        )}
        {!loading && !error && items.length === 0 && (
          <div className="flex h-full items-center justify-center py-12 text-sm text-muted-foreground">
            No GIFs found.
          </div>
        )}
        {!loading && !error && items.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {items.map((gif) => (
              <button
                key={gif.id}
                onClick={() => onSelect(gif.url)}
                className="overflow-hidden rounded-lg bg-secondary ring-primary/60 transition-transform active:scale-95 focus:outline-none focus:ring-2"
              >
                <img
                  src={gif.preview || gif.url}
                  alt={gif.title || "GIF"}
                  loading="lazy"
                  className="h-28 w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default GifPicker;
