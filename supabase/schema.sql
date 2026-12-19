-- Cesta — schema do Supabase
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase (uma vez).
-- Sem login: quem tem o código de 6 caracteres acessa a lista.
-- As tabelas ficam fechadas (RLS sem políticas); o app só usa as funções abaixo,
-- que exigem o código. Assim ninguém consegue listar ou varrer as listas.

create table if not exists public.lists (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  name       text not null default 'Nova lista' check (char_length(name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.items (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid not null references public.lists(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  qty        integer not null default 1 check (qty between 0 and 999),
  price      numeric(10,2) check (price is null or price >= 0),
  done       boolean not null default false,
  position   integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists items_list_position on public.items (list_id, position);

alter table public.lists enable row level security;
alter table public.items enable row level security;
revoke all on public.lists, public.items from anon, authenticated;

-- Código aleatório sem caracteres que se confundem (sem I, L, O, 0, 1)
create or replace function public._gen_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from lists where code = c);
  end loop;
  return c;
end $$;

create or replace function public._list_id(p_code text) returns uuid
language sql stable set search_path = public as $$
  select id from lists where code = upper(trim(p_code))
$$;

create or replace function public._item_json(i public.items) returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', i.id, 'name', i.name, 'qty', i.qty, 'price', i.price,
                            'done', i.done, 'position', i.position)
$$;

-- Cria a lista e devolve o código
create or replace function public.create_list(p_name text, p_items jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_code text;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A lista precisa de pelo menos um item';
  end if;
  if jsonb_array_length(p_items) > 300 then
    raise exception 'Máximo de 300 itens por lista';
  end if;
  v_code := _gen_code();
  insert into lists (code, name)
  values (v_code, coalesce(nullif(left(trim(p_name), 80), ''), 'Nova lista'))
  returning id into v_id;
  insert into items (list_id, name, qty, position)
  select v_id, left(trim(e->>'name'), 120),
         greatest(0, least(999, coalesce((e->>'qty')::int, 1))), (o - 1)::int
  from jsonb_array_elements(p_items) with ordinality as t(e, o)
  where coalesce(trim(e->>'name'), '') <> '';
  return v_code;
end $$;

-- Lê a lista pelo código (null se não existir)
create or replace function public.get_list(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', l.code, 'name', l.name, 'updated_at', l.updated_at,
    'items', coalesce((select jsonb_agg(_item_json(i) order by i.position, i.name)
                       from items i where i.list_id = l.id), '[]'::jsonb))
  from lists l where l.code = upper(trim(p_code))
$$;

create or replace function public.add_item(p_code text, p_name text, p_qty integer default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_list uuid; v_item items;
begin
  v_list := _list_id(p_code);
  if v_list is null then raise exception 'Lista não encontrada'; end if;
  if (select count(*) from items where list_id = v_list) >= 300 then
    raise exception 'Máximo de 300 itens por lista';
  end if;
  insert into items (list_id, name, qty, position)
  values (v_list, left(coalesce(nullif(trim(p_name), ''), 'Item avulso'), 120),
          greatest(0, least(999, coalesce(p_qty, 1))),
          coalesce((select max(position) + 1 from items where list_id = v_list), 0))
  returning * into v_item;
  update lists set updated_at = now() where id = v_list;
  return _item_json(v_item);
end $$;

-- p_patch aceita: name, qty, price (null apaga), done
create or replace function public.update_item(p_code text, p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_list uuid; v_item items;
begin
  v_list := _list_id(p_code);
  if v_list is null then raise exception 'Lista não encontrada'; end if;
  update items set
    name  = case when p_patch ? 'name' then left(coalesce(nullif(trim(p_patch->>'name'), ''), name), 120) else name end,
    qty   = case when p_patch ? 'qty' then greatest(0, least(999, (p_patch->>'qty')::int)) else qty end,
    price = case when p_patch ? 'price' then (p_patch->>'price')::numeric(10,2) else price end,
    done  = case when p_patch ? 'done' then (p_patch->>'done')::boolean else done end,
    updated_at = now()
  where id = p_id and list_id = v_list
  returning * into v_item;
  if v_item.id is null then raise exception 'Item não encontrado'; end if;
  update lists set updated_at = now() where id = v_list;
  return _item_json(v_item);
end $$;

create or replace function public.delete_item(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_list uuid;
begin
  v_list := _list_id(p_code);
  if v_list is null then raise exception 'Lista não encontrada'; end if;
  delete from items where id = p_id and list_id = v_list;
  update lists set updated_at = now() where id = v_list;
end $$;

-- Só as funções públicas ficam abertas para o app
revoke execute on function public._gen_code(), public._list_id(text), public._item_json(public.items) from public, anon, authenticated;
grant execute on function public.create_list(text, jsonb), public.get_list(text),
  public.add_item(text, text, integer), public.update_item(text, uuid, jsonb),
  public.delete_item(text, uuid) to anon, authenticated;
