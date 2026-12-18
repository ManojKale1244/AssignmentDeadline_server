const express = require('express')
const multer = require('multer')
const rateLimit = require('express-rate-limit')
const {
    sendRegistrationOtp,
    verifyRegistrationOtp,
    login,
    logout,
    me,
    updateProfile,
    uploadProfilePhoto,
} = require('../controllers/authController')
const auth = require('../middleware/auth')

const router = express.Router()

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
})

const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many OTP requests. Please try again later.' },
})

const avatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (file.mimetype?.startsWith('image/')) {
            cb(null, true)
        } else {
            cb(new Error('Only image files are allowed'))
        }
    },
})

// OTP Registration flow (students only)
router.post('/register/send-otp', otpLimiter, sendRegistrationOtp)
router.post('/register/verify-otp', verifyRegistrationOtp)

// Standard auth routes
router.post('/login', loginLimiter, login)
router.post('/logout', logout)
router.get('/me', auth, me)
router.put('/profile', auth, updateProfile)
router.post('/profile/avatar', auth, avatarUpload.single('photo'), uploadProfilePhoto)

module.exports = router

