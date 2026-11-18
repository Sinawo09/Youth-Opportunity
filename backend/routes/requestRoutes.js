const express = require('express');
const requestController = require('../controllers/requestController');
const asyncHandler = require('../middleware/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validation');
const {
  assignmentRules, createRequestRules, listRequestRules, priorityRules, requestId,
  resolutionRules, reviewRequestRules, updateRequestRules, updateRules
} = require('../validators/requestValidators');

const router = express.Router();
router.use(authenticate);
const supportTeam = authorize('admin', 'staff');
router.get('/mine', asyncHandler(requestController.listMyRequests));
router.get('/notifications', supportTeam, asyncHandler(requestController.listNotifications));
router.get('/staff', authorize('admin'), asyncHandler(requestController.listStaff));
router.get('/:id/history', supportTeam, requestId, validate, asyncHandler(requestController.listHistory));
router.get('/', listRequestRules, validate, asyncHandler(requestController.listRequests));
router.post('/', createRequestRules, validate, asyncHandler(requestController.createRequest));
router.patch('/:id/review', supportTeam, reviewRequestRules, validate, asyncHandler(requestController.reviewRequest));
router.patch('/:id/assignment', authorize('admin'), assignmentRules, validate, asyncHandler(requestController.assignRequest));
router.patch('/:id/priority', supportTeam, priorityRules, validate, asyncHandler(requestController.updatePriority));
router.patch('/:id/resolution', supportTeam, resolutionRules, validate, asyncHandler(requestController.updateResolution));
router.post('/:id/updates', updateRules, validate, asyncHandler(requestController.addUpdate));
router.patch('/:id', updateRequestRules, validate, asyncHandler(requestController.updateRequest));
router.delete('/:id', requestId, validate, asyncHandler(requestController.deleteRequest));

module.exports = router;