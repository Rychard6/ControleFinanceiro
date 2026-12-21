-- =====================================================
-- Fundação: perfis, ambiente do casal, membros, convites e RLS
-- =====================================================

-- 1. EXTENSÕES
create extension if not exists pgcrypto with schema extensions;

-- 2. FUNÇÃO GENÉRICA DE AUDITORIA (updated_at)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

-- 3. PERFIS
create table public.profiles (
    id uuid primary key references auth.users(id)
        on delete cascade,
    display_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint profiles_display_name_not_blank
        check (display_name is null or length(trim(display_name)) > 0)
);

create trigger profiles_updated_at
before update on public.profiles
for each row
execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, display_name)
    values (
        new.id,
        nullif(
            trim(
                coalesce(
                    new.raw_user_meta_data ->> 'name',
                    split_part(coalesce(new.email, ''), '@', 1)
                )
            ),
            ''
        )
    )
    on conflict (id) do nothing;

    return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

-- 4. AMBIENTES FINANCEIROS
create table public.households (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    currency char(3) not null default 'BRL',
    timezone text not null default 'America/Sao_Paulo',
    created_by uuid not null references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint households_name_not_empty
        check (length(trim(name)) > 0),
    constraint households_currency_iso
        check (currency ~ '^[A-Z]{3}$'),
    constraint households_timezone_not_empty
        check (length(trim(timezone)) > 0)
);

create trigger households_updated_at
before update on public.households
for each row
execute function public.set_updated_at();

-- 5. MEMBROS DO AMBIENTE
create table public.household_members (
    household_id uuid not null
        references public.households(id) on delete cascade,
    user_id uuid not null
        references public.profiles(id) on delete cascade,
    role text not null default 'admin'
        check (role in ('admin', 'member')),
    joined_at timestamptz not null default now(),
    primary key (household_id, user_id),
    constraint household_members_single_household_per_user
        unique (user_id)
);

-- 6. CONVITES
create table public.household_invites (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null
        references public.households(id) on delete cascade,
    invited_email text not null,
    token_hash bytea not null unique,
    created_by uuid not null references public.profiles(id),
    expires_at timestamptz not null
        default (now() + interval '7 days'),
    accepted_at timestamptz,
    revoked_at timestamptz,
    revoked_by uuid references public.profiles(id),
    created_at timestamptz not null default now(),
    constraint household_invites_email_normalized
        check (
            invited_email = lower(trim(invited_email))
            and invited_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
        ),
    constraint household_invites_single_terminal_state
        check (not (accepted_at is not null and revoked_at is not null))
);

create index household_invites_household_id_idx
on public.household_invites(household_id);

create unique index household_invites_one_active_per_email_idx
on public.household_invites(household_id, invited_email)
where accepted_at is null and revoked_at is null;

-- 7. FUNÇÕES AUXILIARES DE AUTORIZAÇÃO (RLS)
create or replace function public.is_household_member(
    p_household_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.household_members hm
        where hm.household_id = p_household_id
          and hm.user_id = (select auth.uid())
    );
$$;

create or replace function public.is_household_admin(
    p_household_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.household_members hm
        where hm.household_id = p_household_id
          and hm.user_id = (select auth.uid())
          and hm.role = 'admin'
    );
$$;

create or replace function public.shares_household_with(
    p_other_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.household_members hm1
        join public.household_members hm2
          on hm1.household_id = hm2.household_id
        where hm1.user_id = (select auth.uid())
          and hm2.user_id = p_other_user_id
    );
$$;

