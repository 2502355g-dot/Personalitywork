create table if not exists public.world_players (
  room text not null,
  id text not null,
  name text not null check (char_length(name) between 1 and 18),
  persona text not null check (persona in ('spark', 'craft', 'care', 'vision')),
  avatar jsonb not null default '{}'::jsonb,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room, id)
);

create table if not exists public.world_homes (
  room text not null,
  player_id text not null,
  persona text not null default 'spark' check (persona = 'spark'),
  built_at timestamptz not null default now(),
  primary key (room, player_id),
  foreign key (room, player_id)
    references public.world_players (room, id) on delete cascade
);

create table if not exists public.world_contributions (
  room text not null,
  player_id text not null,
  persona text not null check (persona in ('care', 'craft', 'vision')),
  day date not null,
  source text not null default 'avatar-upload',
  created_at timestamptz not null default now(),
  primary key (room, player_id, day),
  foreign key (room, player_id)
    references public.world_players (room, id) on delete cascade
);

create index if not exists world_players_room_joined_idx
  on public.world_players (room, joined_at);
create index if not exists world_contributions_room_persona_idx
  on public.world_contributions (room, persona);

alter table public.world_players enable row level security;
alter table public.world_homes enable row level security;
alter table public.world_contributions enable row level security;

revoke all on public.world_players, public.world_homes, public.world_contributions
  from anon, authenticated;
grant all on public.world_players, public.world_homes, public.world_contributions
  to service_role;
