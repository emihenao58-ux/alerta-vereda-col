-- Control negativo del laboratorio · NO forma parte de la suite normal.
--
-- Este archivo falla a propósito: comprueba que pgTAP informa FAIL y que la CLI
-- devuelve un código distinto de cero. Vive en tests-negativos/ y nunca se
-- copia a tests/. Si alguna vez apareciera en la suite normal, la ejecución
-- fallaría de forma visible, que es justo lo que queremos evitar.

begin;

select plan(3);

select is(1, 1, 'comprobación correcta: debe pasar');

select is(
  public.lab_normalizar_titulo('texto ficticio'),
  'ESTE VALOR ES DELIBERADAMENTE INCORRECTO',
  'comprobación incorrecta: debe fallar'
);

select is(2, 2, 'comprobación correcta posterior: debe pasar');

select * from finish();

rollback;
