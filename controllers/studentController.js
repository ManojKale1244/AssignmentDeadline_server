const Assignment = require('../models/Assignment')
const Material = require('../models/Material')
const Notice = require('../models/Notice')
const Essay = require('../models/Essay')
const Subject = require('../models/Subject')
const { proxyFile, buildFilename } = require('../utils/fileProxy')

const checkStudent = (req, res, next) => {
    if (req.user.role !== 'student') {
        return res.status(403).json({ message: 'Student access required' })
    }
    next()
}

const buildSemesterFilter = (semester) => {
    const sem = semester || 'Semester-I'
    return sem === 'Semester-I'
        ? { $or: [{ semester: 'Semester-I' }, { semester: { $exists: false } }, { semester: null }, { semester: '' }] }
        : { semester: sem }
}

const getStudentSemesterSubjectIds = async (user) => {
    const subjects = await Subject.find({
        class: user.class,
        division: user.division,
        ...buildSemesterFilter(user.semester),
    })
        .select('_id')
        .lean()
    return subjects.map((s) => s._id)
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────

const getStudentDashboard = async (req, res, next) => {
    try {
        const user = req.fullUser

        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const tomorrow = new Date(today)
        tomorrow.setDate(tomorrow.getDate() + 1)

        const classFilter = { class: user.class, division: user.division }
        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)
        const semesterScope = { ...classFilter, subjectId: { $in: semesterSubjectIds } }

        const [upcomingDeadlines, todayWork, totalAssignments, totalMaterials] = await Promise.all([
            Assignment.find({ ...semesterScope, deadline: { $gte: today } })
                .populate('subjectId', 'name code')
                .sort({ deadline: 1 })
                .limit(10),
            Assignment.countDocuments({ ...semesterScope, deadline: { $gte: today, $lt: tomorrow } }),
            Assignment.countDocuments(semesterScope),
            Material.countDocuments(semesterScope),
        ])

        res.json({
            stats: {
                upcomingDeadlines: upcomingDeadlines.length,
                todayWork,
                totalAssignments,
                totalMaterials,
            },
            upcomingDeadlines,
        })
    } catch (error) {
        next(error)
    }
}

// ─── SUBJECTS ─────────────────────────────────────────────────────────────────

// Returns subjects for the student's own class+division+semester
const getStudentSubjects = async (req, res, next) => {
    try {
        const user = req.fullUser

        const subjects = await Subject.find({
            class: user.class,
            division: user.division,
            ...buildSemesterFilter(user.semester),
        })
            .populate('teacherId', 'name')
            .sort({ name: 1 })

        res.json({ subjects })
    } catch (error) {
        next(error)
    }
}

// Returns all materials for one subject, enforcing class+division match
const getSubjectMaterials = async (req, res, next) => {
    try {
        const user = req.fullUser

        const subject = await Subject.findById(req.params.id)
        if (!subject) return res.status(404).json({ message: 'Subject not found' })

        // Enforce: student can only access their own class+division+semester subjects
        const userSemester = user.semester || 'Semester-I'
        const subjectSemester = subject.semester || 'Semester-I'
        if (subject.class !== user.class || subject.division !== user.division || subjectSemester !== userSemester) {
            return res.status(403).json({ message: 'Access denied: subject not in your class/division/semester' })
        }

        const { category } = req.query
        const filter = { subjectId: req.params.id, class: user.class, division: user.division }
        if (category) filter.category = category

        const materials = await Material.find(filter)
            .populate('subjectId', 'name code')
            .sort({ createdAt: -1 })

        res.json({ materials, subject })
    } catch (error) {
        next(error)
    }
}

// ─── ASSIGNMENTS ──────────────────────────────────────────────────────────────

const getStudentAssignments = async (req, res, next) => {
    try {
        const user = req.fullUser

        const { subjectId } = req.query
        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)
        const filter = {
            class: user.class,
            division: user.division,
            subjectId: { $in: semesterSubjectIds },
        }
        if (subjectId) {
            const isAllowed = semesterSubjectIds.some((id) => String(id) === String(subjectId))
            if (!isAllowed) return res.json({ assignments: [] })
            filter.subjectId = subjectId
        }

        const assignments = await Assignment.find(filter)
            .populate('subjectId', 'name code')
            .sort({ deadline: -1 })

        res.json({ assignments })
    } catch (error) {
        next(error)
    }
}

// ─── MATERIALS ────────────────────────────────────────────────────────────────

const getStudentMaterials = async (req, res, next) => {
    try {
        const user = req.fullUser

        const { subjectId, category } = req.query
        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)
        const filter = {
            class: user.class,
            division: user.division,
            subjectId: { $in: semesterSubjectIds },
        }
        if (subjectId) {
            const isAllowed = semesterSubjectIds.some((id) => String(id) === String(subjectId))
            if (!isAllowed) {
                return res.json({ materials: [] })
            }
            filter.subjectId = subjectId
        }
        if (category) filter.category = category

        const materials = await Material.find(filter)
            .populate('subjectId', 'name code')
            .sort({ createdAt: -1 })

        res.json({ materials })
    } catch (error) {
        next(error)
    }
}

