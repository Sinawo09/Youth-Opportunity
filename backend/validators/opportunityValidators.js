const { body, param } = require('express-validator');
const opportunityCategories = require('../../js/opportunity-categories');

const opportunityId = param('id').isUUID().withMessage('A valid opportunity UUID is required.');
const webUrl = { protocols: ['http', 'https'], require_protocol: true };
const categories = opportunityCategories.categories.map((category) => category.value);
const listingTypes = ['specific_opportunity', 'ongoing_programme', 'opportunity_platform'];
const createOpportunityRules = [
  body('title').trim().isLength({ min: 3, max: 180 }).withMessage('Title must be between 3 and 180 characters.'),
  body('organisation').trim().isLength({ min: 2, max: 180 }).withMessage('Organisation is required.'),
  body('description').trim().isLength({ min: 10, max: 10000 }).withMessage('Description must be between 10 and 10000 characters.'),
  body('category').customSanitizer(opportunityCategories.normalize).isIn(categories).withMessage('Choose a supported opportunity category.'),
  body('listing_type').isIn(listingTypes).withMessage('Choose a supported listing type.'),
  body('province').trim().isLength({ min: 2, max: 80 }).withMessage('Province is required.'),
  body('application_deadline').optional({ checkFalsy: true }).isISO8601({ strict: true, strictSeparator: true }).withMessage('Use an ISO date for the application deadline.'),
  body('source_url').optional({ checkFalsy: true }).isURL(webUrl).withMessage('Enter an HTTP(S) official notice or programme URL.'),
  body('application_url').optional({ checkFalsy: true }).isURL(webUrl).withMessage('Enter an HTTP(S) direct application URL.'),
  body('deadline_status').optional().isIn(['requires_verification', 'confirmed', 'no_fixed_date']).withMessage('Choose a supported closing-date status.'),
  body('source_is_specific_notice').optional().isBoolean({ strict: true }),
  body('application_url_confirmed').optional().isBoolean({ strict: true }),
  body('minimum_qualification').trim().isLength({ min: 2, max: 300 }).withMessage('Minimum qualification is required.'),
  body('eligibility').isArray({ min: 1, max: 30 }).withMessage('Add eligibility requirements from the official notice.'),
  body('qualifications').optional().isArray({ max: 30 }).withMessage('Qualifications must be a list.'),
  body('documents').optional().isArray({ max: 30 }).withMessage('Documents must be a list.'),
  body('is_published').not().exists().withMessage('Opportunities can only be published through the publish action.')
];

const updateOpportunityRules = [
  opportunityId,
  body().custom((value) => {
    const fields = ['title', 'organisation', 'source_url', 'application_url', 'minimum_qualification', 'description', 'full_description', 'category', 'province', 'location', 'closing_date', 'application_deadline', 'experience_level', 'eligibility', 'qualifications', 'documents', 'application_instructions', 'stipend', 'tags', 'listing_type', 'deadline_status', 'source_is_specific_notice', 'application_url_confirmed'];
    if (!value || !Object.keys(value).some((key) => fields.includes(key))) throw new Error('Provide at least one opportunity field.');
    return true;
  }),
  body('title').optional().trim().isLength({ min: 3, max: 180 }).withMessage('Title must be between 3 and 180 characters.'),
  body('organisation').optional().trim().isLength({ min: 2, max: 180 }).withMessage('Organisation is required.'),
  body('description').optional().trim().isLength({ min: 10, max: 10000 }).withMessage('Description must be between 10 and 10000 characters.'),
  body('category').optional().customSanitizer(opportunityCategories.normalize).isIn(categories).withMessage('Choose a supported opportunity category.'),
  body('listing_type').optional().isIn(listingTypes).withMessage('Choose a supported listing type.'),
  body('province').optional().trim().isLength({ min: 2, max: 80 }).withMessage('Province is required.'),
  body('application_deadline').optional({ checkFalsy: true }).isISO8601({ strict: true, strictSeparator: true }).withMessage('Use an ISO date for the application deadline.'),
  body('closing_date').optional({ checkFalsy: true }).isISO8601({ strict: true, strictSeparator: true }).withMessage('Use an ISO date for the closing date.'),
  body('source_url').optional({ checkFalsy: true }).isURL(webUrl).withMessage('Enter a valid HTTP(S) official opportunity URL.'),
  body('application_url').optional({ checkFalsy: true }).isURL(webUrl).withMessage('Enter a valid HTTP(S) direct application URL.'),
  body('deadline_status').optional().isIn(['requires_verification', 'confirmed', 'no_fixed_date']).withMessage('Choose a supported closing-date status.'),
  body('source_is_specific_notice').optional().isBoolean({ strict: true }),
  body('application_url_confirmed').optional().isBoolean({ strict: true }),
  body('minimum_qualification').optional().trim().isLength({ min: 2, max: 300 }).withMessage('Minimum qualification is required.'),
  body('eligibility').optional().isArray({ max: 30 }).withMessage('Eligibility must be a list of requirements.'),
  body('qualifications').optional().isArray({ max: 30 }).withMessage('Qualifications must be a list.'),
  body('documents').optional().isArray({ max: 30 }).withMessage('Documents must be a list.')
];

const verifyOpportunityRules = [
  opportunityId,
  body('confirmed').custom((value) => value === true).withMessage('Confirm that you checked the official listing and application pages.')
];

const reviewOpportunityRules = [
  opportunityId,
  body('official_organisation_confirmed').optional().isBoolean({ strict: true }),
  body('official_source_confirmed').optional().isBoolean({ strict: true }),
  body('application_url_confirmed').optional().isBoolean({ strict: true }),
  body('eligibility_confirmed').optional().isBoolean({ strict: true }),
  body('listing_type_confirmed').optional().isBoolean({ strict: true }),
  body('deadline_status').optional().isIn(['requires_verification', 'confirmed', 'no_fixed_date']).withMessage('Choose a supported closing-date status.'),
  body('review_notes').optional().isString().isLength({ max: 5000 }).withMessage('Review notes must be 5000 characters or fewer.')
];

module.exports = { createOpportunityRules, opportunityId, reviewOpportunityRules, updateOpportunityRules, verifyOpportunityRules };