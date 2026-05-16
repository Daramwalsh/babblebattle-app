// Imports the CSW21 dictionary into public.dictionary.
// Fetches the gzipped TSV from the deployed app, decompresses, and bulk-inserts in batches.
// Idempotent via upsert on the `word` primary key.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOURCE_URL =
  Deno.env.get("DICTIONARY_SOURCE_URL") ??
  "https://babblebattle.lovable.app/dictionaries/csw21.tsv.gz";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = new URL(req.url);
    const sourceUrl = url.searchParams.get("url") ?? SOURCE_URL;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    console.log("[import-dictionary] fetching", sourceUrl);
    const res = await fetch(sourceUrl);
    if (!res.ok || !res.body) throw new Error(`fetch failed: ${res.status}`);

    // Read raw bytes, detect gzip magic (1f 8b). Some hosts auto-decode .gz
    // and return plain text — handle both transparently.
    const buf = new Uint8Array(await res.arrayBuffer());
    let text: string;
    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      const ds = new DecompressionStream("gzip");
      const stream = new Blob([buf]).stream().pipeThrough(ds);
      text = await new Response(stream).text();
    } else {
      text = new TextDecoder().decode(buf);
    }

    const lines = text.split("\n");
    console.log("[import-dictionary] lines", lines.length);

    const BATCH = 1000;
    let total = 0;
    let batch: { word: string; meaning: string }[] = [];

    const flush = async () => {
      if (batch.length === 0) return;
      const { error } = await supabase.from("dictionary").upsert(batch, { onConflict: "word" });
      if (error) throw error;
      total += batch.length;
      batch = [];
    };

    for (const line of lines) {
      if (!line) continue;
      const tab = line.indexOf("\t");
      if (tab < 0) continue;
      const word = line.slice(0, tab);
      const meaning = line.slice(tab + 1);
      if (!word || !meaning) continue;
      batch.push({ word, meaning });
      if (batch.length >= BATCH) await flush();
    }
    await flush();

    console.log("[import-dictionary] done", total);
    return new Response(JSON.stringify({ imported: total }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[import-dictionary] error", e);
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
