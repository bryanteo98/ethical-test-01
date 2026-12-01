ALTER TABLE public."Ethical_lead"
ADD COLUMN IF NOT EXISTS email text,
ADD COLUMN IF NOT EXISTS contact_no text;
