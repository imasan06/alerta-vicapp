const { Pool } = require("pg")
const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const crypto = require("crypto")
const { sendVerificationEmail, sendResetPasswordEmail } = require("../utils/mailer")
require("dotenv").config()

const SALT_ROUNDS = 10

// Configuración del pool de conexiones PostgreSQL
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT || 5432,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
})

// Registro con verificación
exports.register = async (req, res) => {
  const { name, app_p, app_m, dni, phone, email, password } = req.body

  // Validación básica
  if (!name || !app_p || !app_m || !dni || !phone || !email || !password) {
    return res.status(400).json({ msg: "Todos los campos son requeridos" })
  }

  const hash = await bcrypt.hash(password, SALT_ROUNDS)
  const verificationToken = crypto.randomBytes(32).toString("hex")

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    // Verificar si el email ya existe
    const existingUser = await client.query("SELECT id FROM users WHERE email = $1", [email])

    if (existingUser.rows.length > 0) {
      await client.query("ROLLBACK")
      return res.status(409).json({ msg: "El correo electrónico ya está registrado" })
    }

    await client.query(
      `INSERT INTO users (name, app_p, app_m, dni, phone, email, password_hash, verification_token, is_verified, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
      [name, app_p, app_m, dni, phone, email, hash, verificationToken, false],
    )

    await client.query("COMMIT")

    // Enviar correo de verificación
    await sendVerificationEmail(email, verificationToken)

    return res.status(201).json({
      msg: "Usuario registrado. Revisa tu correo para verificar la cuenta.",
    })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error en registro:", err)
    return res.status(500).json({ msg: "Error al registrar usuario" })
  } finally {
    client.release()
  }
}

exports.login = async (req, res) => {
  const { email, password } = req.body

  if (!email || !password) {
    return res.status(400).json({ msg: "Email y contraseña son requeridos" })
  }

  const client = await pool.connect()

  try {
    const result = await client.query("SELECT id, password_hash, is_verified FROM users WHERE email = $1", [email])

    if (result.rows.length === 0) {
      return res.status(401).json({ msg: "Usuario no encontrado" })
    }

    const user = result.rows[0]

    const match = await bcrypt.compare(password, user.password_hash)

    if (!match) {
      return res.status(401).json({ msg: "Contraseña incorrecta" })
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
      expiresIn: "8h",
    })

    return res.json({ token })
  } catch (err) {
    console.error("Error en login:", err)
    return res.status(500).json({ msg: "Error en login" })
  } finally {
    client.release()
  }
}

// Obtener perfil del usuario autenticado
exports.getProfile = async (req, res) => {
  const client = await pool.connect()

  try {
    const result = await client.query(
      "SELECT id, name, app_p, app_m, dni, phone, email, email_secundario, created_at FROM users WHERE id = $1",
      [req.userId],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ msg: "Usuario no encontrado" })
    }

    const user = result.rows[0]

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        apellidoPaterno: user.app_p,
        apellidoMaterno: user.app_m,
        dni: user.dni,
        phone: user.phone,
        email: user.email,
        email_secundario: user.email_secundario,
        createdAt: user.created_at,
      },
    })
  } catch (err) {
    console.error("Error al obtener perfil:", err)
    return res.status(500).json({ msg: "Error al obtener perfil" })
  } finally {
    client.release()
  }
}

// Actualizar perfil del usuario - CORREGIDO
exports.updateProfile = async (req, res) => {
  console.log("Update profile request body:", req.body) // Para debugging

  const { name, app_p, app_m, dni, phone, email_secundario } = req.body

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    // Verificar que el usuario existe
    const userCheck = await client.query("SELECT id FROM users WHERE id = $1", [req.userId])

    if (userCheck.rows.length === 0) {
      await client.query("ROLLBACK")
      return res.status(404).json({ msg: "Usuario no encontrado" })
    }

    // Construir la consulta dinámicamente según los campos proporcionados
    const updateFields = []
    const updateValues = []
    let paramCount = 1

    // Solo agregar campos que están presentes en el request
    if (name !== undefined && name !== null && name.trim() !== "") {
      updateFields.push(`name = $${paramCount}`)
      updateValues.push(name.trim())
      paramCount++
    }

    if (app_p !== undefined && app_p !== null && app_p.trim() !== "") {
      updateFields.push(`app_p = $${paramCount}`)
      updateValues.push(app_p.trim())
      paramCount++
    }

    if (app_m !== undefined && app_m !== null && app_m.trim() !== "") {
      updateFields.push(`app_m = $${paramCount}`)
      updateValues.push(app_m.trim())
      paramCount++
    }

    if (dni !== undefined && dni !== null && dni.trim() !== "") {
      updateFields.push(`dni = $${paramCount}`)
      updateValues.push(dni.trim())
      paramCount++
    }

    if (phone !== undefined) {
      updateFields.push(`phone = $${paramCount}`)
      updateValues.push(phone || null) // Permitir null para limpiar el campo
      paramCount++
    }

    if (email_secundario !== undefined) {
      updateFields.push(`email_secundario = $${paramCount}`)
      updateValues.push(email_secundario || null) // Permitir null para limpiar el campo
      paramCount++
    }

    // Verificar que hay al menos un campo para actualizar
    if (updateFields.length === 0) {
      await client.query("ROLLBACK")
      return res.status(400).json({ msg: "No hay campos para actualizar" })
    }

    // Agregar updated_at
    updateFields.push(`updated_at = NOW()`)

    // Agregar el ID del usuario al final
    updateValues.push(req.userId)

    const query = `UPDATE users SET ${updateFields.join(", ")} WHERE id = $${paramCount}`

    console.log("Update query:", query) // Para debugging
    console.log("Update values:", updateValues) // Para debugging

    await client.query(query, updateValues)

    await client.query("COMMIT")

    // Obtener los datos actualizados para devolverlos
    const updatedUser = await client.query(
      "SELECT id, name, app_p, app_m, dni, phone, email, email_secundario, created_at FROM users WHERE id = $1",
      [req.userId],
    )

    const user = updatedUser.rows[0]

    console.log("Updated user data:", user) // Para debugging

    return res.json({
      msg: "Perfil actualizado correctamente",
      user: {
        id: user.id,
        name: user.name,
        apellidoPaterno: user.app_p,
        apellidoMaterno: user.app_m,
        dni: user.dni,
        phone: user.phone,
        email: user.email,
        email_secundario: user.email_secundario,
        createdAt: user.created_at,
      },
    })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error al actualizar perfil:", err)
    return res.status(500).json({ msg: "Error al actualizar perfil" })
  } finally {
    client.release()
  }
}

// Actualizar contraseña del usuario
exports.updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ msg: "Contraseña actual y nueva son requeridas" })
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ msg: "La nueva contraseña debe tener al menos 6 caracteres" })
  }

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    // Obtener la contraseña actual del usuario
    const result = await client.query("SELECT password_hash FROM users WHERE id = $1", [req.userId])

    if (result.rows.length === 0) {
      await client.query("ROLLBACK")
      return res.status(404).json({ msg: "Usuario no encontrado" })
    }

    const user = result.rows[0]

    // Verificar contraseña actual
    const match = await bcrypt.compare(currentPassword, user.password_hash)

    if (!match) {
      await client.query("ROLLBACK")
      return res.status(401).json({ msg: "Contraseña actual incorrecta" })
    }

    // Hash de la nueva contraseña
    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS)

    // Actualizar contraseña
    await client.query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [newHash, req.userId])

    await client.query("COMMIT")

    return res.json({ msg: "Contraseña actualizada correctamente" })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error al actualizar contraseña:", err)
    return res.status(500).json({ msg: "Error al actualizar contraseña" })
  } finally {
    client.release()
  }
}

// Verificar cuenta
exports.verifyEmail = async (req, res) => {
  const { token } = req.params

  if (!token) {
    return res.status(400).json({ msg: "Token inválido" })
  }

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    const result = await client.query("SELECT id FROM users WHERE verification_token = $1", [token])

    if (result.rows.length === 0) {
      await client.query("ROLLBACK")
      return res.status(400).json({ msg: "Token inválido o expirado" })
    }

    const userId = result.rows[0].id

    await client.query(
      "UPDATE users SET is_verified = true, verification_token = NULL, updated_at = NOW() WHERE id = $1",
      [userId],
    )

    await client.query("COMMIT")

    return res.json({ msg: "Correo verificado correctamente" })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error en verificación:", err)
    return res.status(500).json({ msg: "Error al verificar correo" })
  } finally {
    client.release()
  }
}

// Solicitar recuperación de contraseña
exports.forgotPassword = async (req, res) => {
  const { email } = req.body

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ msg: "Correo no válido" })
  }

  if (!email) {
    return res.status(400).json({ msg: "Email es requerido" })
  }

  const token = crypto.randomBytes(32).toString("hex")
  const expires = new Date(Date.now() + 1000 * 60 * 60) // 1 hora

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    const result = await client.query("SELECT id FROM users WHERE email = $1", [email])

    if (result.rows.length === 0) {
      await client.query("ROLLBACK")
      return res.status(404).json({ msg: "Correo no registrado" })
    }

    await client.query(
      "UPDATE users SET reset_password_token = $1, reset_token_expires = $2, updated_at = NOW() WHERE email = $3",
      [token, expires, email],
    )

    await client.query("COMMIT")

    await sendResetPasswordEmail(email, token)

    return res.json({
      msg: "Instrucciones de recuperación enviadas al correo",
    })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error en solicitud de reset:", err)
    return res.status(500).json({ msg: "Error al solicitar recuperación" })
  } finally {
    client.release()
  }
}

// Confirmar cambio de contraseña
exports.resetPassword = async (req, res) => {
  const { token } = req.params
  const { newPassword } = req.body

  if (!token || !newPassword || newPassword.length < 6) {
    return res.status(400).json({
      msg: "Token y nueva contraseña son requeridos (mínimo 6 caracteres)",
    })
  }

  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS)

  const client = await pool.connect()

  try {
    await client.query("BEGIN")

    const result = await client.query("SELECT id, reset_token_expires FROM users WHERE reset_password_token = $1", [
      token,
    ])

    if (result.rows.length === 0) {
      await client.query("ROLLBACK")
      return res.status(400).json({ msg: "Token inválido o expirado" })
    }

    const user = result.rows[0]

    if (new Date(user.reset_token_expires) < new Date()) {
      await client.query("ROLLBACK")
      return res.status(400).json({ msg: "El token ha expirado" })
    }

    await client.query(
      "UPDATE users SET password_hash = $1, reset_password_token = NULL, reset_token_expires = NULL, updated_at = NOW() WHERE id = $2",
      [hash, user.id],
    )

    await client.query("COMMIT")

    return res.json({ msg: "Contraseña restablecida exitosamente" })
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("Error en reset de contraseña:", err)
    return res.status(500).json({ msg: "Error al restablecer contraseña" })
  } finally {
    client.release()
  }
}

// Alias para compatibilidad
exports.requestPasswordReset = exports.forgotPassword

// Función para cerrar el pool de conexiones (útil para testing o shutdown)
exports.closePool = async () => {
  await pool.end()
}
