UPDATE opportunities
SET verification_status = CASE
  WHEN verification_status = 'unverified' THEN 'draft'
  WHEN verification_status = 'removed' THEN 'archived'
  WHEN verification_status = 'verified' AND is_published = 1 THEN 'published'
  ELSE verification_status
END;

UPDATE opportunities
SET is_published = 0, verification_status = 'expired'
WHERE verification_status = 'published' AND date(application_deadline) < date('now');

DROP INDEX IF EXISTS opportunities_source_url_unique;
CREATE UNIQUE INDEX opportunities_source_url_unique
ON opportunities(lower(trim(source_url)))
WHERE source_url IS NOT NULL AND verification_status != 'archived';