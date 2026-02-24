// Temporary utility to generate a VAPID key pair
function uint8ArrayToBase64Url(arr: Uint8Array): string {
  let binary = "";
  for (const b of arr) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

Deno.serve(async (req) => {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );

  const publicKeyRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", keyPair.publicKey)
  );

  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);

  return new Response(JSON.stringify({
    publicKey: uint8ArrayToBase64Url(publicKeyRaw),
    privateKey: privateKeyJwk.d,
    publicKeyLength: publicKeyRaw.length,
  }), {
    headers: { "Content-Type": "application/json" },
  });
});
