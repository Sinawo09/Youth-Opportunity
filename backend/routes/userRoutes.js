const express = require('express');
const userController = require('../controllers/userController');
const asyncHandler = require('../middleware/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);
router.get('/', authorize('admin'), asyncHandler(userController.listUsers));
router.patch('/:id/role', asyncHandler(userController.forbidRoleChange));

module.exports = router;