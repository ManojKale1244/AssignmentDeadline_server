const express = require('express')
const auth = require('../middleware/auth')
const requireRole = require('../middleware/requireRole')
const { createDepartment, listDepartments } = require('../controllers/departmentController')

const router = express.Router()

// Public route — used by the registration page (no token needed)
router.get('/public', listDepartments)

router.get('/', auth, listDepartments)
router.post('/', auth, requireRole('admin'), createDepartment)

module.exports = router
