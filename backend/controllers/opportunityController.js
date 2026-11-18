const { db, newId, now } = require('../db/database');
const opportunityCategories = require('../../js/opportunity-categories');

const listingTypes = new Set(['specific_opportunity', 'ongoing_programme', 'opportunity_platform']);

function parseList(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isHttpUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function reviewFlags(row) {
  const flags = [];
  if (!isHttpUrl(row.source_url)) flags.push('Missing or invalid official source link');
  if (!isHttpUrl(row.application_url)) flags.push('Missing or invalid application link');
  if (!opportunityCategories.normalize(row.category)) flags.push('Invalid category');
  if (!listingTypes.has(row.listing_type)) flags.push('Missing listing type');
  if (row.listing_type === 'specific_opportunity' && !row.source_is_specific_notice) flags.push('Specific official notice not confirmed');
  if (!row.official_organisation_confirmed) flags.push('Official organisation not confirmed');
  if (!row.official_source_confirmed) flags.push('Official announcement or programme page not checked');
  if (isHttpUrl(row.application_url) && !row.application_url_confirmed) flags.push('Application destination not confirmed from source');
  if (!row.eligibility_confirmed) flags.push('Eligibility not confirmed');
  if (!row.listing_type_confirmed) flags.push('Listing type not confirmed');
  if (row.deadline_status === 'requires_verification') flags.push(row.application_deadline ? 'Date requires verification' : 'Missing closing date · Date requires verification');
  if (row.deadline_status === 'confirmed' && !isIsoDate(row.application_deadline)) flags.push('Missing or invalid confirmed closing date');
  if ((row.archive_reason === 'expired' || (row.deadline_status === 'confirmed' && isIsoDate(row.application_deadline) && row.application_deadline < now().slice(0, 10)))) flags.push('Expired deadline');
  if (row.verification_status !== 'verified') flags.push('Not verified');
  if (row.archive_reason === 'legacy') flags.push('Legacy archived record requires administrator review');
  return flags;
}

function opportunityRow(row) {
  if (!row) return null;
  const flags = reviewFlags(row);
  return {
    ...row,
    category_label: opportunityCategories.label(row.category),
    eligibility: parseList(row.eligibility),
    qualifications: parseList(row.qualifications),
    documents: parseList(row.documents),
    tags: parseList(row.tags),
    is_published: row.publication_status === 'published',
    source_is_specific_notice: Boolean(row.source_is_specific_notice),
    application_url_confirmed: Boolean(row.application_url_confirmed),
    expired: row.archive_reason === 'expired'
      || (row.deadline_status === 'confirmed' && isIsoDate(row.application_deadline) && row.application_deadline < now().slice(0, 10)),
    review_flags: flags,
    review_required: flags.length > 0
  };
}

async function listOpportunities(req, res) {
  const includeAll = req.query.include_all === 'true';
  const includeExpired = req.query.include_expired === 'true';
  if (includeAll && req.user?.role !== 'admin') {
    return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Administrator access is required.' } });
  }
  let rows;
  if (includeAll) {
    rows = await db.prepare('SELECT * FROM opportunities ORDER BY application_deadline ASC, created_at DESC').all();
  } else if (includeExpired) {
    rows = await db.prepare(`
        SELECT * FROM opportunities
        WHERE archive_reason = 'expired'
          OR (publication_status = 'published' AND deadline_status = 'confirmed' AND date(application_deadline) < CURRENT_DATE)
        ORDER BY application_deadline DESC
      `).all();
  } else {
    rows = await db.prepare(`
      SELECT * FROM opportunities
      WHERE publication_status = 'published' AND verification_status = 'verified'
        AND (deadline_status = 'no_fixed_date'
          OR (deadline_status = 'confirmed' AND date(application_deadline) >= CURRENT_DATE))
      ORDER BY application_deadline ASC
    `).all();
  }
  const opportunities = rows.map(opportunityRow);
  return res.json({ success: true, data: { opportunities, total: opportunities.length } });
}

async function createOpportunity(req, res) {
  const location = req.body.location || req.body.province;
  const deadline = req.body.deadline_status === 'no_fixed_date' ? '' : req.body.closing_date || req.body.application_deadline || '';
  const duplicate = await db.prepare(`
    SELECT id FROM opportunities
    WHERE source_url IS NOT NULL AND lower(trim(source_url)) = lower(trim(?)) AND publication_status != 'archived'
  `).get(req.body.source_url);
  if (duplicate) {
    return res.status(409).json({ success: false, error: { code: 'DUPLICATE_OPPORTUNITY', message: 'An opportunity with this official source URL already exists.' } });
  }
  const opportunity = {
    id: newId(),
    title: req.body.title,
    organisation: req.body.organisation,
    source_url: req.body.source_url || null,
    application_url: req.body.application_url || null,
    minimum_qualification: req.body.minimum_qualification,
    date_checked: null,
    verification_status: 'draft',
    publication_status: 'private',
    listing_type: req.body.listing_type,
    deadline_status: req.body.deadline_status || 'requires_verification',
    source_is_specific_notice: Number(req.body.source_is_specific_notice === true),
    official_organisation_confirmed: 0,
    official_source_confirmed: 0,
    application_url_confirmed: Number(req.body.application_url_confirmed === true),
    eligibility_confirmed: 0,
    listing_type_confirmed: 0,
    review_notes: '',
    archive_reason: null,
    category: opportunityCategories.normalize(req.body.category) || req.body.category,
    location,
    province: req.body.province || location,
    closing_date: deadline,
    application_deadline: deadline,
    experience_level: req.body.experience_level || 'entry',
    description: req.body.description,
    full_description: req.body.full_description || req.body.description,
    eligibility: JSON.stringify(req.body.eligibility || []),
    qualifications: JSON.stringify(req.body.qualifications || []),
    documents: JSON.stringify(req.body.documents || []),
    application_instructions: req.body.application_instructions || '',
    stipend: req.body.stipend || '',
    date_added: now().slice(0, 10),
    tags: JSON.stringify(req.body.tags || []),
    is_published: 0,
    created_at: now()
  };
  await db.prepare(`
    INSERT INTO opportunities (
      id, title, organisation, source_url, application_url, minimum_qualification,
      date_checked, verification_status, publication_status, listing_type, deadline_status,
      source_is_specific_notice, official_organisation_confirmed, official_source_confirmed,
      application_url_confirmed, eligibility_confirmed, listing_type_confirmed, review_notes,
      archive_reason, category, location, province, closing_date,
      application_deadline, experience_level, description, full_description, eligibility,
      qualifications, documents, application_instructions, stipend,
      date_added, tags, is_published, created_at
    ) VALUES (
      @id, @title, @organisation, @source_url, @application_url, @minimum_qualification,
      @date_checked, @verification_status, @publication_status, @listing_type, @deadline_status,
      @source_is_specific_notice, @official_organisation_confirmed, @official_source_confirmed,
      @application_url_confirmed, @eligibility_confirmed, @listing_type_confirmed, @review_notes,
      @archive_reason, @category, @location, @province, @closing_date,
      @application_deadline, @experience_level, @description, @full_description, @eligibility,
      @qualifications, @documents, @application_instructions, @stipend,
      @date_added, @tags, @is_published, @created_at
    )
  `).run(opportunity);
  return res.status(201).json({ success: true, data: { opportunity: opportunityRow(opportunity) } });
}

async function updateOpportunity(req, res) {
  const existing = await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  }
  const allowed = ['title', 'organisation', 'source_url', 'application_url', 'minimum_qualification', 'description', 'full_description', 'category', 'province', 'location', 'closing_date', 'application_deadline', 'experience_level', 'eligibility', 'qualifications', 'documents', 'application_instructions', 'stipend', 'tags', 'listing_type', 'deadline_status', 'source_is_specific_notice', 'application_url_confirmed'];
  const updates = Object.fromEntries(allowed.filter((field) => req.body[field] !== undefined).map((field) => [field, ['eligibility', 'qualifications', 'documents', 'tags'].includes(field) ? JSON.stringify(req.body[field]) : req.body[field]]));
  if (updates.category !== undefined) updates.category = opportunityCategories.normalize(updates.category) || updates.category;
  for (const field of ['source_url', 'application_url']) {
    if (updates[field] === '') updates[field] = null;
  }
  for (const field of ['source_is_specific_notice', 'application_url_confirmed']) {
    if (updates[field] !== undefined) updates[field] = Number(updates[field] === true);
  }
  if (updates.province !== undefined && updates.location === undefined) updates.location = updates.province;
  if (updates.application_deadline !== undefined && updates.closing_date === undefined) updates.closing_date = updates.application_deadline;
  if (updates.closing_date !== undefined && updates.application_deadline === undefined) updates.application_deadline = updates.closing_date;
  if (updates.deadline_status === 'no_fixed_date') {
    updates.closing_date = '';
    updates.application_deadline = '';
  } else if ((updates.closing_date !== undefined || updates.application_deadline !== undefined) && updates.deadline_status === undefined) {
    updates.deadline_status = 'requires_verification';
  }
  if (updates.source_url !== undefined && updates.source_url !== existing.source_url) updates.source_is_specific_notice = 0;
  if (updates.application_url !== undefined && updates.application_url !== existing.application_url) updates.application_url_confirmed = 0;
  if (updates.listing_type !== undefined && updates.listing_type !== existing.listing_type) updates.source_is_specific_notice = 0;
  if (updates.source_url !== undefined) {
    const duplicate = await db.prepare(`
      SELECT id FROM opportunities
      WHERE source_url IS NOT NULL AND lower(trim(source_url)) = lower(trim(?)) AND id != ? AND publication_status != 'archived'
    `).get(updates.source_url, req.params.id);
    if (duplicate) {
      return res.status(409).json({ success: false, error: { code: 'DUPLICATE_OPPORTUNITY', message: 'An opportunity with this official source URL already exists.' } });
    }
  }
  updates.verification_status = 'draft';
  updates.publication_status = 'private';
  updates.archive_reason = null;
  updates.date_checked = null;
  updates.is_published = 0;
  updates.official_organisation_confirmed = 0;
  updates.official_source_confirmed = 0;
  updates.application_url_confirmed = 0;
  updates.eligibility_confirmed = 0;
  updates.listing_type_confirmed = 0;
  updates.review_notes = '';
  const assignments = Object.keys(updates).map((field) => `${field} = @${field}`).join(', ');
  const result = await db.prepare(`UPDATE opportunities SET ${assignments} WHERE id = @id`).run({ ...updates, id: req.params.id });
  if (!result.changes) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  }
  const opportunity = opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id));
  return res.json({ success: true, data: { opportunity } });
}

