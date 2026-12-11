-- An upload may explicitly update subject associations while restoring a private draft.
-- Keep public reclassification separate and never replace associations when omitted.
create or replace function public.cms_restore_photos(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target jsonb; subjects jsonb; receipt jsonb;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception '每批可操作 1 至 1000 张照片';
  end if;

  for target in select value from jsonb_array_elements(p_items) where value ? 'subjectIds' loop
    subjects := target->'subjectIds';
    if jsonb_typeof(subjects) is distinct from 'array' then
      raise exception '出镜孩子必须为成长档案标识列表';
    end if;
    if exists (select 1 from jsonb_array_elements(subjects) as subject where jsonb_typeof(subject)<>'string') then
      raise exception '出镜孩子必须为成长档案标识列表';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(subjects) as id group by id having count(*)>1
    ) then
      raise exception '出镜孩子不可重复选择';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(subjects) as child_id
      where not exists (
        select 1 from public.cms_items i where i.kind='child' and i.id=child_id and i.deleted_at is null
      )
    ) then
      raise exception '关联的出镜孩子成长档案不存在或已删除，请重新选择';
    end if;
  end loop;

  -- The same transaction holds the admin writer lock and restores the whole CAS-reviewed batch.
  receipt := cms_private.apply_photo_changes(p_items,true);
  if receipt->'ok'='true'::jsonb then
    update public.cms_items i
    set data=jsonb_set(i.data,'{subjectIds}',target_doc->'subjectIds')
    from jsonb_array_elements(p_items) as target_doc
    where i.kind='photo' and i.id=target_doc->>'id' and target_doc ? 'subjectIds';
  end if;
  return receipt;
end $$;
