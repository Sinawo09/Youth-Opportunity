ALTER TABLE opportunities ADD COLUMN official_organisation_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (official_organisation_confirmed IN (0, 1));
ALTER TABLE opportunities ADD COLUMN official_source_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (official_source_confirmed IN (0, 1));
ALTER TABLE opportunities ADD COLUMN eligibility_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (eligibility_confirmed IN (0, 1));
ALTER TABLE opportunities ADD COLUMN listing_type_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (listing_type_confirmed IN (0, 1));
ALTER TABLE opportunities ADD COLUMN review_notes TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS opportunities_review_queue_idx
ON opportunities(publication_status, verification_status, application_deadline);