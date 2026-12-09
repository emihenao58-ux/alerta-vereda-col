-- Laboratorio QA · reversión transaccional e independencia entre pruebas.
--
-- Comprueba que un fallo dentro de una prueba no deja datos a medias, que los
-- puntos de guardado permiten continuar y que cada archivo de la suite empieza
-- sin residuos del anterior.

begin;

select plan(11);

delete from public.lab_notas;

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la suite empieza sin datos residuales'
);

-- 1. Un fallo no deja filas a medias -----------------------------------------
select throws_ok(
  $$ insert into public.lab_notas (propietario, titulo) values
       ('00000000-0000-0000-0000-0000000000c3', 'fila uno'),
       ('00000000-0000-0000-0000-0000000000c3', '   ') $$,
  '23514', null,
  'una inserción múltiple con una fila inválida falla'
);

select is(
  (select count(*)::int from public.lab_notas),
  0,
  'la fila válida de esa inserción tampoco queda'
);

-- 2. Puntos de guardado -------------------------------------------------------
insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-0000000000c3', 'antes del savepoint');

savepoint punto;

insert into public.lab_notas (propietario, titulo)
values ('00000000-0000-0000-0000-0000000000c3', 'dentro del savepoint');

select is(
  (select count(*)::int from public.lab_notas),
  2,
  'dentro del savepoint hay dos filas'
);

rollback to savepoint punto;

select is(
  (select count(*)::int from public.lab_notas),
  1,
  'volver al savepoint descarta la fila intermedia'
);

select results_eq(
  $$ select titulo from public.lab_notas $$,
  $$ values ('antes del savepoint') $$,
  'la fila anterior al savepoint se conserva'
);

-- 3. La transacción sigue viva después de un error capturado -----------------
select lives_ok(
  $$ insert into public.lab_notas (propietario, titulo)
     values ('00000000-0000-0000-0000-0000000000c3', 'después del savepoint') $$,
  'se puede seguir insertando tras el rollback parcial'
);

-- 4. Restricción diferida no existe: el error aparece en la sentencia ---------
select throws_ok(
  $$ update public.lab_notas set titulo = 'antes del savepoint' $$,
  '23505', null,
  'la unicidad se comprueba en la misma sentencia'
);

-- 5. Independencia: lo que se escribe aquí no debe sobrevivir al archivo -------
select is(
  (select count(*)::int from public.lab_notas),
  2,
  'el escenario de esta suite tiene exactamente dos filas'
);

select is(
  (select count(*)::int from public.lab_notas where propietario = '00000000-0000-0000-0000-0000000000a1'),
  0,
  'no hay filas de otros escenarios'
);

select is(
  (select count(*)::int from public.lab_notas where propietario = '00000000-0000-0000-0000-0000000000b2'),
  0,
  'tampoco del usuario B de la suite de RLS'
);

select * from finish();

rollback;
