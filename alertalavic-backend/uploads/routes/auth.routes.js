const express = require("express")
const router = express.Router()
const authController = require("../controllers/auth.controller")
const { authMiddleware } = require("../middlewares/authMiddleware")

// Registro y autenticación
router.post("/signup", authController.register)
router.post("/login", authController.login)

// Rutas protegidas
router.get("/me/profile", authMiddleware, authController.getProfile)
router.put("/me/profile", authMiddleware, authController.updateProfile)
router.put("/me/password", authMiddleware, authController.updatePassword)

// Verificación de correo
router.get("/verify/:token", authController.verifyEmail)

// Recuperación de contraseña
router.post("/forgot-password", authController.forgotPassword)
router.post("/reset-password/:token", authController.resetPassword)

module.exports = router
