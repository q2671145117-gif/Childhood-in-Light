-- Run against an isolated Supabase test project with a bound synthetic administrator.
begin;

create function pg_temp.assert_style(condition boolean, description text) returns void language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %',description; end if;
end $$;

create function pg_temp.style_row(doc jsonb) returns jsonb language sql as $$
  select jsonb_build_object('kind','settings','id','home-style','data',doc,
    'expected_updated_at',(select updated_at from public.cms_items where kind='settings' and id='home-style'));
$$;

create function pg_temp.chapter_row(doc jsonb) returns jsonb language sql as $$
  select jsonb_build_object('kind','chapter','id','memories','data',doc,
    'expected_updated_at',(select updated_at from public.cms_items where kind='chapter' and id='memories'));
$$;

create function pg_temp.reject_style_to_test_rollback() returns trigger language plpgsql as $$
begin
  if new.kind='settings' and new.id='home-style' and new.data->'mood'->>'background'='#aaffbb' then
    raise exception 'style test forced persistence failure';
  end if;
  return new;
end $$;
create trigger reject_style_to_test_rollback before insert or update on public.cms_items
for each row execute function pg_temp.reject_style_to_test_rollback();

do $$
declare
  admin_id text:=(select user_id::text from public.cms_admins limit 1);
  first_style jsonb:='{"mood":{"background":"#21452e","blob1":"#81643b"},"environment":{"grain":0.2},"overrides":{"memories":{"useOwnStyle":false}}}';
  next_style jsonb:='{"mood":{"background":"#305b73"},"overrides":{"memories":{"mood":{"background":"#493444"},"useOwnStyle":true}}}';
  style jsonb;
  chapter jsonb:='{"title":"合成资料一","imageId":null,"layers":{"main":{"desktop":{"x":7}}}}';
  chapter_snapshot jsonb;
  photo_snapshot jsonb;
  receipt jsonb;
  report bigint;
  plan jsonb;
  whole_home jsonb;
begin
  perform pg_temp.assert_style(admin_id is not null,'bound synthetic admin');
  perform pg_temp.assert_style(not has_function_privilege('anon','public.cms_publish_home(jsonb,jsonb,boolean)','execute')
    and not has_function_privilege('anon','public.cms_plan_home_release(jsonb)','execute')
    and not has_function_privilege('authenticated','cms_private.publish_home_chapters(jsonb,jsonb,boolean)','execute'),
    'anonymous and internal RPC protections remain in place');
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  begin
    perform public.cms_plan_home_release(jsonb_build_array(pg_temp.style_row(first_style)));
    raise exception 'non-admin plan unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_publish_home(jsonb_build_array(pg_temp.style_row(first_style)),'[]',true);
    raise exception 'non-admin publication unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',admin_id,true);
  perform cms_private.require_admin();
  select jsonb_agg(to_jsonb(p) order by p.id) into photo_snapshot from cms_private.live p where p.kind='photo';
  select jsonb_agg(to_jsonb(c) order by c.id) into chapter_snapshot from cms_private.live c where c.kind='chapter';

  style:=pg_temp.style_row(first_style);
  plan:=public.cms_plan_home_release(jsonb_build_array(style));
  perform pg_temp.assert_style(plan='{"photos":[],"errors":[]}'::jsonb,'a global style can be reviewed on its own');
  receipt:=public.cms_publish_home(jsonb_build_array(style),'[]',true);
  perform pg_temp.assert_style(receipt->>'ok'='true' and
    (select data-'visibility' from public.cms_live_items() where kind='settings' and id='home-style')=first_style,
    'style-only publication is visible through the same snapshot as the six chapters');
  perform pg_temp.assert_style(
    (select jsonb_agg(to_jsonb(c) order by c.id) from cms_private.live c where c.kind='chapter') is not distinct from chapter_snapshot and
    (select jsonb_agg(to_jsonb(p) order by p.id) from cms_private.live p where p.kind='photo') is not distinct from photo_snapshot,
    'style-only publication leaves each existing chapter and photo untouched');

  receipt:=public.cms_publish_home(jsonb_build_array(style,pg_temp.chapter_row(chapter)),'[]',true);
  perform pg_temp.assert_style(receipt->>'ok'='false','stale global style stops joint publication');
  receipt:=public.cms_publish_home(jsonb_build_array(pg_temp.style_row(next_style)),
    '[{"id":"unrelated","reuse_live_version":"2026-11-01T00:00:00Z"}]',true);
  perform pg_temp.assert_style(receipt->>'ok'='false','style-only release cannot publish or reuse an unrelated photo');

  whole_home:=jsonb_build_array(pg_temp.style_row(first_style)) || (
    select jsonb_agg(jsonb_build_object('kind','chapter','id',c.id,'data','{}'::jsonb,'expected_updated_at',w.updated_at))
    from unnest(array['opening','perspectives','little-view','memories','growth-moments','future']) c(id)
    left join public.cms_items w on w.kind='chapter' and w.id=c.id
  );
  plan:=public.cms_plan_home_release(whole_home);
  perform pg_temp.assert_style(plan='{"photos":[],"errors":[]}'::jsonb,'all six chapters and one global style fit the review plan');

  begin
    perform public.cms_plan_home_release(jsonb_build_array(pg_temp.style_row(next_style),pg_temp.style_row(next_style)));
    raise exception 'duplicate global style unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm not like '%一份首页全局样式%' then raise; end if;
  end;
  begin
    perform public.cms_plan_home_release(jsonb_build_array(pg_temp.style_row('{"coverId":"unrelated"}')));
    raise exception 'unsanctioned global style field unexpectedly passed';
  exception when raise_exception then
    if sqlerrm not like '%无效的属性%' then raise; end if;
  end;

  receipt:=public.cms_publish_home(jsonb_build_array(pg_temp.chapter_row(chapter)),'[]',true);
  perform pg_temp.assert_style(receipt->>'ok'='true','old chapter-only clients keep their behavior');

  receipt:=public.cms_publish_home(jsonb_build_array(pg_temp.chapter_row(chapter||'{"title":"待回滚的修改"}'),
    pg_temp.style_row('{"mood":{"background":"#aaffbb"}}')),'[]',true);
  perform pg_temp.assert_style(receipt->>'ok'='false' and receipt->>'error'='style test forced persistence failure' and
    (select data->>'title' from public.cms_live_items() where kind='chapter' and id='memories')='合成资料一' and
    (select data->'mood'->>'background' from public.cms_live_items() where kind='settings' and id='home-style')='#21452e',
    'failure to persist style rolls back even a completed chapter release');

  receipt:=public.cms_publish_home(jsonb_build_array(pg_temp.chapter_row(chapter||'{"title":"合成资料二"}'),
    pg_temp.style_row(next_style)),'[]',true);
  perform pg_temp.assert_style(receipt->>'ok'='true','chapter and style share an accepted release');
  report:=(receipt->>'release_id')::bigint;
  perform pg_temp.assert_style(
    (select count(*) from cms_private.release_changes where release_id=report)=2 and
    (select targets @> '[{"kind":"chapter","id":"memories"},{"kind":"settings","id":"home-style"}]'
      from public.cms_releases where id=report),'each snapshot is logged under the same rollback receipt');

  receipt:=public.cms_rollback(report);
  perform pg_temp.assert_style(receipt->>'ok'='true' and
    (select data->>'title' from public.cms_live_items() where kind='chapter' and id='memories')='合成资料一' and
    (select data-'visibility' from public.cms_live_items() where kind='settings' and id='home-style')=first_style,
    'roll back color and chapter on the same receipt');
end $$;

rollback;
