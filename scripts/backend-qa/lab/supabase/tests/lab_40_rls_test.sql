-- Laboratorio QA · políticas RLS con identidades ficticias.
--
-- Todas las consultas se ejecutan con `set local role authenticated` y un
-- `request.jwt.claims` ficticio, que es exactamente lo que hace PostgREST al
-- recibir un token. El rol propietario de la tabla es `postgres`, distinto de
-- `authenticated`, así que las políticas se aplican de verdad: ninguna prueba
-- depende de privilegios de superusuario, del propietario ni de `row_security`.
--
-- Usuarios ficticios:
--   A = 00000000-0000-0000-0000-0000000000a1
--   B = 00000000-0000-0000-0000-0000000000b2

begin;

select plan(20);

delete from public.lab_notas;

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la suite empieza sin datos residuales'
);

-- Datos iniciales insertados como propietario (omiten RLS a propósito, solo
-- para preparar el escenario; ninguna comprobación posterior depende de eso).
insert into public.lab_notas (propietario, titulo, cuerpo) values
  ('00000000-0000-0000-0000-0000000000a1', 'Nota de A', 'cuerpo de A'),
  ('00000000-0000-0000-0000-0000000000b2', 'Nota de B', 'cuerpo de B');

-- ------------------------------ usuario A -----------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  current_user::text,
  'authenticated',
  'las pruebas se ejecutan con el rol authenticated, no como propietario'
);

select is(
  auth.uid(),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'auth.uid() devuelve la identidad ficticia de A'
);

select results_eq(
  $$ select titulo from public.lab_notas order by titulo $$,
  $$ values ('Nota de A') $$,
  'A solo ve sus propias filas'
);

select is(
  (select count(*)::int from public.lab_notas),
  1,
  'A ve exactamente una fila'
);

select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', 'Nueva de A') $$,
  'A puede insertar una fila propia'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000b2', 'Intruso') $$,
  '42501', null,
  'A no puede insertar una fila a nombre de B'
);

select lives_ok(
  $$ update public.lab_notas set cuerpo = 'editado por A'
      where titulo = 'Nota de A' $$,
  'A puede actualizar su propia fila'
);

select is(
  (select cuerpo from public.lab_notas where titulo = 'Nota de A'),
  'editado por A',
  'la actualización propia se guarda'
);

with cambiadas as (
  update public.lab_notas set cuerpo = 'intento sobre B'
   where titulo = 'Nota de B'
  returning 1
)
select is(
  (select count(*)::int from cambiadas),
  0,
  'A no puede actualizar la fila de B (no la ve)'
);

select throws_ok(
  $$ update public.lab_notas
        set propietario = '00000000-0000-0000-0000-0000000000b2'
      where titulo = 'Nueva de A' $$,
  '42501', null,
  'A no puede ceder su fila a B: la política WITH CHECK lo impide'
);

with borradas as (
  delete from public.lab_notas where titulo = 'Nota de B' returning 1
)
select is(
  (select count(*)::int from borradas),
  0,
  'A no puede borrar la fila de B'
);

select lives_ok(
  $$ delete from public.lab_notas where titulo = 'Nueva de A' $$,
  'A puede borrar su propia fila'
);

select lives_ok(
  $$ set local row_security = off $$,
  'desactivar row_security como authenticated es posible como ajuste'
);

select throws_ok(
  $$ select count(*) from public.lab_notas $$,
  '42501', null,
  'con row_security desactivado la consulta falla: las políticas no se pueden eludir'
);

set local row_security = on;

-- ------------------------------ usuario B -----------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select results_eq(
  $$ select titulo from public.lab_notas order by titulo $$,
  $$ values ('Nota de B') $$,
  'B solo ve la suya, no la de A'
);

reset role;

-- ------------------------------ usuario anónimo -----------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$ select count(*) from public.lab_notas $$,
  '42501', null,
  'anon no puede leer la tabla'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', 'Anónimo') $$,
  '42501', null,
  'anon no puede insertar'
);

reset role;

-- ------------------------------ control final -------------------------------
select is(
  (select count(*)::int from public.lab_notas),
  2,
  'el propietario sigue viendo las dos filas originales'
);

select is(
  (select count(*)::int from public.lab_notas
    where propietario = '00000000-0000-0000-0000-0000000000b2' and cuerpo = 'cuerpo de B'),
  1,
  'la fila de B conserva su contenido original'
);

select * from finish();

rollback;
