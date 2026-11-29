const express = require('express')
const auth = require('../middleware/auth')
const requireRole = require('../middleware/requireRole')
const { createNotice, listNotices } = require('../controllers/noticeController')

const router = express.Router()

router.get('/', auth, listNotices)
router.post('/', auth, requireRole('teacher', 'admin'), createNotice)

module.exports = router
