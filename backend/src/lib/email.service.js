import nodemailer from 'nodemailer'

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false,
    connectionTimeout: 10000, // 10 seconds
    greetingTimeout: 10000,
    socketTimeout: 10000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

/**
 * Sends a verification/reset code email via SMTP (nodemailer).
 * Set SMTP_USER and SMTP_PASS in .env (use a Gmail App Password).
 */
/**
 * Sends an OTP activation email via SMTP (nodemailer).
 * Used during the student account activation flow.
 */
export async function sendOtpEmail(to, code) {
  // Normalize global test email for actual delivery
  let targetTo = to
  if (to && to.toLowerCase().startsWith('bethelberi+')) {
    targetTo = 'bethelberi@gmail.com'
  }

  const transporter = createTransporter()

  await transporter.sendMail({
    from: `"AASTU Clearance" <${process.env.SMTP_USER}>`,
    to: targetTo,
    subject: 'Your Verification Code',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
        <h2 style="color: #0033A0; text-align: center;">Email Verification</h2>
        <p>Your verification code is:</p>
        <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; color: #0033A0; border-radius: 5px; margin: 20px 0;">
          ${code}
        </div>
        <p>This code will expire in 10 minutes. If you did not request this code, please ignore this email.</p>
        <hr style="border: 0; border-top: 1px solid #eeeeee; margin: 20px 0;">
        <p style="font-size: 12px; color: #777777; text-align: center;">AASTU Student Clearance System</p>
      </div>
    `,
  })
}

export async function sendVerificationEmail(to, code) {
  // Normalize global test email for actual delivery
  let targetTo = to
  if (to && to.toLowerCase().startsWith('bethelberi+')) {
    targetTo = 'bethelberi@gmail.com'
  }

  const transporter = createTransporter()

  await transporter.sendMail({
    from: `"AASTU ICT Security" <${process.env.SMTP_USER}>`,
    to: targetTo,
    subject: 'Your AASTU password reset code',
    text: `Your password reset code is: ${code}\n\nThis code expires in 15 minutes.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#0033A0">AASTU Password Reset</h2>
        <p>Use the code below to reset your password:</p>
        <div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0033A0;padding:16px 0">${code}</div>
        <p style="color:#666;font-size:13px">This code expires in 15 minutes. If you did not request a reset, ignore this email.</p>
      </div>
    `,
  })
}
