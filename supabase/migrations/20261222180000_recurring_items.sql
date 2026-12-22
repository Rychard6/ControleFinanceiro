-- Planejamento mensal de receitas, despesas recorrentes e reserva de emergência.
create table public.recurring_items (
    id uuid primary key default gen_random_uuid(),
    series_id uuid not null default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    kind text not null check (kind in ('income', 'expense', 'emergency_fund')),
    description text not null,
    amount_cents bigint not null check (amount_cents > 0),
    category_id uuid references public.categories(id) on delete restrict,
    due_day smallint not null check (due_day between 1 and 31),
    starts_on date not null check (extract(day from starts_on) = 1),
    duration_months integer check (
        duration_months is null or duration_months between 1 and 1200
    ),
    ends_on date check (
        ends_on is null
        or (extract(day from ends_on) = 1 and ends_on >= starts_on)
    ),
    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint recurring_items_description_not_blank
        check (length(trim(description)) > 0),
    constraint recurring_items_category_matches_kind
        check (
            (kind = 'emergency_fund' and category_id is null)
            or (kind in ('income', 'expense') and category_id is not null)
        )
);

create index recurring_items_household_idx
on public.recurring_items(household_id, starts_on);

create index recurring_items_series_idx
on public.recurring_items(series_id, starts_on);

create trigger recurring_items_updated_at
before update on public.recurring_items
for each row
execute function public.set_updated_at();

alter table public.recurring_items enable row level security;

revoke all on public.recurring_items from public, anon, authenticated;
grant select on public.recurring_items to authenticated;

create policy "recurring_items_select_member"
on public.recurring_items
for select
to authenticated
using ((select public.is_household_member(household_id)));

