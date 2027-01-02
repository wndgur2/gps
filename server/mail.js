import nodemailer from 'nodemailer'

// 비밀번호를 다시 정하는 메일만 보낸다. SMTP_HOST와 MAIL_FROM을 넣어야 켜진다.
const env = (k) => process.env[k]?.trim() || undefined
export const canMail = () => !!(env('SMTP_HOST') && env('MAIL_FROM'))
let out
const box = () => { const host = env('SMTP_HOST'), port = +(env('SMTP_PORT') ?? 465), user = env('SMTP_USER'); return out ??= nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465 && !['localhost', '127.0.0.1'].includes(host), ...(user && { auth: { user, pass: env('SMTP_PASS') ?? '' } }), connectionTimeout: 1e4, greetingTimeout: 1e4, socketTimeout: 2e4, disableFileAccess: true, disableUrlAccess: true }) }
/** 주소를 객체로 넘겨, 쉼표나 괄호가 든 값이 여러 사람으로 읽히지 않게 한다 */
export const send = (address, subject, text) => box().sendMail({ from: env('MAIL_FROM'), to: { name: '', address }, subject, text })
