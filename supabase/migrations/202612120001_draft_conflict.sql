-- A stale editor timestamp is a business conflict. SQLSTATE 40001 asks PostgREST to
-- retry a serialization failure, but the same submitted timestamp can never succeed.
-- Preserve every other validation, real database errors and the original function ACLs.
do $migration$
declare
  target regprocedure;
  reason text;
  source text;
  original text;
  replacement text;
  permissions aclitem[];
  owner_id oid;
begin
  for target, reason in select * from (values
    ('cms_private.save_item(jsonb)'::regprocedure, '该记录已发生变化，请刷新后再保存'),
    ('cms_private.apply_photo_changes(jsonb,boolean)'::regprocedure, '该照片已被修改，请刷新后重试'),
    ('public.cms_publish_upload(jsonb,boolean)'::regprocedure, '该照片已被修改，请刷新后重新审核')
  ) as conflicts(signature, message)
  loop
    select pg_get_functiondef(oid), proacl, proowner into strict source, permissions, owner_id
      from pg_catalog.pg_proc where oid=target;
    original := format('raise exception %L using errcode=%L;',reason,'40001');
    replacement := format('raise exception %L using errcode=%L;',reason,'PT409');
    if position(original in source)=0 and cardinality(string_to_array(source,replacement))=2 then
      continue;
    end if;
    if cardinality(string_to_array(source,original))<>2 or position(replacement in source)>0 then
      raise exception '版本冲突处理与预期不符，未更改函数 %',target;
    end if;
    execute replace(source,original,replacement);
    if not exists (
      select 1 from pg_catalog.pg_proc where oid=target and proowner=owner_id
        and proacl is not distinct from permissions and pg_get_functiondef(oid)=replace(source,original,replacement)
    ) then
      raise exception '版本冲突迁移校验失败，已回滚 %',target;
    end if;
  end loop;
end $migration$;
