import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/klipy";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const KLIPY_API_KEY = Deno.env.get("KLIPY_API_KEY");
    if (!LOVABLE_API_KEY || !KLIPY_API_KEY) {
      return new Response(JSON.stringify({ error: "GIF service is not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Require an authenticated caller so this is not an open proxy
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const query = typeof body.query === "string" ? body.query.slice(0, 100).trim() : "";
    const page = Number.isFinite(body.page) ? Math.min(Math.max(1, Number(body.page)), 20) : 1;

    const params = new URLSearchParams({
      customer_id: userData.user.id,
      page: String(page),
      per_page: "24",
    });
    if (query) params.set("q", query);

    const endpoint = query ? "search" : "trending";
    const response = await fetch(`${GATEWAY_URL}/gifs/${endpoint}?${params}`, {
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": KLIPY_API_KEY,
      },
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`KLIPY request failed [${response.status}]: ${errorBody}`);
      return new Response(
        JSON.stringify({ error: "GIF search failed", status: response.status, details: errorBody }),
        { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await response.json();
    if (!data.result) {
      console.error("KLIPY error body:", JSON.stringify(data));
      return new Response(JSON.stringify({ error: "GIF search failed", details: data }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const items = (data.data?.data ?? []).map((item: Record<string, any>) => {
      const file = item.file ?? {};
      const pick = (size: string) => file?.[size]?.gif?.url ?? file?.[size]?.webp?.url ?? null;
      return {
        id: String(item.id ?? item.slug ?? crypto.randomUUID()),
        title: item.title ?? "",
        preview: pick("sm") ?? pick("xs") ?? pick("md") ?? pick("hd"),
        url: pick("md") ?? pick("sm") ?? pick("xs") ?? pick("hd"),
      };
    }).filter((i: { url: string | null }) => !!i.url);

    return new Response(JSON.stringify({ items, hasNext: !!data.data?.has_next }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("klipy-search error:", error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
