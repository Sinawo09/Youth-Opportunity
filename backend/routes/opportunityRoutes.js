const express = require('express');
const opportunityController = require('../controllers/opportunityController');
const asyncHandler = require('../middleware/asyncHandler');
const { authenticate, authorize, optionalAuthenticate } = require('../middleware/auth');
const validate = require('../middleware/validation');
const { createOpportunityRules, opportunityId, reviewOpportunityRules, updateOpportunityRules, verifyOpportunityRules } = require('../validators/opportunityValidators');

const router = express.Router();
router.get('/', optionalAuthenticate, asyncHandler(opportunityController.listOpportunities));
router.post('/', authenticate, authorize('admin'), createOpportunityRules, validate, asyncHandler(opportunityController.createOpportunity));
router.post('/:id/submit', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.submitOpportunityForVerification));
router.patch('/:id/review', authenticate, authorize('admin'), reviewOpportunityRules, validate, asyncHandler(opportunityController.saveOpportunityReview));
router.post('/:id/verify', authenticate, authorize('admin'), verifyOpportunityRules, validate, asyncHandler(opportunityController.verifyOpportunity));
router.post('/:id/publish', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.publishOpportunity));
router.post('/:id/reject', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.rejectOpportunity));
router.post('/:id/expire', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.expireOpportunity));
router.post('/:id/archive', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.archiveOpportunity));
router.post('/:id/restore', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.restoreOpportunity));
router.delete('/:id/permanent', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.permanentlyDeleteOpportunity));
router.patch('/:id', authenticate, authorize('admin'), updateOpportunityRules, validate, asyncHandler(opportunityController.updateOpportunity));
router.delete('/:id', authenticate, authorize('admin'), opportunityId, validate, asyncHandler(opportunityController.deleteOpportunity));

module.exports = router;