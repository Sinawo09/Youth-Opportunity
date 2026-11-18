UPDATE opportunities
SET listing_type = CASE title
  WHEN 'SA Youth Mobi' THEN 'opportunity_platform'
  WHEN 'Harambee Youth Employment Accelerator' THEN 'opportunity_platform'
  WHEN 'NYDA Youth Development and Enterprise Support' THEN 'ongoing_programme'
  ELSE NULL
END
WHERE seed_key LIKE 'sample:%';