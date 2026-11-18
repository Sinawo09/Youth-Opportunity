CREATE TABLE IF NOT EXISTS profiles (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_salt CHAR(32) NOT NULL,
  password_hash CHAR(128) NOT NULL,
  province VARCHAR(80) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'youth',
  email_verified TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY profiles_email_unique (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  access_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  refresh_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  access_expires_at BIGINT NOT NULL,
  refresh_expires_at BIGINT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  KEY sessions_user_idx (user_id),
  CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS opportunities (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  seed_key VARCHAR(255) NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  organisation VARCHAR(180) NOT NULL,
  source_url TEXT NULL,
  application_url TEXT NULL,
  minimum_qualification TEXT NOT NULL,
  date_checked VARCHAR(40) NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'draft',
  publication_status VARCHAR(16) NOT NULL DEFAULT 'private',
  listing_type VARCHAR(32) NULL,
  deadline_status VARCHAR(32) NOT NULL DEFAULT 'requires_verification',
  source_is_specific_notice TINYINT(1) NOT NULL DEFAULT 0,
  official_organisation_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  official_source_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  application_url_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  eligibility_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  listing_type_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  review_notes TEXT NOT NULL,
  archive_reason VARCHAR(16) NULL,
  category VARCHAR(32) NOT NULL,
  location VARCHAR(255) NOT NULL,
  province VARCHAR(80) NOT NULL,
  closing_date VARCHAR(10) NOT NULL,
  application_deadline VARCHAR(10) NOT NULL,
  experience_level VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  full_description MEDIUMTEXT NULL,
  eligibility LONGTEXT NOT NULL,
  qualifications LONGTEXT NOT NULL,
  documents LONGTEXT NOT NULL,
  application_instructions TEXT NULL,
  stipend VARCHAR(255) NULL,
  date_added VARCHAR(10) NOT NULL,
  tags LONGTEXT NOT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  KEY opportunities_public_deadline_idx (is_published, application_deadline),
  KEY opportunities_review_queue_idx (publication_status, verification_status, application_deadline)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requests (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(80) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  priority VARCHAR(16) NOT NULL DEFAULT 'normal',
  assigned_to CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  resolution TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  KEY requests_user_created_idx (user_id, created_at),
  KEY requests_status_created_idx (status, created_at),
  KEY requests_assignee_status_idx (assigned_to, status, created_at),
  CONSTRAINT requests_user_fk FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT requests_assignee_fk FOREIGN KEY (assigned_to) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  opportunity_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'submitted',
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY applications_user_opportunity_unique (user_id, opportunity_id),
  KEY applications_user_created_idx (user_id, created_at),
  CONSTRAINT applications_user_fk FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT applications_opportunity_fk FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS saved_opportunities (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  opportunity_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (user_id, opportunity_id),
  KEY saved_opportunities_user_created_idx (user_id, created_at),
  CONSTRAINT saved_opportunities_user_fk FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT saved_opportunities_opportunity_fk FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  KEY email_verification_tokens_expiry_idx (expires_at),
  CONSTRAINT email_verification_tokens_user_fk FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_updates (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  visibility VARCHAR(16) NOT NULL,
  content TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  KEY request_updates_request_created_idx (request_id, created_at),
  CONSTRAINT request_updates_request_fk FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT request_updates_actor_fk FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_history (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  action VARCHAR(64) NOT NULL,
  field VARCHAR(64) NULL,
  old_value TEXT NULL,
  new_value TEXT NULL,
  created_at VARCHAR(40) NOT NULL,
  KEY request_history_request_created_idx (request_id, created_at),
  CONSTRAINT request_history_request_fk FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT request_history_actor_fk FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;