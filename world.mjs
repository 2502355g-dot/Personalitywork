import { createClient } from "@supabase/supabase-js";

const roomPattern = /^[a-z0-9-]{1,32}$/i;
const idPattern = /^[a-z0-9-]{8,80}$/i;
const personas = new Set(["spark", "craft", "care", "vision"]);
const enums = {
  hair: new Set(["crop", "curls", "long", "locs"]),
  topwear: new Set(["blazer", "tee", "sweater", "jacket", "hoodie"]),
  bottomwear: new Set(["longskirt", "shortskirt", "shorts", "jeans"]),
  accessory: new Set(["none", "glasses", "headphones", "headband", "pin"]),
};
const colorKeys = ["skin", "hairColor", "topColor", "bottomColor", "accentColor"];
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

let client;
function database() {
  if (client) return client;
  const env = globalThis.Netlify?.env;
  const url = env?.get?.("SUPABASE_URL") || process.env.SUPABASE_URL;
  const key = env?.get?.("SUPABASE_SECRET_KEY") || process.env.SUPABASE_SECRET_KEY
    || env?.get?.("SUPABASE_SERVICE_ROLE_KEY") || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server environment variables are missing.");
  client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return client;
}

function validatePlayer(input) {
  if (!input || typeof input !== "object") return null;
  const id = String(input.id || "");
  const persona = String(input.persona || "");
  if (!idPattern.test(id) || !personas.has(persona)) return null;
  const avatarInput = input.avatar && typeof input.avatar === "object" ? input.avatar : {};
  const avatar = { name: String(input.name || "PLAYER").trim().slice(0, 18) || "PLAYER" };
  for (const [key, allowed] of Object.entries(enums)) {
    if (allowed.has(avatarInput[key])) avatar[key] = avatarInput[key];
  }
  for (const key of colorKeys) {
    if (/^#[0-9a-f]{6}$/i.test(String(avatarInput[key] || ""))) avatar[key] = avatarInput[key];
  }
  return { id, name: avatar.name, persona, avatar };
}

async function readRoster(db, room) {
  const roster = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.from("world_players")
      .select("id,name,persona,avatar,joined_at,last_seen")
      .eq("room", room)
      .order("joined_at", { ascending: true })
      .order("id", { ascending: true })
      .range(start, start + 999);
    if (error) throw error;
    roster.push(...(data || []).map((player) => ({
      id: player.id,
      name: player.name,
      persona: player.persona,
      avatar: player.avatar,
      joinedAt: new Date(player.joined_at).getTime(),
      lastSeen: new Date(player.last_seen).getTime(),
    })));
    if (!data || data.length < 1000) return roster;
  }
}

export default async (request) => {
  const url = new URL(request.url);
  const room = url.searchParams.get("room") || "pixelvale";
  if (!roomPattern.test(room)) return json({ error: "Invalid world room." }, 400);

  try {
    const db = database();
    if (request.method === "GET") {
      const [roster, homes, gardens, paths, discoveries] = await Promise.all([
        readRoster(db, room),
        db.from("world_homes").select("player_id", { count: "exact", head: true }).eq("room", room),
        db.from("world_contributions").select("player_id", { count: "exact", head: true }).eq("room", room).eq("persona", "care"),
        db.from("world_contributions").select("player_id", { count: "exact", head: true }).eq("room", room).eq("persona", "craft"),
        db.from("world_contributions").select("player_id", { count: "exact", head: true }).eq("room", room).eq("persona", "vision"),
      ]);
      for (const result of [homes, gardens, paths, discoveries]) if (result.error) throw result.error;
      const stats = {
        spark: homes.count || 0,
        care: gardens.count || 0,
        craft: paths.count || 0,
        vision: discoveries.count || 0,
      };
      stats.total = stats.spark + stats.care + stats.craft + stats.vision;
      stats.phase = stats.total >= 40 ? "city" : stats.total >= 12 ? "town" : stats.total ? "village" : "grassland";
      return json({ room, roster, stats, serverTime: Date.now() });
    }

    if (request.method === "POST") {
      const body = await request.json().catch(() => null);
      const player = validatePlayer(body?.player);
      if (!player) return json({ error: "Player data is invalid." }, 400);
      const now = new Date().toISOString();
      const { data: previous, error: previousError } = await db.from("world_players")
        .select("joined_at")
        .eq("room", room)
        .eq("id", player.id)
        .maybeSingle();
      if (previousError) throw previousError;
      const { error: saveError } = await db.from("world_players").upsert({
        room,
        ...player,
        joined_at: previous?.joined_at || now,
        last_seen: now,
      }, { onConflict: "room,id" });
      if (saveError) throw saveError;

      let contributed = false;
      if (body?.contribute === true) {
        const day = now.slice(0, 10);
        const isHome = player.persona === "spark";
        const table = isHome ? "world_homes" : "world_contributions";
        const values = isHome
          ? { room, player_id: player.id, persona: "spark", built_at: now }
          : { room, player_id: player.id, persona: player.persona, day, source: "avatar-upload", created_at: now };
        const onConflict = isHome ? "room,player_id" : "room,player_id,day";
        const { data, error } = await db.from(table)
          .upsert(values, { onConflict, ignoreDuplicates: true })
          .select("player_id");
        if (error) throw error;
        contributed = Boolean(data?.length);
      }
      return json({ ok: true, player, contributed, serverTime: Date.now() });
    }

    return json({ error: "Method not allowed." }, 405);
  } catch (error) {
    console.error("Pixelvale Supabase request failed", error);
    return json({ error: "World storage is temporarily unavailable." }, 503);
  }
};
