const express = require('express')
const multer = require('multer')
const auth = require('../middleware/auth')
const requireRole = require('../middleware/requireRole')
const {
    createAssignment,
    listAssignments,
    getAssignment,
    updateAssignment,
    deleteAssignment,
} = require('../controllers/assignmentController')

const ALLOWED_MIMETYPES = [
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
]

const router = express.Router()
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 30 * 1024 * 1024 }, // 30 MB max
    fileFilter: (req, file, cb) => {
        if (!ALLOWED_MIMETYPES.includes(file.mimetype)) {
            return cb(new Error('Only PDF, PPT, DOC, PNG, and JPG files are allowed'), false)
        }
        cb(null, true)
    },
})

router.get('/', auth, listAssignments)
router.get('/:id', auth, getAssignment)
router.post('/', auth, requireRole('teacher', 'admin'), upload.single('file'), createAssignment)
router.put('/:id', auth, requireRole('teacher', 'admin'), upload.single('file'), updateAssignment)
router.delete('/:id', auth, requireRole('teacher', 'admin'), deleteAssignment)

module.exports = router
