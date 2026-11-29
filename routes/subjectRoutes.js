const express = require('express')
const auth = require('../middleware/auth')
const requireRole = require('../middleware/requireRole')
const {
    createSubject,
    listSubjects,
    getSubject,
    getMySubjects,
    getSubjectsForStudent,
    updateSubject,
    deleteSubject,
} = require('../controllers/subjectController')

const router = express.Router()

router.get('/', auth, listSubjects)
router.get('/mine', auth, requireRole('teacher'), getMySubjects)           // teacher's own subjects
router.get('/for-student', auth, getSubjectsForStudent) // student's class+division subjects
router.get('/:id', auth, getSubject)
router.post('/', auth, requireRole('admin'), createSubject)
router.put('/:id', auth, requireRole('admin'), updateSubject)
router.delete('/:id', auth, requireRole('admin'), deleteSubject)

module.exports = router
