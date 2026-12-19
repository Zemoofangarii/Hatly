-- Fix: 'column reference "key" is ambiguous' in the notification triggers (a variable was named like the column).
create or replace function trg_notify_order_event() returns trigger language plpgsql security definer set search_path=public as $$
declare v_base text; v_key text;
begin
  select c.value into v_base from app_config c where c.key = 'functions_url';
  select c.value into v_key  from app_config c where c.key = 'service_key';
  if v_base is null or v_key is null then return new; end if;     -- not configured (local dev): skip silently
  begin
    perform net.http_post(
      url := v_base || '/notify-order-event',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
      body := jsonb_build_object('event_id', new.id, 'order_id', new.order_id, 'event', new.event, 'payload', new.payload),
      timeout_milliseconds := 3000);
  exception when others then
    raise warning 'notify-order-event call failed: %', sqlerrm;   -- never block an order because a notification failed
  end;
  return new;
end $$;

create or replace function trg_notify_generic() returns trigger language plpgsql security definer set search_path=public as $$
declare v_base text; v_key text;
begin
  select c.value into v_base from app_config c where c.key = 'functions_url';
  select c.value into v_key  from app_config c where c.key = 'service_key';
  if v_base is null or v_key is null then return new; end if;
  begin
    perform net.http_post(
      url := v_base || '/notify-generic',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
      body := jsonb_build_object('table', tg_table_name, 'op', tg_op, 'record', to_jsonb(new), 'old', case when tg_op='UPDATE' then to_jsonb(old) end),
      timeout_milliseconds := 3000);
  exception when others then
    raise warning 'notify-generic call failed: %', sqlerrm;
  end;
  return new;
end $$;
