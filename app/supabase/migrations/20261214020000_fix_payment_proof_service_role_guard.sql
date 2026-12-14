CREATE OR REPLACE FUNCTION public.guard_payment_proof_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <>
       'service_role'
     AND coalesce(current_setting('role', true), '') <> 'service_role'
     AND current_user <> 'service_role'
     AND session_user <> 'service_role' THEN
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
