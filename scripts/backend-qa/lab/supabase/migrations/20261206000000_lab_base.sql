-- Laboratorio QA de AlertaVereda · esquema ficticio.
--
-- Este esquema NO representa el backend de AlertaVereda ni se corresponde con
-- sus tablas reales. Existe únicamente para validar herramientas (pgTAP,
-- DB Lint) y patrones de prueba (restricciones y RLS) en un entorno aislado.
-- Los datos que se usen en las pruebas son sintéticos y desechables.

create table public.lab_notas (
  id uuid primary key default gen_random_uuid(),
  propietario uuid not null,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 80),
  cuerpo text not null default '',
  creado_en timestamptz not null default now()
);

comment on table public.lab_notas is
  'Tabla ficticia del laboratorio QA. Nunca contiene datos de personas reales.';

-- Un propietario no puede repetir título (sin distinguir mayúsculas).
create unique index lab_notas_titulo_por_propietario
  on public.lab_notas (propietario, lower(btrim(titulo)));

alter table public.lab_notas enable row level security;

-- anon no accede a la tabla; authenticated trabaja solo sobre sus filas.
revoke all on public.lab_notas from anon;
grant select, insert, update, delete on public.lab_notas to authenticated;

create policy lab_notas_select_propias
  on public.lab_notas
  for select
  to authenticated
  using (propietario = (select auth.uid()));

create policy lab_notas_insert_propias
  on public.lab_notas
  for insert
  to authenticated
  with check (propietario = (select auth.uid()));

create policy lab_notas_update_propias
  on public.lab_notas
  for update
  to authenticated
  using (propietario = (select auth.uid()))
  with check (propietario = (select auth.uid()));

create policy lab_notas_delete_propias
  on public.lab_notas
  for delete
  to authenticated
  using (propietario = (select auth.uid()));

-- Función PL/pgSQL ficticia: insumo del control negativo de DB Lint.
create function public.lab_normalizar_titulo(p_titulo text)
returns text
language plpgsql
immutable
as $$
begin
  if p_titulo is null then
    raise exception 'el título no puede ser nulo';
  end if;
  return initcap(btrim(regexp_replace(p_titulo, '\s+', ' ', 'g')));
end;
$$;

comment on function public.lab_normalizar_titulo(text) is
  'Utilidad ficticia del laboratorio para ejercitar el lint de PL/pgSQL.';
