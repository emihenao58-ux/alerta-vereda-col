-- Laboratorio QA de AlertaVereda · prueba mínima con pgTAP.
--
-- Valida, sobre el esquema FICTICIO del laboratorio (no sobre el backend real):
-- existencia de la tabla, RLS activo, políticas exclusivas para authenticated,
-- anon sin privilegios, restricciones CHECK/UNIQUE y aislamiento entre usuarios.
-- Todos los datos son sintéticos y se descartan con rollback.

begin;

select plan(11);

-- 1-2. Existencia y RLS -------------------------------------------------------
select has_table('public', 'lab_notas', 'existe la tabla ficticia lab_notas');

select is(
  (select relrowsecurity from pg_class where oid = 'public.lab_notas'::regclass),
  true,
  'row level security está activo'
);

-- 3-4. Políticas --------------------------------------------------------------
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'lab_notas'),
  4,
  'hay exactamente cuatro políticas'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'lab_notas'
      and roles = array['authenticated']::name[]),
  4,
  'las cuatro políticas aplican solo a authenticated'
);

-- 5-6. Privilegios por rol ----------------------------------------------------
select ok(
  not has_table_privilege('anon', 'public.lab_notas', 'SELECT'),
  'anon no tiene SELECT sobre la tabla'
);

select ok(
  has_table_privilege('authenticated', 'public.lab_notas', 'INSERT'),
  'authenticated puede insertar'
);

-- 7-8. Restricciones CHECK ----------------------------------------------------
select throws_ok(
  $sql$ insert into public.lab_notas (propietario, titulo)
        values ('00000000-0000-0000-0000-000000000001', '   ') $sql$,
  '23514',
  null,
  'rechaza un título en blanco'
);

select throws_ok(
  $sql$ insert into public.lab_notas (propietario, titulo)
        values ('00000000-0000-0000-0000-000000000001', repeat('x', 81)) $sql$,
  '23514',
  null,
  'rechaza un título de más de 80 caracteres'
);

-- 9. Índice único insensible a mayúsculas ------------------------------------
insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-000000000001', 'Nota Uno');

select throws_ok(
  $sql$ insert into public.lab_notas (propietario, titulo)
        values ('00000000-0000-0000-0000-000000000001', '  nota uno ') $sql$,
  '23505',
  null,
  'rechaza títulos duplicados sin distinguir mayúsculas ni espacios'
);

-- 10. Función ficticia (insumo del lint) -------------------------------------
select is(
  public.lab_normalizar_titulo('  hola   mundo '),
  'Hola Mundo',
  'lab_normalizar_titulo compacta espacios y capitaliza'
);

-- 11. Aislamiento entre usuarios ---------------------------------------------
insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-00000000000a', 'De A');

insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-00000000000b', 'De B');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $sql$ select titulo from public.lab_notas order by titulo $sql$,
  $sql$ values ('De A') $sql$,
  'el usuario A solo ve sus propias filas'
);

reset role;

select * from finish();

rollback;
