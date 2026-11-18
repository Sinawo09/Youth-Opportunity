const { body, param, query } = require('express-validator');

const requestId = param('id').isUUID().withMessage('A valid request UUID is required.');

const listRequestRules = [
  query('search').optional().trim().isLength({ max: 200 }).withMessage('Search must be 200 characters or fewer.'),
  query('status').optional().isIn(['pending', 'in_review', 'approved', 'rejected']).withMessage('Choose a valid request status.'),
  query('priority').optional().isIn(['low', 'normal', 'high', 'urgent']).withMessage('Choose a valid request priority.'),
  query('assigned').optional().isIn(['mine', 'unassigned', 'all']).withMessage('Choose mine, unassigned, or all assignments.')
];

const createRequestRules = [
  body('title').trim().isLength({ min: 3, max: 160 }).withMessage('Title must be between 3 and 160 characters.'),
  body('description').trim().isLength({ min: 10, max: 5000 }).withMessage('Description must be between 10 and 5000 characters.'),
  body('category').trim().isLength({ min: 1, max: 80 }).withMessage('Category is required.'),
  body('status').not().exists().withMessage('Request status is assigned by the server.'),
  body('user_id').not().exists().withMessage('The request owner is taken from your signed-in account.')
];

const updateRequestRules = [
  requestId,
  body().custom((value) => {
    if (!value || !['title', 'description', 'category'].some((key) => Object.hasOwn(value, key))) {
      throw new Error('Provide at least one editable request field.');
    }
    return true;
  }),
  body('title').optional().trim().isLength({ min: 3, max: 160 }).withMessage('Title must be between 3 and 160 characters.'),
  body('description').optional().trim().isLength({ min: 10, max: 5000 }).withMessage('Description must be between 10 and 5000 characters.'),
  body('category').optional().trim().isLength({ min: 1, max: 80 }).withMessage('Category is required.'),
  body('status').not().exists().withMessage('Only administrators may review requests.'),
  body('user_id').not().exists().withMessage('Request ownership cannot be changed.')
];

const reviewRequestRules = [
  requestId,
  body('status').isIn(['pending', 'in_review', 'approved', 'rejected']).withMessage('Choose a valid request status.')
];

const assignmentRules = [
  requestId,
  body('assigned_to').custom((value) => {
    if (value !== null && (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))) {
      throw new Error('Choose a valid support team member or leave the request unassigned.');
    }
    return true;
  })
];

const priorityRules = [
  requestId,
  body('priority').isIn(['low', 'normal', 'high', 'urgent']).withMessage('Choose a valid request priority.')
];

const resolutionRules = [
  requestId,
  body('resolution').trim().isLength({ min: 1, max: 5000 }).withMessage('Resolution must be between 1 and 5000 characters.')
];

const updateRules = [
  requestId,
  body('content').trim().isLength({ min: 1, max: 4000 }).withMessage('Update must be between 1 and 4000 characters.'),
  body('visibility').isIn(['public', 'internal']).withMessage('Choose public or internal visibility.')
];

module.exports = {
  assignmentRules,
  createRequestRules,
  listRequestRules,
  priorityRules,
  requestId,
  resolutionRules,
  reviewRequestRules,
  updateRequestRules,
  updateRules
};