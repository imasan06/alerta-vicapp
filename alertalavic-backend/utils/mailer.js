const nodemailer = require("nodemailer");
require("dotenv").config();

const BASE_URL = process.env.FRONTEND_URL || "http://localhost:3001";

// Configura tu servicio de correo
const transporter = nodemailer.createTransport({
  service: "Gmail", // o "Outlook", "Yahoo", etc.
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS,
  },
});

// Verificación de correo
exports.sendVerificationEmail = async (toEmail, token) => {
  const link = `${BASE_URL}/verify-email?token=${token}`;

  await transporter.sendMail({
    from: `"Alerta La Victoria" <${process.env.MAIL_USER}>`,
    to: toEmail,
    subject: "Verifica tu cuenta",
    html: `
      <h2>Bienvenido a Alerta La Victoria</h2>
      <p>Haz clic en el siguiente enlace para verificar tu correo electrónico:</p>
      <a href="${link}" style="color: #1D4ED8; font-weight: bold;">Verificar mi cuenta</a>
      <br/><br/>
      <small>Si no solicitaste esto, ignora este mensaje.</small>
    `,
  });
};

// Recuperación de contraseña
// Recuperación de contraseña
exports.sendResetPasswordEmail = async (toEmail, token) => {
  const link = `alertalavic://reset-password/${token}`;

  await transporter.sendMail({
    from: `"Alerta La Victoria" <${process.env.MAIL_USER}>`,
    to: toEmail,
    subject: "Restablece tu contraseña",
    html: `
      <h2>Restablecimiento de Contraseña</h2>
      <p>Haz clic en el siguiente enlace desde tu celular para crear una nueva contraseña:</p>
      <a href="${link}" style="color: #DC2626; font-weight: bold;">Restablecer contraseña</a>
      <br/><br/>
      <small>Este enlace expira en 1 hora. Si no solicitaste esto, ignora este mensaje.</small>
    `,
  });
};

