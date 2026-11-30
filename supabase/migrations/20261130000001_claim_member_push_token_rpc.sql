-- RPC: claim_member_push_token
-- SECURITY DEFINER로 RLS 우회 없이 안전하게 토큰 claim
-- - 호출자가 해당 member row 소유자인지 먼저 검증
-- - 같은 토큰이 다른 member에 등록된 경우 먼저 삭제
-- - member_id unique 충돌 시 토큰 + updated_at 갱신 (upsert)

CREATE OR REPLACE FUNCTION public.claim_member_push_token(p_token text, p_member_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 호출자가 해당 member row의 소유자인지 검증
  IF NOT EXISTS (
    SELECT 1 FROM members
    WHERE id = p_member_id AND auth_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'not your member row';
  END IF;

  -- 같은 토큰이 다른 member에 등록된 경우 삭제 (기기 공유 / 계정 전환 대응)
  DELETE FROM member_push_tokens t
  WHERE t.push_token = p_token
    AND t.member_id NOT IN (
      SELECT id FROM members WHERE auth_user_id = auth.uid()
    );

  -- 토큰 등록 (member_id unique 충돌 시 토큰 + updated_at 갱신)
  INSERT INTO member_push_tokens(member_id, push_token, updated_at)
  VALUES (p_member_id, p_token, now())
  ON CONFLICT (member_id) DO UPDATE
    SET push_token  = excluded.push_token,
        updated_at  = excluded.updated_at;
END
$$;

REVOKE ALL ON FUNCTION public.claim_member_push_token(text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.claim_member_push_token(text, uuid) TO authenticated;