-- 8. RPC: CRIAÇÃO DO AMBIENTE
create or replace function public.create_household(
    p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_household_id uuid;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    if length(trim(coalesce(p_name, ''))) = 0 then
        raise exception 'Nome inválido';
    end if;

    if exists (
        select 1
        from public.household_members hm
        where hm.user_id = v_user_id
    ) then
        raise exception 'Usuário já possui ambiente financeiro';
    end if;

    insert into public.households (name, created_by)
    values (trim(p_name), v_user_id)
    returning id into v_household_id;

    insert into public.household_members (household_id, user_id, role)
    values (v_household_id, v_user_id, 'admin');

    return v_household_id;
end;
$$;

-- 9. RPC: CRIAÇÃO DE CONVITE
create or replace function public.create_household_invite(
    p_household_id uuid,
    p_email text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_caller_email text;
    v_normalized_email text;
    v_token text;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    if not public.is_household_admin(p_household_id) then
        raise exception 'Permissão administrativa necessária';
    end if;

    v_normalized_email := lower(trim(coalesce(p_email, '')));

    if v_normalized_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'E-mail inválido';
    end if;

    v_caller_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

    if v_caller_email <> '' and v_normalized_email = v_caller_email then
        raise exception 'Não é possível convidar o próprio e-mail';
    end if;

    perform 1
    from public.households h
    where h.id = p_household_id
    for update;

    if (
        select count(*)
        from public.household_members hm
        where hm.household_id = p_household_id
    ) >= 2 then
        raise exception 'Ambiente já possui dois participantes';
    end if;

    update public.household_invites hi
    set revoked_at = now(),
        revoked_by = v_user_id
    where hi.household_id = p_household_id
      and hi.invited_email = v_normalized_email
      and hi.accepted_at is null
      and hi.revoked_at is null
      and hi.expires_at <= now();

    if exists (
        select 1
        from public.household_invites hi
        where hi.household_id = p_household_id
          and hi.invited_email = v_normalized_email
          and hi.accepted_at is null
          and hi.revoked_at is null
          and hi.expires_at > now()
    ) then
        raise exception 'Já existe um convite ativo para este e-mail';
    end if;

    v_token := encode(extensions.gen_random_bytes(32), 'hex');

    insert into public.household_invites (
        household_id,
        invited_email,
        token_hash,
        created_by
    )
    values (
        p_household_id,
        v_normalized_email,
        extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'),
        v_user_id
    );

    return v_token;
end;
$$;

-- 10. RPC: REVOGAÇÃO DE CONVITE
create or replace function public.revoke_household_invite(
    p_invite_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_household_id uuid;
    v_invite public.household_invites%rowtype;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    select hi.household_id
    into v_household_id
    from public.household_invites hi
    where hi.id = p_invite_id;

    if not found or not public.is_household_admin(v_household_id) then
        raise exception 'Convite não encontrado ou sem permissão';
    end if;

    perform 1
    from public.households h
    where h.id = v_household_id
    for update;

    select *
    into v_invite
    from public.household_invites hi
    where hi.id = p_invite_id
    for update;

    if v_invite.accepted_at is not null then
        raise exception 'Convite já foi aceito e não pode ser revogado';
    end if;

    if v_invite.revoked_at is not null then
        raise exception 'Convite já foi revogado';
    end if;

    update public.household_invites
    set revoked_at = now(),
        revoked_by = v_user_id
    where id = v_invite.id;
end;
$$;

-- 11. RPC: ACEITAÇÃO DE CONVITE
create or replace function public.accept_household_invite(
    p_token text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_email text;
    v_token_hash bytea;
    v_household_id uuid;
    v_invite public.household_invites%rowtype;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

    if v_email = '' then
        raise exception 'E-mail não encontrado';
    end if;

    v_token_hash := extensions.digest(
        convert_to(coalesce(p_token, ''), 'UTF8'),
        'sha256'
    );

    select hi.household_id
    into v_household_id
    from public.household_invites hi
    where hi.token_hash = v_token_hash;

    if not found then
        raise exception 'Convite inválido ou expirado';
    end if;

    perform 1
    from public.households h
    where h.id = v_household_id
    for update;

    select *
    into v_invite
    from public.household_invites hi
    where hi.token_hash = v_token_hash
      and hi.accepted_at is null
      and hi.revoked_at is null
      and hi.expires_at > now()
      and hi.invited_email = v_email
    for update;

    if not found then
        raise exception 'Convite inválido ou expirado';
    end if;

    if (
        select count(*)
        from public.household_members hm
        where hm.household_id = v_invite.household_id
    ) >= 2 then
        raise exception 'Ambiente já possui dois participantes';
    end if;

    if exists (
        select 1
        from public.household_members hm
        where hm.user_id = v_user_id
    ) then
        raise exception 'Usuário já possui ambiente financeiro';
    end if;

    insert into public.household_members (household_id, user_id, role)
    values (v_invite.household_id, v_user_id, 'admin');

    update public.household_invites
    set accepted_at = now()
    where id = v_invite.id;

    update public.household_invites
    set revoked_at = now(),
        revoked_by = v_user_id
    where household_id = v_invite.household_id
      and id <> v_invite.id
      and accepted_at is null
      and revoked_at is null;

    return v_invite.household_id;
end;
$$;

-- 12. ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

-- 13. PERMISSÕES DE TABELAS E COLUNAS
revoke all on public.profiles from public, anon, authenticated;
revoke all on public.households from public, anon, authenticated;
revoke all on public.household_members from public, anon, authenticated;
revoke all on public.household_invites from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select on public.households to authenticated;
grant update (name, currency, timezone) on public.households to authenticated;

grant select on public.household_members to authenticated;

grant select (
    id,
    household_id,
    invited_email,
    created_by,
    expires_at,
    accepted_at,
    revoked_at,
    revoked_by,
    created_at
) on public.household_invites to authenticated;

-- 14. POLÍTICAS RLS
create policy "profiles_select_self_or_household"
on public.profiles
for select
to authenticated
using (
    id = (select auth.uid())
    or (select public.shares_household_with(id))
);

create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "households_select_members"
on public.households
for select
to authenticated
using (
    (select public.is_household_member(id))
);

create policy "households_update_admins"
on public.households
for update
to authenticated
using (
    (select public.is_household_admin(id))
)
with check (
    (select public.is_household_admin(id))
);

create policy "members_select_same_household"
on public.household_members
for select
to authenticated
using (
    (select public.is_household_member(household_id))
);

create policy "invites_select_admins"
on public.household_invites
for select
to authenticated
using (
    (select public.is_household_admin(household_id))
);

-- 15. PERMISSÕES DAS FUNÇÕES
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.is_household_admin(uuid) from public, anon;
revoke all on function public.shares_household_with(uuid) from public, anon;
revoke all on function public.create_household(text) from public, anon;
revoke all on function public.create_household_invite(uuid, text) from public, anon;
revoke all on function public.revoke_household_invite(uuid) from public, anon;
revoke all on function public.accept_household_invite(text) from public, anon;

grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_admin(uuid) to authenticated;
grant execute on function public.shares_household_with(uuid) to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_household_invite(uuid, text) to authenticated;
grant execute on function public.revoke_household_invite(uuid) to authenticated;
grant execute on function public.accept_household_invite(text) to authenticated;