-- Проверка доступа (RLS + права) на НАСТОЯЩЕЙ базе Supabase. Всё в одной транзакции, в конце ROLLBACK:
-- пробные строки в базе не остаются. Запуск: foxcars_import.py db-test. Любой провал — exception.
\set ON_ERROR_STOP on
begin;

-- все таблицы public — под RLS
do $$
declare t text;
begin
  select string_agg(tablename, ', ') into t from pg_tables where schemaname = 'public' and not rowsecurity;
  if t is not null then raise exception 'ПРОВАЛ: таблицы без RLS: %', t; end if;
  raise notice 'ok: RLS включён на всех таблицах public';
end $$;

-- пробные лоты: опубликованный, черновик, архив (id из диапазона, которого нет в канале)
insert into public.cars (id, status, source_post_id, source_date, source_url, title, year, make, model)
values ('fc-990000001', 'published', 990000001, now(), 'https://t.me/test/1', 'T PUB', 2020, 'RLSTEST', 'PUB'),
       ('fc-990000002', 'draft', 990000002, now(), 'https://t.me/test/2', 'T DRAFT', 2020, 'RLSTEST', 'DRAFT'),
       ('fc-990000003', 'archived', 990000003, now(), 'https://t.me/test/3', 'T ARCH', 2020, 'RLSTEST', 'ARCH');
insert into public.car_photos (car_id, position, path, w, h)
values ('fc-990000001', 0, '990000001/01', 400, 300),
       ('fc-990000002', 0, '990000002/01', 400, 300);

-- то, что должен уметь и не уметь посетитель сайта: проверяем под обеими ролями фронта
do $outer$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);

    if (select count(*) from public.cars where make = 'RLSTEST') <> 1 then
      raise exception 'ПРОВАЛ (%): видны не только опубликованные лоты', r;
    end if;
    if (select count(*) from public.car_photos where car_id like 'fc-99000000_') <> 1 then
      raise exception 'ПРОВАЛ (%): видны фото черновика', r;
    end if;

    begin
      insert into public.cars (id, source_post_id, source_date, source_url, title, year, make, model)
      values ('fc-990000009', 990000009, now(), 'https://t.me/x', 'X', 2020, 'X', 'X');
      raise exception 'ПРОВАЛ (%): смог добавить лот', r;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.cars set price_usd = 1 where make = 'RLSTEST';
      raise exception 'ПРОВАЛ (%): смог изменить лот', r;
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.cars where make = 'RLSTEST';
      raise exception 'ПРОВАЛ (%): смог удалить лот', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.car_photos (car_id, position, path, w, h) values ('fc-990000001', 5, '990000001/06', 1, 1);
      raise exception 'ПРОВАЛ (%): смог добавить фото', r;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into storage.objects (bucket_id, name) values ('car-photos', '990000001/99-400.webp');
      raise exception 'ПРОВАЛ (%): смог записать файл в бакет', r;
    exception when insufficient_privilege then null;
    end;
    begin
      if (select count(*) from storage.objects where bucket_id = 'car-photos') <> 0 then
        raise exception 'ПРОВАЛ (%): видит список файлов бакета', r;
      end if;
    exception when insufficient_privilege then null;
    end;

    execute 'reset role';
    raise notice 'ok: % — только чтение опубликованного (лоты, фото), запись и список файлов закрыты', r;
  end loop;
end $outer$;

-- бакет публичный только на чтение по прямой ссылке
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'car-photos' and public and 'image/webp' = any (allowed_mime_types)) then
    raise exception 'ПРОВАЛ: бакет car-photos не настроен';
  end if;
  raise notice 'ok: бакет car-photos публичный, только image/webp';
end $$;

rollback;
