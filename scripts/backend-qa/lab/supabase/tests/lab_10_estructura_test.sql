-- Laboratorio QA · estructura del esquema ficticio.
--
-- Comprueba la forma de la tabla (columnas, tipos, nulabilidad, valores por
-- defecto, clave primaria e índice único), las políticas RLS y los privilegios
-- por rol. No valida comportamiento: eso está en las suites siguientes.
--
-- Todo ocurre dentro de una transacción que termina en rollback.

begin;

select plan(22);

-- 0. Independencia: ninguna suite anterior debe dejar datos -------------------
-- Limpieza dentro de la transacción: el volumen puede conservar filas de
-- pruebas manuales anteriores y esta suite no debe depender de ellas. El
-- rollback final las devuelve tal como estaban.
delete from public.lab_notas;

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la suite empieza sin datos residuales'
);

-- 1. Columnas ----------------------------------------------------------------
select columns_are(
  'public',
  'lab_notas',
  array['id', 'propietario', 'titulo', 'cuerpo', 'creado_en'],
  'las columnas son las esperadas'
);

select col_type_is('public', 'lab_notas', 'id', 'uuid', 'id es uuid');
select col_type_is('public', 'lab_notas', 'propietario', 'uuid', 'propietario es uuid');
select col_type_is('public', 'lab_notas', 'titulo', 'text', 'titulo es text');
select col_type_is('public', 'lab_notas', 'cuerpo', 'text', 'cuerpo es text');
select col_type_is('public', 'lab_notas', 'creado_en', 'timestamp with time zone', 'creado_en es timestamptz');

select col_not_null('public', 'lab_notas', 'id', 'id es obligatorio');
select col_not_null('public', 'lab_notas', 'propietario', 'propietario es obligatorio');
select col_not_null('public', 'lab_notas', 'titulo', 'titulo es obligatorio');
select col_not_null('public', 'lab_notas', 'cuerpo', 'cuerpo es obligatorio (con valor por defecto)');
select col_not_null('public', 'lab_notas', 'creado_en', 'creado_en es obligatorio');

-- 2. Valores por defecto ------------------------------------------------------
select is(
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'lab_notas' and column_name = 'cuerpo'),
  $q$''::text$q$,
  'cuerpo tiene valor por defecto vacío'
);

select is(
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'lab_notas' and column_name = 'creado_en'),
  'now()',
  'creado_en se rellena con now()'
);

-- 3. Claves y restricciones ---------------------------------------------------
select has_pk('public', 'lab_notas', 'la tabla tiene clave primaria');

select ok(
  exists (
    select 1 from pg_indexes
     where schemaname = 'public' and tablename = 'lab_notas'
       and indexname = 'lab_notas_titulo_por_propietario'
       and indexdef like 'CREATE UNIQUE INDEX%lower(btrim(titulo))%'
  ),
  'existe el índice único por propietario y título normalizado'
);

-- 4. Políticas RLS ------------------------------------------------------------
select is(
  (select relrowsecurity from pg_class where oid = 'public.lab_notas'::regclass),
  true,
  'row level security está activo'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'lab_notas'),
  4,
  'hay exactamente cuatro políticas'
);

select is(
  (select array_agg(cmd::text order by cmd::text) from pg_policies
    where schemaname = 'public' and tablename = 'lab_notas'),
  array['DELETE', 'INSERT', 'SELECT', 'UPDATE'],
  'las políticas cubren SELECT, INSERT, UPDATE y DELETE'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'lab_notas'
      and roles = array['authenticated']::name[]),
  4,
  'las cuatro políticas aplican solo a authenticated'
);

-- 5. Privilegios --------------------------------------------------------------
select ok(
  not has_table_privilege('anon', 'public.lab_notas', 'SELECT'),
  'anon no tiene SELECT'
);

select ok(
  has_table_privilege('authenticated', 'public.lab_notas', 'INSERT')
    and has_table_privilege('authenticated', 'public.lab_notas', 'SELECT')
    and has_table_privilege('authenticated', 'public.lab_notas', 'UPDATE')
    and has_table_privilege('authenticated', 'public.lab_notas', 'DELETE'),
  'authenticated tiene los cuatro privilegios'
);

select * from finish();

rollback;
