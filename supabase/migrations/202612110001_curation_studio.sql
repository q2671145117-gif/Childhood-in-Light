-- V3.3 extends the existing project in place. No production content is rewritten.
-- This read-only inventory checks that the migration leaves the existing collections intact.
create temporary table cms33_inventory on commit drop as
select (select count(*) from public.cms_items) as records,
       (select count(*) from cms_private.live) as live,
       (select count(*) from public.cms_admins) as admins,
       (select count(*) from auth.users) as accounts,
       (select count(*) from storage.objects where bucket_id='cms-media') as objects;

create table cms_private.upload_attempts (
  id uuid primary key,
  occurred_at timestamptz not null default now(),
  total integer not null check (total > 0),
  failed integer not null check (failed between 0 and total)
);
create index cms_upload_attempt_date on cms_private.upload_attempts(occurred_at);
revoke all on cms_private.upload_attempts from public,anon,authenticated,service_role;

create function public.cms_upload_result(p_attempt uuid,p_failed integer,p_total integer) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform cms_private.require_admin();
  insert into cms_private.upload_attempts (id,total,failed) values (p_attempt,p_total,p_failed)
  on conflict (id) do nothing;
end $$;

create or replace function cms_private.check_public_refs(p_kind text,p_id text) returns void
language plpgsql set search_path='' as $$
declare
  doc jsonb; ref text; refs text[] := array[]::text[];
begin
  select data into doc from cms_private.live where kind=p_kind and id=p_id;
  if p_kind in ('album','child') then
    refs := array[doc->>'coverId'];
  elsif p_kind='chapter' then
    refs := array[doc->>'imageId', doc->>'echoId', doc->>'foregroundId', doc->>'backgroundId'];
  elsif p_kind='settings' then
    if p_id in ('upload','upload-presets','storage-budget') then
      raise exception '此管理设置仅限后台使用';
    end if;
    refs := array[doc->>'futurePhotoId',doc->>'coverId',doc->>'logoId',doc->>'iconId'];
    if doc ? 'featuredIds' then
      if jsonb_typeof(doc->'featuredIds') <> 'array' then raise exception '精选顺序格式无效'; end if;
      refs := refs || array(select jsonb_array_elements_text(doc->'featuredIds'));
    end if;
  end if;
  foreach ref in array refs loop
    if nullif(ref,'') is not null and not exists (
      select 1 from cms_private.live l join public.cms_items i using(kind,id)
      where l.kind='photo' and l.id=ref and i.deleted_at is null and i.consented
    ) then raise exception '配置引用的照片未公开或已撤回，请重新选片'; end if;
  end loop;
  if p_kind='album' and nullif(doc->>'coverId','') is not null and not exists (
    select 1 from cms_private.live where kind='photo' and id=doc->>'coverId' and data->>'albumId'=p_id
  ) then raise exception '封面必须属于同一拍摄日'; end if;
  if p_kind='child' and nullif(doc->>'coverId','') is not null and not exists (
    select 1 from cms_private.live where kind='photo' and id=doc->>'coverId'
      and ((data->'subjectIds') ? p_id or data->>'creatorId'=p_id or
           (data->>'photographerType'='child' and data->>'photographerId'=p_id))
  ) then raise exception '成长册封面必须来自本册关联的授权作品'; end if;
end $$;

