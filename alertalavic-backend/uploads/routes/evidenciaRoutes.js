const express = require("express");
const router = express.Router();
const multer = require("multer");
const { subirEvidencia } = require("../controllers/evidenciaController");
const { authMiddleware } = require("../middlewares/authMiddleware");

// Setup de multer
const storage = multer.diskStorage({
  destination: "uploads/",
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage });

// ⚠️ Asegúrate que todos estos son funciones
router.post(
  "/upload",
  authMiddleware,
  upload.array("archivos", 5),
  subirEvidencia
);

module.exports = router;