// ─── NOTICES ──────────────────────────────────────────────────────────────────

const getStudentNotices = async (req, res, next) => {
    try {
        const user = req.fullUser

        const notices = await Notice.find({
            $or: [
                { targetClass: { $size: 0 } },
                { targetClass: { $in: [user.class] } },
            ],
        })
            .populate('createdBy', 'name')
            .sort({ createdAt: -1 })

        // Filter in memory for division (handles both empty and matching)
        const filtered = notices.filter(
            (n) =>
                !n.targetDivision ||
                n.targetDivision.length === 0 ||
                n.targetDivision.includes(user.division)
        )

        res.json({ notices: filtered })
    } catch (error) {
        next(error)
    }
}

// ─── ESSAYS ───────────────────────────────────────────────────────────────────

const getStudentEssays = async (req, res, next) => {
    try {
        const user = req.fullUser
        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)

        const essays = await Essay.find({
            class: user.class,
            division: user.division,
            subjectId: { $in: semesterSubjectIds },
        })
            .populate('subjectId', 'name code')
            .sort({ deadline: -1 })

        res.json({ essays })
    } catch (error) {
        next(error)
    }
}

// ─── CALENDAR ─────────────────────────────────────────────────────────────────

const getCalendar = async (req, res, next) => {
    try {
        const user = req.fullUser

        const { month, year } = req.query
        const now = new Date()
        const startDate = new Date(year || now.getFullYear(), month !== undefined ? month : now.getMonth(), 1)
        const endDate = new Date(year || now.getFullYear(), month !== undefined ? Number(month) + 1 : now.getMonth() + 1, 0)

        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)
        const classFilter = {
            class: user.class,
            division: user.division,
            subjectId: { $in: semesterSubjectIds },
        }

        const [assignments, essays] = await Promise.all([
            Assignment.find({ ...classFilter, deadline: { $gte: startDate, $lte: endDate } })
                .populate('subjectId', 'name code')
                .sort({ deadline: 1 }),
            Essay.find({ ...classFilter, deadline: { $gte: startDate, $lte: endDate } })
                .populate('subjectId', 'name code')
                .sort({ deadline: 1 }),
        ])

        const events = [
            ...assignments.map((a) => ({
                id: a._id,
                title: a.title,
                date: a.deadline,
                type: 'assignment',
                subject: a.subjectId?.name,
                subjectCode: a.subjectId?.code,
            })),
            ...essays.map((e) => ({
                id: e._id,
                title: e.topic,
                date: e.deadline,
                type: 'essay',
                subject: e.subjectId?.name,
                subjectCode: e.subjectId?.code,
            })),
        ]

        res.json({ events })
    } catch (error) {
        next(error)
    }
}

// ─── SEARCH ───────────────────────────────────────────────────────────────────

const searchContent = async (req, res, next) => {
    try {
        const { q } = req.query
        if (!q) return res.status(400).json({ message: 'Search query required' })

        const user = req.fullUser

        const semesterSubjectIds = await getStudentSemesterSubjectIds(user)
        const classFilter = {
            class: user.class,
            division: user.division,
            subjectId: { $in: semesterSubjectIds },
        }
        const escaped = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const searchRegex = new RegExp(escaped, 'i')

        const [assignments, materials, essays] = await Promise.all([
            Assignment.find({
                ...classFilter,
                $or: [{ title: searchRegex }, { description: searchRegex }],
            })
                .populate('subjectId', 'name code')
                .limit(15),
            Material.find({ ...classFilter, title: searchRegex })
                .populate('subjectId', 'name code')
                .limit(15),
            Essay.find({
                ...classFilter,
                $or: [{ topic: searchRegex }, { instructions: searchRegex }],
            })
                .populate('subjectId', 'name code')
                .limit(10),
        ])

        res.json({ results: { assignments, materials, essays } })
    } catch (error) {
        next(error)
    }
}

// ─── ASSIGNMENT ATTACHMENT PROXY ──────────────────────────────────────────────

const getAssignmentAttachment = async (req, res, next) => {
    try {
        const user = req.fullUser

        const assignment = await Assignment.findById(req.params.id)
        if (!assignment) return res.status(404).json({ message: 'Assignment not found' })

        // Enforce class+division access
        if (assignment.class !== user.class || assignment.division !== user.division) {
            return res.status(403).json({ message: 'Access denied' })
        }

        if (!assignment.attachment?.url) {
            return res.status(404).json({ message: 'No attachment found' })
        }

        await proxyFile({
            fileUrl: assignment.attachment.url,
            publicId: assignment.attachment.publicId,
            filename: buildFilename(assignment.title, assignment.attachment.fileType),
            action: req.query.action || 'download',
        }, res)
    } catch (error) {
        next(error)
    }
}

module.exports = {
    checkStudent,
    getStudentDashboard,
    getStudentSubjects,
    getSubjectMaterials,
    getStudentAssignments,
    getStudentMaterials,
    getStudentNotices,
    getStudentEssays,
    getCalendar,
    searchContent,
    getAssignmentAttachment,
}