create or replace function public.save_recurring_item(
    p_household_id uuid,
    p_item_id uuid,
    p_effective_month date,
    p_kind text,
    p_description text,
    p_amount_cents bigint,
    p_category_id uuid,
    p_due_day smallint,
    p_duration_months integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_timezone text;
    v_current_month date;
    v_item public.recurring_items%rowtype;
    v_last_month date;
    v_duration_end date;
    v_previous_month date;
    v_new_item_id uuid;
begin
    v_user_id := auth.uid();
    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    select h.timezone
    into v_timezone
    from public.households h
    where h.id = p_household_id
      and public.is_household_member(h.id);

    if not found then
        raise exception 'Ambiente não encontrado ou sem permissão';
    end if;

    v_current_month := date_trunc(
        'month',
        now() at time zone v_timezone
    )::date;

    if p_effective_month is null
       or extract(day from p_effective_month) <> 1
       or p_effective_month < v_current_month then
        raise exception 'A alteração deve começar neste mês ou em um mês futuro';
    end if;

    if p_kind is null
       or p_kind not in ('income', 'expense', 'emergency_fund')
       or p_amount_cents is null
       or p_amount_cents <= 0
       or p_due_day is null
       or p_due_day not between 1 and 31
       or (p_duration_months is not null and p_duration_months not between 1 and 1200)
       or length(trim(coalesce(p_description, ''))) = 0 then
        raise exception 'Dados inválidos para o item recorrente';
    end if;

    if p_kind = 'emergency_fund' then
        if p_category_id is not null then
            raise exception 'A reserva de emergência não usa categoria';
        end if;
    elsif p_category_id is null or not exists (
        select 1
        from public.categories c
        where c.id = p_category_id
          and c.household_id = p_household_id
          and c.type = p_kind
    ) then
        raise exception 'Selecione uma categoria válida para este tipo de item';
    end if;

    if p_item_id is null then
        if not public.has_household_permission(p_household_id, 'create_transactions') then
            raise exception 'Você não tem permissão para criar itens recorrentes';
        end if;

        insert into public.recurring_items (
            household_id,
            kind,
            description,
            amount_cents,
            category_id,
            due_day,
            starts_on,
            duration_months,
            created_by
        )
        values (
            p_household_id,
            p_kind,
            trim(p_description),
            p_amount_cents,
            p_category_id,
            p_due_day,
            p_effective_month,
            p_duration_months,
            v_user_id
        )
        returning id into v_new_item_id;

        return v_new_item_id;
    end if;

    if not public.has_household_permission(p_household_id, 'edit_transactions') then
        raise exception 'Você não tem permissão para editar itens recorrentes';
    end if;

    select *
    into v_item
    from public.recurring_items ri
    where ri.id = p_item_id
      and ri.household_id = p_household_id
    for update;

    if not found then
        raise exception 'Item recorrente não encontrado';
    end if;

    v_last_month := v_item.ends_on;
    if v_item.duration_months is not null then
        v_duration_end := (
            v_item.starts_on
            + make_interval(months => v_item.duration_months - 1)
        )::date;
        if v_last_month is null or v_duration_end < v_last_month then
            v_last_month := v_duration_end;
        end if;
    end if;

    if p_effective_month < v_item.starts_on
       or (v_last_month is not null and p_effective_month > v_last_month) then
        raise exception 'O mês escolhido não pertence ao período deste item';
    end if;

    v_previous_month := (p_effective_month - interval '1 month')::date;

    update public.recurring_items ri
    set ends_on = case
        when ri.ends_on is null or ri.ends_on > v_previous_month
            then v_previous_month
        else ri.ends_on
    end
    where ri.series_id = v_item.series_id
      and ri.starts_on < p_effective_month
      and (ri.ends_on is null or ri.ends_on >= p_effective_month);

    delete from public.recurring_items ri
    where ri.series_id = v_item.series_id
      and ri.starts_on >= p_effective_month;

    insert into public.recurring_items (
        series_id,
        household_id,
        kind,
        description,
        amount_cents,
        category_id,
        due_day,
        starts_on,
        duration_months,
        created_by
    )
    values (
        v_item.series_id,
        p_household_id,
        p_kind,
        trim(p_description),
        p_amount_cents,
        p_category_id,
        p_due_day,
        p_effective_month,
        p_duration_months,
        v_user_id
    )
    returning id into v_new_item_id;

    return v_new_item_id;
end;
$$;

create or replace function public.stop_recurring_item(
    p_item_id uuid,
    p_effective_month date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_item public.recurring_items%rowtype;
    v_timezone text;
    v_current_month date;
    v_last_month date;
    v_duration_end date;
    v_previous_month date;
begin
    if auth.uid() is null then
        raise exception 'Autenticação necessária';
    end if;

    select *
    into v_item
    from public.recurring_items ri
    where ri.id = p_item_id
    for update;

    if not found or not public.has_household_permission(v_item.household_id, 'edit_transactions') then
        raise exception 'Item recorrente não encontrado ou sem permissão';
    end if;

    select h.timezone
    into v_timezone
    from public.households h
    where h.id = v_item.household_id;

    v_current_month := date_trunc(
        'month',
        now() at time zone v_timezone
    )::date;

    if p_effective_month is null
       or extract(day from p_effective_month) <> 1
       or p_effective_month < v_current_month then
        raise exception 'O encerramento deve começar neste mês ou em um mês futuro';
    end if;

    v_last_month := v_item.ends_on;
    if v_item.duration_months is not null then
        v_duration_end := (
            v_item.starts_on
            + make_interval(months => v_item.duration_months - 1)
        )::date;
        if v_last_month is null or v_duration_end < v_last_month then
            v_last_month := v_duration_end;
        end if;
    end if;

    if v_last_month is not null and p_effective_month > v_last_month then
        raise exception 'O mês escolhido está fora do período deste item';
    end if;

    v_previous_month := (p_effective_month - interval '1 month')::date;

    update public.recurring_items ri
    set ends_on = case
        when ri.ends_on is null or ri.ends_on > v_previous_month
            then v_previous_month
        else ri.ends_on
    end
    where ri.series_id = v_item.series_id
      and ri.starts_on < p_effective_month
      and (ri.ends_on is null or ri.ends_on >= p_effective_month);

    delete from public.recurring_items ri
    where ri.series_id = v_item.series_id
      and ri.starts_on >= p_effective_month;
end;
$$;

revoke all on function public.save_recurring_item(
    uuid, uuid, date, text, text, bigint, uuid, smallint, integer
) from public, anon;
revoke all on function public.stop_recurring_item(uuid, date) from public, anon;

grant execute on function public.save_recurring_item(
    uuid, uuid, date, text, text, bigint, uuid, smallint, integer
) to authenticated;
grant execute on function public.stop_recurring_item(uuid, date) to authenticated;
