const Assignment = require('../models/Assignment')
const User = require('../models/User')
const { uploadBuffer, deleteAsset } = require('../utils/r2')
const { queueAssignmentReminders, REMINDER_TYPES } = require('../utils/reminders')
const { logActivity } = require('../utils/activityLog')

const mapAttachment = (file, result) => ({
    url: result.url,
    publicId: result.key,
    fileType: result.format || file.mimetype || '',
})

const createAssignment = async (req, res, next) => {
    try {
        const { title, description, subjectId, class: assignmentClass, division, deadline } =
            req.body

        if (!title || !subjectId || !assignmentClass || !division) {
            return res.status(400).json({
                message: 'Title, subject, class, and division required',
            })
        }

        let attachment = {}
        const upload = req.file || req.files?.[0]
        if (upload) {
            const result = await uploadBuffer(upload.buffer, {
                folder: 'edutrack/assignments',
                originalname: upload.originalname,
                mimetype: upload.mimetype,
            })
            attachment = mapAttachment(upload, result)
        }

        const assignment = await Assignment.create({
            title,
            description: description || '',
            subjectId,
            class: assignmentClass,
            division,
            deadline: deadline ? new Date(deadline) : null,
            attachment,
            createdBy: req.user.id,
            remindersSet: REMINDER_TYPES.map((type) => ({ type, sent: false })),
        })

        const creator = await User.findById(req.user.id)
        await queueAssignmentReminders(assignment, creator)
        await logActivity(req.user.id, 'create', 'Assignment', assignment._id)

        res.status(201).json({ assignment })
    } catch (error) {
        next(error)
    }
}

const listAssignments = async (req, res, next) => {
    try {
        const { subjectId, class: assignmentClass, division, q } = req.query
        const query = {}

        if (subjectId) query.subjectId = subjectId
        if (assignmentClass) query.class = assignmentClass
        if (division) query.division = division
        if (q) {
            const escaped = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            const regex = new RegExp(escaped, 'i')
            query.$or = [{ title: regex }, { description: regex }]
        }

        const assignments = await Assignment.find(query)
            .populate('subjectId', 'name code')
            .sort({ deadline: 1 })
            .limit(200)

        res.json({ assignments })
    } catch (error) {
        next(error)
    }
}

const getAssignment = async (req, res, next) => {
    try {
        const assignment = await Assignment.findById(req.params.id).populate(
            'subjectId',
            'name code class division'
        )
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' })
        }

        if (req.user.role === 'student') {
            const student = await User.findById(req.user.id).select('class division').lean()
            if (!student || assignment.class !== student.class || assignment.division !== student.division) {
                return res.status(403).json({ message: 'Access denied' })
            }
        }

        res.json({ assignment })
    } catch (error) {
        next(error)
    }
}

const updateAssignment = async (req, res, next) => {
    try {
        const { title, description, subjectId, class: assignmentClass, division, deadline } =
            req.body

        const assignment = await Assignment.findById(req.params.id)
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' })
        }

        if (req.user.role !== 'admin' && String(assignment.createdBy) !== req.user.id) {
            return res.status(403).json({ message: 'Access denied: you do not own this assignment' })
        }

        if (title !== undefined) assignment.title = title
        if (description !== undefined) assignment.description = description
        if (subjectId !== undefined) assignment.subjectId = subjectId
        if (assignmentClass !== undefined) assignment.class = assignmentClass
        if (division !== undefined) assignment.division = division
        if (deadline !== undefined) assignment.deadline = deadline ? new Date(deadline) : null

        const upload = req.file || req.files?.[0]
        if (upload) {
            if (assignment.attachment?.publicId) {
                await deleteAsset(assignment.attachment.publicId)
            }
            const result = await uploadBuffer(upload.buffer, {
                folder: 'edutrack/assignments',
                originalname: upload.originalname,
                mimetype: upload.mimetype,
            })
            assignment.attachment = mapAttachment(upload, result)
        }

        await assignment.save()
        await logActivity(req.user.id, 'update', 'Assignment', assignment._id)

        res.json({ assignment })
    } catch (error) {
        next(error)
    }
}

const deleteAssignment = async (req, res, next) => {
    try {
        const assignment = await Assignment.findById(req.params.id)
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' })
        }

        if (req.user.role !== 'admin' && String(assignment.createdBy) !== req.user.id) {
            return res.status(403).json({ message: 'Access denied: you do not own this assignment' })
        }

        if (assignment.attachment?.publicId) {
            await deleteAsset(assignment.attachment.publicId)
        }

        await assignment.deleteOne()
        await logActivity(req.user.id, 'delete', 'Assignment', assignment._id)

        res.json({ message: 'Assignment deleted' })
    } catch (error) {
        next(error)
    }
}

module.exports = {
    createAssignment,
    listAssignments,
    getAssignment,
    updateAssignment,
    deleteAssignment,
}
