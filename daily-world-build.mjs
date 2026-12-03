import { createClient } from "@supabase/supabase-js";

const personas = new Set(["spark", "care", "craft", "vision"]);

function database() {
  const env = globalThis.Netlify?.env;
  const url = env?.get?.("SUPABASE_URL") || process.env.SUPABASE_URL;
  const key = env?.get?.("SUPABASE_SECRET_KEY") || process.env.SUPABASE_SECRET_KEY
    || env?.get?.("SUPABASE_SERVICE_ROLE_KEY") || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server environment variables are missing.");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export default async () => {
  const db = database();
  const day = new Date().toISOString().slice(0, 10);
  const players = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.from("world_players")
      .select("room,id,persona")
      .order("room", { ascending: true })
      .order("id", { ascending: true })
      .range(start, start + 999);
    if (error) throw error;
    players.push(...(data || []).filter((player) => personas.has(player.persona)));
    if (!data || data.length < 1000) break;
  }

  let builtToday = 0;
  for (let start = 0; start < players.length; start += 100) {
    const batch = players.slice(start, start + 100);
    const homes = batch.filter((player) => player.persona === "spark").map((player) => ({
      room: player.room,
      player_id: player.id,
      persona: "spark",
    }));
    const contributions = batch.filter((player) => player.persona !== "spark").map((player) => ({
      room: player.room,
      player_id: player.id,
      persona: player.persona,
      day,
      source: "daily-world-build",
    }));

    if (homes.length) {
      const { error } = await db.from("world_homes")
        .upsert(homes, { onConflict: "room,player_id", ignoreDuplicates: true });
      if (error) throw error;
    }
    if (contributions.length) {
      const { data, error } = await db.from("world_contributions")
        .upsert(contributions, { onConflict: "room,player_id,day", ignoreDuplicates: true })
        .select("player_id");
      if (error) throw error;
      builtToday += data?.length || 0;
    }
  }

  console.log(`Pixelvale Supabase daily build ${day}: ${builtToday} daily actions across ${players.length} avatars.`);
};

export const config = {
  schedule: "5 0 * * *",
};