async function deleteOpportunity(req, res) {
  const result = await db.prepare("UPDATE opportunities SET is_published = 0, publication_status = 'archived', archive_reason = 'administrator' WHERE id = ?").run(req.params.id);
  if (!result.changes) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  }
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

async function archiveOpportunity(req, res) {
  return deleteOpportunity(req, res);
}

async function restoreOpportunity(req, res) {
  const result = await db.prepare(`
    UPDATE opportunities
    SET is_published = 0, publication_status = 'private', verification_status = 'draft',
        archive_reason = NULL, date_checked = NULL,
        official_organisation_confirmed = 0, official_source_confirmed = 0,
        application_url_confirmed = 0, eligibility_confirmed = 0, listing_type_confirmed = 0,
        review_notes = ''
    WHERE id = ? AND publication_status = 'archived'
  `).run(req.params.id);
  if (!result.changes) {
    const opportunity = await db.prepare('SELECT id FROM opportunities WHERE id = ?').get(req.params.id);
    if (!opportunity) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only archived opportunities can be restored.' } });
  }
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

async function permanentlyDeleteOpportunity(req, res) {
  const opportunity = await db.prepare('SELECT id FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  const references = await db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM applications WHERE opportunity_id = ?) AS applications,
      (SELECT COUNT(*) FROM saved_opportunities WHERE opportunity_id = ?) AS saved_opportunities
  `).get(req.params.id, req.params.id);
  if (references.applications || references.saved_opportunities) {
    return res.status(409).json({
      success: false,
      error: { code: 'OPPORTUNITY_HAS_REFERENCES', message: 'This opportunity has saved or application records. Archive it instead.', details: references }
    });
  }
  await db.prepare('DELETE FROM opportunities WHERE id = ?').run(req.params.id);
  return res.json({ success: true, data: { message: 'Opportunity permanently deleted.' } });
}

async function saveOpportunityReview(req, res) {
  const opportunity = await db.prepare('SELECT id, publication_status FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  if (opportunity.publication_status === 'archived') {
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Restore this opportunity before editing its review.' } });
  }
  const allowed = [
    'official_organisation_confirmed', 'official_source_confirmed', 'application_url_confirmed',
    'eligibility_confirmed', 'listing_type_confirmed', 'deadline_status', 'review_notes'
  ];
  const values = Object.fromEntries(allowed.filter((field) => req.body[field] !== undefined).map((field) => [
    field,
    field === 'review_notes' ? req.body[field].trim()
      : field === 'deadline_status' ? req.body[field]
        : Number(req.body[field] === true)
  ]));
  if (values.deadline_status === 'no_fixed_date') {
    values.closing_date = '';
    values.application_deadline = '';
  }
  if (!Object.keys(values).length) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Provide checklist values or review notes.' } });
  }
  const assignments = Object.keys(values).map((field) => `${field} = @${field}`).join(', ');
  await db.prepare(`UPDATE opportunities SET ${assignments} WHERE id = @id`).run({ ...values, id: req.params.id });
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

async function verifyOpportunity(req, res) {
  const opportunity = await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  }
  if (opportunity.publication_status !== 'private' || opportunity.verification_status !== 'pending_verification') {
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only opportunities pending verification can be verified.' } });
  }
  const today = now().slice(0, 10);
  if (!isHttpUrl(opportunity.source_url) || !isHttpUrl(opportunity.application_url) || !opportunity.application_url_confirmed
    || !opportunityCategories.normalize(opportunity.category) || !listingTypes.has(opportunity.listing_type)
    || (opportunity.listing_type === 'specific_opportunity' && !opportunity.source_is_specific_notice)
    || !opportunity.official_organisation_confirmed || !opportunity.official_source_confirmed
    || !opportunity.eligibility_confirmed || !opportunity.listing_type_confirmed
    || opportunity.deadline_status === 'requires_verification'
    || (opportunity.deadline_status === 'confirmed' && (!isIsoDate(opportunity.application_deadline) || opportunity.application_deadline < today))
    || (opportunity.deadline_status === 'no_fixed_date' && opportunity.application_deadline)
    || !opportunity.minimum_qualification
    || !parseList(opportunity.eligibility).length
  ) {
    return res.status(400).json({ success: false, error: { code: 'NOT_VERIFIABLE', message: 'Verification requires valid official links, confirmed source instructions, a supported category and listing type, eligibility, minimum qualification, and a confirmed future date or an explicit no-fixed-date setting.' } });
  }
  const duplicate = await db.prepare(`
    SELECT id FROM opportunities
    WHERE source_url IS NOT NULL AND lower(trim(source_url)) = lower(trim(?)) AND id != ? AND publication_status != 'archived'
  `).get(opportunity.source_url, opportunity.id);
  if (duplicate) {
    return res.status(409).json({ success: false, error: { code: 'DUPLICATE_OPPORTUNITY', message: 'An opportunity with this official source URL already exists.' } });
  }
  await db.prepare("UPDATE opportunities SET verification_status = 'verified', date_checked = ?, publication_status = 'private', is_published = 0 WHERE id = ?")
    .run(now(), opportunity.id);
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(opportunity.id)) } });
}

async function submitOpportunityForVerification(req, res) {
  const opportunity = await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  const submissionFlags = [];
  if (!isHttpUrl(opportunity.source_url)) submissionFlags.push('Add an HTTP(S) official source URL.');
  if (!isHttpUrl(opportunity.application_url)) submissionFlags.push('Add an HTTP(S) application or programme URL.');
  if (!opportunityCategories.normalize(opportunity.category)) submissionFlags.push('Choose a supported category.');
  if (!listingTypes.has(opportunity.listing_type)) submissionFlags.push('Choose a listing type.');
  if (opportunity.listing_type === 'specific_opportunity' && !opportunity.source_is_specific_notice) submissionFlags.push('Confirm this is a specific official opportunity announcement.');
  if (!opportunity.minimum_qualification || !parseList(opportunity.eligibility).length) submissionFlags.push('Add minimum qualification and eligibility information.');
  if (submissionFlags.length) {
    return res.status(400).json({ success: false, error: { code: 'INCOMPLETE_OPPORTUNITY', message: 'Complete required opportunity information before submitting for review.', details: submissionFlags } });
  }
  const result = await db.prepare("UPDATE opportunities SET verification_status = 'pending_verification' WHERE id = ? AND verification_status = 'draft' AND publication_status = 'private'")
    .run(req.params.id);
  if (!result.changes) {
    const opportunity = await db.prepare('SELECT verification_status FROM opportunities WHERE id = ?').get(req.params.id);
    if (!opportunity) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
    }
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only drafts can be submitted for verification.' } });
  }
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

async function rejectOpportunity(req, res) {
  const result = await db.prepare("UPDATE opportunities SET is_published = 0, publication_status = 'private', verification_status = 'rejected', date_checked = NULL WHERE id = ? AND verification_status = 'pending_verification' AND publication_status = 'private'")
    .run(req.params.id);
  if (!result.changes) {
    const opportunity = await db.prepare('SELECT verification_status FROM opportunities WHERE id = ?').get(req.params.id);
    if (!opportunity) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
    }
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only opportunities pending verification can be rejected.' } });
  }
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

async function publishOpportunity(req, res) {
  const opportunity = await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
  }
  const flags = reviewFlags(opportunity).filter((flag) => flag !== 'Not verified');
  if (opportunity.verification_status !== 'verified' || opportunity.publication_status !== 'private' || flags.length) {
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only verified, complete opportunities with confirmed source details can be published.', details: flags } });
  }
  await db.prepare("UPDATE opportunities SET publication_status = 'published', archive_reason = NULL, is_published = 1 WHERE id = ?")
    .run(opportunity.id);
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(opportunity.id)) } });
}

async function expireOpportunity(req, res) {
  const result = await db.prepare("UPDATE opportunities SET is_published = 0, publication_status = 'archived', archive_reason = 'expired' WHERE id = ? AND publication_status = 'published'")
    .run(req.params.id);
  if (!result.changes) {
    const opportunity = await db.prepare('SELECT verification_status FROM opportunities WHERE id = ?').get(req.params.id);
    if (!opportunity) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Opportunity was not found.' } });
    }
    return res.status(409).json({ success: false, error: { code: 'INVALID_OPPORTUNITY_STATUS', message: 'Only published opportunities can be expired.' } });
  }
  return res.json({ success: true, data: { opportunity: opportunityRow(await db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id)) } });
}

module.exports = { archiveOpportunity, createOpportunity, deleteOpportunity, expireOpportunity, listOpportunities, opportunityRow, permanentlyDeleteOpportunity, publishOpportunity, rejectOpportunity, restoreOpportunity, saveOpportunityReview, submitOpportunityForVerification, updateOpportunity, verifyOpportunity };
