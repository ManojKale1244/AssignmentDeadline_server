const express = require('express')
const auth = require('../middleware/auth')
const requireRole = require('../middleware/requireRole')
const { createEssay, listEssays } = require('../controllers/essayController')

const router = express.Router()

router.get('/', auth, listEssays)
router.post('/', auth, requireRole('teacher', 'admin'), createEssay)

module.exports = router
