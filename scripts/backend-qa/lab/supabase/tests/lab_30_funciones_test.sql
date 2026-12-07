-- Laboratorio QA · comportamiento de la función PL/pgSQL ficticia.
--
-- lab_normalizar_titulo existe solo para dar material al lint y para comprobar
-- que las pruebas saben validar funciones. No es lógica del backend real.

begin;

select plan(9);

select is(
  public.lab_normalizar_titulo('  hola   mundo '),
  'Hola Mundo',
  'compacta espacios y capitaliza'
);

select is(
  public.lab_normalizar_titulo('NOTA EN MAYÚSCULAS'),
  'Nota En Mayúsculas',
  'normaliza mayúsculas'
);

select is(
  public.lab_normalizar_titulo('   '),
  '',
  'un texto de solo espacios devuelve cadena vacía'
);

select is(
  public.lab_normalizar_titulo('a'),
  'A',
  'un solo carácter se capitaliza'
);

select is(
  public.lab_normalizar_titulo('título con acentuación'),
  'Título Con Acentuación',
  'respeta la acentuación'
);

select throws_ok(
  $$ select public.lab_normalizar_titulo(null) $$,
  'P0001',
  'el título no puede ser nulo',
  'rechaza null con un mensaje claro'
);

select is(
  (select provolatile from pg_proc where oid = 'public.lab_normalizar_titulo(text)'::regprocedure),
  'i',
  'la función está declarada como immutable'
);

select is(
  (select count(*)::int from pg_proc where oid = 'public.lab_normalizar_titulo(text)'::regprocedure),
  1,
  'la función existe una sola vez'
);

-- El resultado debe ser idempotente: normalizar dos veces no cambia el valor.
select is(
  public.lab_normalizar_titulo(public.lab_normalizar_titulo('  otra   prueba ')),
  public.lab_normalizar_titulo('  otra   prueba '),
  'normalizar dos veces da el mismo resultado'
);

select * from finish();

rollback;
