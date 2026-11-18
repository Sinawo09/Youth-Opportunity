UPDATE opportunities
SET category = CASE lower(trim(category))
  WHEN 'jobs' THEN 'job'
  WHEN 'internships' THEN 'internship'
  WHEN 'learnerships' THEN 'learnership'
  WHEN 'bursaries' THEN 'bursary'
  WHEN 'apprenticeships' THEN 'apprenticeship'
  WHEN 'courses' THEN 'course'
  WHEN 'free course' THEN 'free-course'
  WHEN 'free_course' THEN 'free-course'
  WHEN 'free-courses' THEN 'free-course'
  WHEN 'skills programme' THEN 'skills-programme'
  WHEN 'skills_programme' THEN 'skills-programme'
  WHEN 'skills-program' THEN 'skills-programme'
  WHEN 'skills-programs' THEN 'skills-programme'
  WHEN 'skills-programmes' THEN 'skills-programme'
  WHEN 'career event' THEN 'career-event'
  WHEN 'career_event' THEN 'career-event'
  WHEN 'career-events' THEN 'career-event'
  ELSE lower(trim(category))
END;

UPDATE opportunities
SET publication_status = CASE
      WHEN verification_status IN ('removed', 'archived', 'expired') THEN 'archived'
      WHEN verification_status = 'published' OR (verification_status = 'verified' AND is_published = 1) THEN 'published'
      ELSE 'private'
    END,
    archive_reason = CASE
      WHEN verification_status = 'expired' THEN 'expired'
      WHEN verification_status IN ('removed', 'archived') THEN 'legacy'
      ELSE NULL
    END,
    verification_status = CASE
      WHEN verification_status IN ('unverified', 'removed', 'archived') THEN 'draft'
      WHEN verification_status IN ('published', 'expired') THEN 'verified'
      ELSE verification_status
    END,
    deadline_status = CASE
      WHEN date_checked IS NOT NULL AND coalesce(application_deadline, closing_date, '') != '' THEN 'confirmed'
      ELSE 'requires_verification'
    END,
    listing_type = CASE
      WHEN lower(title) LIKE '%mobi%' OR lower(title) LIKE '%employment accelerator%' THEN 'opportunity_platform'
      WHEN lower(title) LIKE '%programme%' OR lower(title) LIKE '%programmes%' OR lower(title) LIKE '%development and enterprise support%' THEN 'ongoing_programme'
      ELSE listing_type
    END;

UPDATE opportunities
SET is_published = CASE WHEN publication_status = 'published' THEN 1 ELSE 0 END,
    application_url_confirmed = CASE
      WHEN date_checked IS NOT NULL AND application_url IS NOT NULL THEN 1
      ELSE application_url_confirmed
    END;

DROP INDEX IF EXISTS opportunities_source_url_unique;
CREATE UNIQUE INDEX opportunities_source_url_unique
ON opportunities(lower(trim(source_url)))
WHERE source_url IS NOT NULL AND publication_status != 'archived';