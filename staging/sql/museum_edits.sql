-- "Suggest an edit": people suggest fixes to a museum entry; staff approve them in the editor's Review.
-- Applied to the STAGING database on 2026-12-16. Apply to the live database when the new editor goes live.
create table public.museum_edits (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  museum_type text not null check (museum_type in ('decks','trucks','wheels','obstacles','misc')),
  museum_id bigint not null,
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object' and length(changes::text) < 4000),
  note text check (note is null or length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index museum_edits_pending on public.museum_edits (status, created_at);
alter table public.museum_edits enable row level security;
create policy "Users suggest" on public.museum_edits for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');
create policy "Suggesters see their own" on public.museum_edits for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Staff see suggestions" on public.museum_edits for select to authenticated
  using ((select private.is_staff()));
create policy "Staff review suggestions" on public.museum_edits for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Staff delete suggestions" on public.museum_edits for delete to authenticated
  using ((select private.is_staff()));
