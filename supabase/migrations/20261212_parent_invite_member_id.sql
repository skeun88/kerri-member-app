-- 학부모 기능: parent_invite_codes에 member_id 추가 + 코치 RLS + activate_parent 업데이트

-- 1. parent_invite_codes에 member_id 컬럼 추가
ALTER TABLE parent_invite_codes
  ADD COLUMN IF NOT EXISTS member_id uuid REFERENCES members(id);

-- 2. 코치가 자신의 회원에 대한 학부모 초대 코드를 INSERT 할 수 있는 RLS
CREATE POLICY "coach_insert_parent_invite_codes" ON parent_invite_codes
FOR INSERT TO authenticated
WITH CHECK (
  member_id IN (
    SELECT id FROM members WHERE coach_id = auth.uid()
  )
);

-- 3. 코치가 자신의 회원에 대한 학부모 초대 코드를 SELECT 할 수 있는 RLS
CREATE POLICY "coach_read_parent_invite_codes" ON parent_invite_codes
FOR SELECT TO authenticated
USING (
  member_id IN (
    SELECT id FROM members WHERE coach_id = auth.uid()
  )
);

-- 4. activate_parent 함수 업데이트: member_id를 parent_profiles에 저장
CREATE OR REPLACE FUNCTION public.activate_parent(p_code text, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_invite parent_invite_codes%ROWTYPE;
BEGIN
  SELECT * INTO v_invite FROM parent_invite_codes WHERE code = p_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid_code');
  END IF;

  IF v_invite.attempt_count >= v_invite.max_attempts THEN
    RETURN jsonb_build_object('error', 'limit_exceeded');
  END IF;

  IF v_invite.is_used THEN
    UPDATE parent_invite_codes SET attempt_count = attempt_count + 1 WHERE id = v_invite.id;
    RETURN jsonb_build_object('error', 'code_used');
  END IF;

  IF v_invite.expires_at <= NOW() THEN
    UPDATE parent_invite_codes SET attempt_count = attempt_count + 1 WHERE id = v_invite.id;
    RETURN jsonb_build_object('error', 'code_expired');
  END IF;

  INSERT INTO parent_profiles (user_id, invite_code_id, member_id, is_active)
  VALUES (p_user_id, v_invite.id, v_invite.member_id, true)
  ON CONFLICT (user_id) DO UPDATE
    SET is_active = true, invite_code_id = v_invite.id, member_id = v_invite.member_id;

  UPDATE parent_invite_codes
  SET is_used = true, used_by = p_user_id, used_at = NOW()
  WHERE id = v_invite.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;
