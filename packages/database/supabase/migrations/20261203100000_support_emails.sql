-- Customer Support messages (the website's Help page, the app's Customer
-- Support screen) emailed to the team as they come in, so nobody has to
-- check the customer_feedback table for them. Replying to the email
-- writes back to the customer.
--
-- Who gets them: support_emails, one row per address -- add or delete
-- rows in Table Editor. With no rows, nothing is emailed. Only the
-- database and the send-support-email function read it.
--
-- Each message is emailed once (customer_feedback.emailed_at), by the
-- send-support-email Edge Function, called when a message is saved.

CREATE TABLE IF NOT EXISTS public.support_emails (
  email TEXT PRIMARY KEY CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
ALTER TABLE public.support_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_emails FROM anon, authenticated;

ALTER TABLE public.customer_feedback ADD COLUMN IF NOT EXISTS emailed_at TIMESTAMPTZ;

DROP TRIGGER IF EXISTS on_feedback_email ON public.customer_feedback;
CREATE TRIGGER on_feedback_email
  AFTER INSERT ON public.customer_feedback
  FOR EACH ROW
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/send-support-email',
    'POST',
    '{"Content-type":"application/json"}',
    '{}',
    '5000'
  );
