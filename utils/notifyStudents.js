const User = require('../models/User')
const Notification = require('../models/Notification')
const { sendPush, isPushReady } = require('./push')

/**
 * Create in-app notifications for all students in a given class+division.
 *
 * @param {Object} options
 * @param {string}   options.title        - Notification title
 * @param {string}   options.message      - Notification body
 * @param {string}   options.type         - 'assignment' | 'material' | 'notice' | 'reminder' | 'general'
 * @param {string}   options.relatedId    - MongoDB ObjectId of the related document (optional)
 * @param {string}   options.relatedModel - Model name e.g. 'Assignment', 'Material', 'Notice' (optional)
 * @param {string[]} options.classes      - Array of class values e.g. ['SY'] or ['SY','TY']
 * @param {string[]} options.divisions    - Array of division values e.g. ['A'] or ['A','B']
 */
const notifyStudents = async ({
    title,
    message,
    type = 'general',
    relatedId = null,
    relatedModel = '',
    classes = [],
    divisions = [],
}) => {
    try {
        // Build student query
        const studentQuery = { role: 'student', isActive: true }

        // If classes are specified, filter by them; otherwise notify all classes
        if (classes.length > 0) {
            studentQuery.class = { $in: classes }
        }

        // If divisions are specified, filter by them; otherwise notify all divisions
        if (divisions.length > 0) {
            studentQuery.division = { $in: divisions }
        }

        const students = await User.find(studentQuery).select('_id pushSubscriptions').lean()

        if (students.length === 0) return

        // Bulk-create notifications for all matching students
        const notifications = students.map((student) => ({
            userId: student._id,
            title,
            message,
            type,
            read: false,
            relatedId,
            relatedModel,
        }))

        await Notification.insertMany(notifications, { ordered: false })

        // Also dispatch browser push notifications to subscribed students
        if (!isPushReady()) {
            console.warn('⚠️ Push notifications skipped: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not configured on server')
        } else {
            const portalUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim()
            const pushPayload = {
                title,
                body: message,
                url: portalUrl,
            }
            const pushPromises = []
            for (const student of students) {
                for (const sub of student.pushSubscriptions || []) {
                    pushPromises.push(
                        sendPush(sub, pushPayload).catch(async (err) => {
                            const status = err.statusCode || err.message
                            console.error(`❌ Push failed for student ${student._id}:`, status, err.body || '')
                            // Remove expired/unregistered subscriptions
                            if (err.statusCode === 404 || err.statusCode === 410) {
                                await User.updateOne(
                                    { _id: student._id },
                                    { $pull: { pushSubscriptions: { endpoint: sub.endpoint } } }
                                ).catch(() => null)
                            }
                            return null
                        })
                    )
                }
            }
            console.log(`🔔 Push dispatch: ${pushPromises.length} subscription(s) across ${students.length} student(s)`)
            if (pushPromises.length > 0) {
                Promise.all(pushPromises).catch(() => null)
            }
        }
    } catch (error) {
        // Log but don't throw — notifications should not break the main flow
        console.error('Failed to create student notifications:', error.message)
    }
}

module.exports = { notifyStudents }
