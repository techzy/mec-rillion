-- Records a guest result the server has already verified (signed receipt). Never overwrites an existing row.
create function public.daily_claim(p_secret text, p_day date, p_idx int, p_prompt text, p_answer text, p_points int)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  insert into public.daily_results (user_id, day, idx, prompt_id, started_at, answered_at, answer, points)
  values (auth.uid(), p_day, p_idx, p_prompt, now(), now(), p_answer, p_points)
  on conflict (user_id, day, idx) do nothing;
  return found;
end $$;
revoke execute on function public.daily_claim(text, date, int, text, text, int) from public, anon;
grant execute on function public.daily_claim(text, date, int, text, text, int) to authenticated;