-- Compare-and-swap the reviewed documents and promote the entire group in one transaction.
-- On failure, even the attempted draft writes roll back. Never retry unreviewed content.
create function public.cms_publish_reviewed(p_items jsonb,p_consent boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare targets jsonb; receipt jsonb; row_doc jsonb; report bigint; message text;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 12
    then raise exception '请选择要发布的章节或页面'; end if;
  select jsonb_agg(jsonb_build_object('kind',v->>'kind','id',v->>'id')) into targets from jsonb_array_elements(p_items) v;
  begin
    if p_consent is not true then raise exception '请先核实并确认公开授权'; end if;
    if exists (select 1 from jsonb_array_elements(p_items) v group by v->>'kind',v->>'id' having count(*)>1)
      then raise exception '同一配置不能重复提交'; end if;
    for row_doc in select value from jsonb_array_elements(p_items) loop
      if not (row_doc ? 'expected_updated_at') or not (
        (row_doc->>'kind'='chapter' and row_doc->>'id' in ('opening','perspectives','little-view','memories','growth-moments','future')) or
        (row_doc->>'kind'='settings' and row_doc->>'id' in ('site-appearance','page-teacher','page-young','page-albums','page-growth','page-future','page-updates'))
      ) then raise exception '请选择有效配置并刷新后重新审核'; end if;
      perform cms_private.save_item(jsonb_build_object('kind',row_doc->>'kind','id',row_doc->>'id',
        'data',row_doc->'data','expected_updated_at',row_doc->'expected_updated_at'));
    end loop;
    receipt := public.cms_change('publish',targets,true);
    if (receipt->>'ok')::boolean is distinct from true then raise exception '%',coalesce(receipt->>'error','发布失败'); end if;
    return receipt;
  exception when others then
    get stacked diagnostics message=message_text;
  end;
  insert into public.cms_releases(action,targets,status,actor,error,consent_confirmed)
    values('review',targets,'failed',auth.uid(),message,coalesce(p_consent,false)) returning id into report;
  return jsonb_build_object('ok',false,'release_id',report,'error',message);
end $$;

-- This report only reads the app bucket. External copies and local backups cannot be enumerated.
create function public.cms_storage_report() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not public.cms_is_admin() then raise exception '仅管理员可查看存储统计' using errcode='42501'; end if;
  with refs as (
    select media_key::text as key from public.cms_items where media_key is not null
    union select media_key::text from cms_private.live where media_key is not null
    union select previous->>'media_key' from cms_private.release_changes where previous->>'media_key' is not null
    union select result_row->>'media_key' from (
      select c.result as result_row from cms_private.release_changes c where c.result->>'media_key' is not null
    ) history
  ), objects as materialized (
    select split_part(name,'/',1) as key, split_part(name,'/',2) as variant,
      case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint end as bytes,
      created_at from storage.objects where bucket_id='cms-media'
  ), unused as (
    select o.key,sum(o.bytes) as bytes,count(*) as files,max(o.created_at) as last_seen
    from objects o where not exists(select 1 from refs r where r.key=o.key) group by o.key
  )
  select jsonb_build_object('bytes',coalesce(sum(o.bytes),0),'files',count(*),'unknownSize',count(*)-count(o.bytes),
    'variants',(select coalesce(jsonb_object_agg(variant,n),'{}') from (select variant,sum(bytes) n from objects group by variant) v),
    'unreferenced',(select count(*) from unused),'unreferencedBytes',(select coalesce(sum(bytes),0) from unused),
    'candidateKeys',(select coalesce(jsonb_agg(to_jsonb(u)),'[]') from (
      select * from unused order by last_seen asc limit 25) u),
    'failed30d',(select coalesce(sum(failed),0) from cms_private.upload_attempts where occurred_at>now()-interval '30 days'),
    'livePhotos',(select count(*) from cms_private.live where kind='photo'),
    'privatePhotos',(select count(*) from public.cms_items i where i.kind='photo' and i.deleted_at is null
      and not exists(select 1 from cms_private.live l where l.kind='photo' and l.id=i.id))
  ) into result from objects o;
  return result;
end $$;

revoke all on function public.cms_publish_reviewed(jsonb,boolean),public.cms_upload_result(uuid,integer,integer),
  public.cms_storage_report() from public,anon,authenticated,service_role;
grant execute on function public.cms_publish_reviewed(jsonb,boolean),public.cms_upload_result(uuid,integer,integer),
  public.cms_storage_report() to authenticated;

do $$
declare previous pg_temp.cms33_inventory%rowtype;
begin
  select * into strict previous from pg_temp.cms33_inventory;
  if previous.records<>(select count(*) from public.cms_items) or previous.live<>(select count(*) from cms_private.live)
    or previous.admins<>(select count(*) from public.cms_admins) or previous.accounts<>(select count(*) from auth.users)
    or previous.objects<>(select count(*) from storage.objects where bucket_id='cms-media') then
    raise exception '迁移期间档案清单数量发生变化，请在无并发写入时重试';
  end if;
  raise notice 'V3.3 已核对档案、公开版本、管理员、账号及存储对象数量一致';
end $$;
