CREATE INDEX IF NOT EXISTS idx_payments_subscription_paid
  ON payments (subscription_id)
  WHERE status = 'paid';
