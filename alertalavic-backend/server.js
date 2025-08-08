const express = require("express");
const cors = require("cors");
require("dotenv").config();

// Rutas
const authRoutes = require("./routes/auth.routes");
const evidenciaRoutes = require("./routes/evidenciaRoutes");

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Enrutamiento
app.use("/api", authRoutes);
app.use("/api/evidencias", evidenciaRoutes);

// Puerto y servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`));
