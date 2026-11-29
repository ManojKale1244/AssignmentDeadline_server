const webpush = require('web-push')

const configurePush = () => {
    const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim()
    const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim()
    const rawSubject = (process.env.BASE_URL || '').trim()
    const subject =
        rawSubject.startsWith('https://') || rawSubject.startsWith('mailto:')
            ? rawSubject
            : 'mailto:edutrack.connect@gmail.com'

    if (publicKey && privateKey) {
        webpush.setVapidDetails(subject, publicKey, privateKey)
        return true
    }

    return false
}

const pushReady = configurePush()

const sendPush = async (subscription, payload) => {
    if (!pushReady) {
        return { skipped: true }
    }

    return webpush.sendNotification(subscription, JSON.stringify(payload))
}

module.exports = {
    sendPush,
    isPushReady: () => pushReady,
}
