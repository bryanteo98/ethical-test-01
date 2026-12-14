ALTER TABLE public."Ethical_lead"
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_proof_path text;

UPDATE public."Ethical_lead" AS lead
SET
  payment_status = 'uploaded',
  payment_proof_path = (
    SELECT object.name
    FROM storage.objects AS object
    WHERE object.bucket_id = 'Partner Files'
      AND (storage.foldername(object.name))[2] =
        'Lead-' || lead.id::text
    ORDER BY object.name DESC
    LIMIT 1
  )
WHERE EXISTS (
  SELECT 1
  FROM storage.objects AS object
  WHERE object.bucket_id = 'Partner Files'
    AND (storage.foldername(object.name))[2] =
      'Lead-' || lead.id::text
);

UPDATE public."Ethical_lead"
SET payment_status = lower(trim(payment_status))
WHERE payment_status IS NOT NULL
  AND lower(trim(payment_status)) IN ('pending', 'uploaded', 'accepted')
  AND payment_status IS DISTINCT FROM lower(trim(payment_status));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ethical_lead_payment_status_check'
      AND conrelid = 'public."Ethical_lead"'::regclass
  ) THEN
    ALTER TABLE public."Ethical_lead"
      ADD CONSTRAINT ethical_lead_payment_status_check
      CHECK (payment_status IN ('pending', 'uploaded', 'accepted'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_payment_proof_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  request_role text := coalesce(
    current_setting('request.jwt.claim.role', true),
    ''
  );
BEGIN
  IF request_role <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.payment_status <> 'pending'
         OR NEW.payment_proof_path IS NOT NULL THEN
        RAISE EXCEPTION 'Payment proof fields may only be set by the payment service';
      END IF;
    ELSIF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_proof_path IS DISTINCT FROM OLD.payment_proof_path THEN
      RAISE EXCEPTION 'Payment proof fields may only be changed by the payment service';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_ethical_lead_payment_proof
ON public."Ethical_lead";
CREATE TRIGGER guard_ethical_lead_payment_proof
BEFORE INSERT OR UPDATE ON public."Ethical_lead"
FOR EACH ROW
EXECUTE FUNCTION public.guard_payment_proof_fields();

CREATE TABLE IF NOT EXISTS public.payment_review_auth_attempts (
  email text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);

ALTER TABLE public.payment_review_auth_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_review_auth_attempts
FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_review_auth_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.record_payment_review_auth_failure(
  p_email text
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lock_expiry timestamptz;
BEGIN
  INSERT INTO public.payment_review_auth_attempts (
    email,
    failed_attempts,
    window_started_at
  )
  VALUES (lower(trim(p_email)), 1, now())
  ON CONFLICT (email) DO UPDATE
  SET
    failed_attempts = CASE
      WHEN public.payment_review_auth_attempts.window_started_at <
        now() - interval '15 minutes' THEN 1
      ELSE public.payment_review_auth_attempts.failed_attempts + 1
    END,
    window_started_at = CASE
      WHEN public.payment_review_auth_attempts.window_started_at <
        now() - interval '15 minutes' THEN now()
      ELSE public.payment_review_auth_attempts.window_started_at
    END,
    locked_until = CASE
      WHEN public.payment_review_auth_attempts.window_started_at <
        now() - interval '15 minutes' THEN NULL
      WHEN public.payment_review_auth_attempts.failed_attempts + 1 >= 5
        THEN now() + interval '15 minutes'
      ELSE public.payment_review_auth_attempts.locked_until
    END
  RETURNING locked_until INTO lock_expiry;

  RETURN lock_expiry;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_payment_review_auth_failures(
  p_email text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.payment_review_auth_attempts
  WHERE email = lower(trim(p_email));
$$;

REVOKE ALL ON FUNCTION public.record_payment_review_auth_failure(text)
FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_payment_review_auth_failures(text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_review_auth_failure(text)
TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_payment_review_auth_failures(text)
TO service_role;

UPDATE storage.buckets
SET public = false
WHERE id = 'Partner Files';

DROP POLICY IF EXISTS partner_files_block_anon
ON storage.objects;
CREATE POLICY partner_files_block_anon
ON storage.objects AS RESTRICTIVE
FOR ALL TO anon
USING (bucket_id <> 'Partner Files')
WITH CHECK (bucket_id <> 'Partner Files');
