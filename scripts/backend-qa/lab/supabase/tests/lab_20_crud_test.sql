-- Laboratorio QA · inserción, lectura, actualización y eliminación.
--
-- Se ejecuta como propietario de la tabla (el rol de pg_prove) porque aquí lo
-- que se prueba son las restricciones de PostgreSQL, no RLS. Las pruebas de
-- políticas están en lab_40_rls_test.sql y se ejecutan con el rol authenticated.

begin;

select plan(24);

delete from public.lab_notas;

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la suite empieza sin datos residuales'
);

-- 1. Inserción y valores por defecto -----------------------------------------
insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-0000000000a1', 'Primera nota');

select is(
  (select count(*)::int from public.lab_notas),
  1,
  'la inserción crea una fila'
);

select ok(
  (select id is not null from public.lab_notas where titulo = 'Primera nota'),
  'id se genera automáticamente'
);

select is(
  (select cuerpo from public.lab_notas where titulo = 'Primera nota'),
  '',
  'cuerpo toma su valor por defecto'
);

select ok(
  (select creado_en is not null from public.lab_notas where titulo = 'Primera nota'),
  'creado_en se rellena automáticamente'
);

-- 2. Lectura ------------------------------------------------------------------
select is(
  (select titulo from public.lab_notas where propietario = '00000000-0000-0000-0000-0000000000a1'),
  'Primera nota',
  'la lectura devuelve el título insertado'
);

select is_empty(
  $$ select 1 from public.lab_notas where titulo = 'No existe' $$,
  'la lectura de una fila inexistente no devuelve nada'
);

-- 3. Actualización ------------------------------------------------------------
update public.lab_notas
   set titulo = 'Primera nota editada', cuerpo = 'texto ficticio'
 where titulo = 'Primera nota';

select is(
  (select titulo || '|' || cuerpo from public.lab_notas where titulo = 'Primera nota editada'),
  'Primera nota editada|texto ficticio',
  'la actualización cambia los campos indicados'
);

-- 4. Eliminación --------------------------------------------------------------
delete from public.lab_notas where titulo = 'Primera nota editada';

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la eliminación borra la fila'
);

-- 5. Campos obligatorios ------------------------------------------------------
select throws_ok(
  $$ insert into public.lab_notas (titulo) values ('sin propietario') $$,
  '23502', null,
  'rechaza una fila sin propietario'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario) values ('00000000-0000-0000-0000-0000000000a1') $$,
  '23502', null,
  'rechaza una fila sin título'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo, cuerpo)
     values ('00000000-0000-0000-0000-0000000000a1', 'cuerpo nulo', null) $$,
  '23502', null,
  'rechaza un cuerpo nulo explícito'
);

-- 6. Restricción CHECK del título ---------------------------------------------
select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', 'x') $$,
  'acepta un título de un carácter'
);

select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', repeat('y', 80)) $$,
  'acepta un título de exactamente 80 caracteres'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', '') $$,
  '23514', null,
  'rechaza un título vacío'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', '     ') $$,
  '23514', null,
  'rechaza un título de solo espacios'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', repeat('z', 81)) $$,
  '23514', null,
  'rechaza un título de 81 caracteres'
);

-- 7. Unicidad -----------------------------------------------------------------
select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', 'Nota Única') $$,
  'acepta el primer título'
);

select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000a1', '  nota única  ') $$,
  '23505', null,
  'rechaza el mismo título con mayúsculas y espacios distintos'
);

select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000b2', 'Nota Única') $$,
  'permite el mismo título a otro propietario'
);

select throws_ok(
  $$ update public.lab_notas set titulo = 'NOTA ÚNICA'
      where propietario = '00000000-0000-0000-0000-0000000000a1' and titulo = 'x' $$,
  '23505', null,
  'rechaza una actualización que duplicaría el título'
);

-- 8. Valores inválidos --------------------------------------------------------
select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('no-es-un-uuid', 'título con propietario inválido') $$,
  '22P02', null,
  'rechaza un propietario que no es uuid'
);

-- 9. Integridad de los datos --------------------------------------------------
select is(
  (select count(*)::int from public.lab_notas),
  4,
  'el recuento final coincide con las filas válidas insertadas'
);

select is_empty(
  $$ select propietario, lower(btrim(titulo)) from public.lab_notas
      group by 1, 2 having count(*) > 1 $$,
  'no hay títulos repetidos para un mismo propietario'
);

select * from finish();

rollback;
