const jwt = require('jsonwebtoken')
const User = require('../models/User')

const getCookieToken = (req) => {
    const cookieHeader = req.headers.cookie
    if (!cookieHeader) return null
    const pairs = cookieHeader.split(';')
    for (const pair of pairs) {
        const idx = pair.indexOf('=')
        if (idx === -1) continue
        const key = pair.slice(0, idx).trim()
        if (key === 'edutrack_token') {
            return decodeURIComponent(pair.slice(idx + 1).trim())
        }
    }
    return null
}

const auth = async (req, res, next) => {
    const header = req.headers.authorization || ''
    let token = header.startsWith('Bearer ') ? header.slice(7) : null

    // Fallback: accept token from query string (for file view in new tab)
    if (!token && req.query.token) {
        token = req.query.token
    }

    // Fallback: accept token from 7-day HttpOnly cookie
    let fromCookie = false
    if (!token) {
        token = getCookieToken(req)
        fromCookie = Boolean(token)
    }

    if (!token) {
        return res.status(401).json({ message: 'Missing auth token' })
    }

    // CSRF guard for cookie-authenticated state-changing requests
    if (fromCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const allowedOrigins = (process.env.CLIENT_URL || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        const origin = req.headers.origin
        if (allowedOrigins.length > 0 && origin && !allowedOrigins.includes(origin)) {
            return res.status(403).json({ message: 'Cross-site request blocked' })
        }
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        const user = await User.findById(decoded.id).select('role email isActive').lean()
        if (!user || !user.isActive) {
            return res.status(401).json({ message: 'Account is inactive or no longer exists' })
        }

        req.user = {
            id: String(user._id),
            email: user.email,
            role: user.role,
        }
        return next()
    } catch (error) {
        return res.status(401).json({ message: 'Invalid or expired token' })
    }
}

module.exports = auth
