const pool = require("../db/db");

async function subirEvidencia(req, res) {
  const { descripcion, tipo, latitude, longitude } = req.body;
  const userId = req.userId;
  const archivos = req.files || [];

  if (!userId) return res.status(400).json({ msg: "Usuario no autenticado" });
  if (!descripcion || !latitude || !longitude || !tipo)
    return res.status(400).json({ msg: "Faltan datos requeridos" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const evidenciaInsert = await client.query(
      `INSERT INTO evidencias (user_id, descripcion, fecha_envio, tipo)
       VALUES ($1, $2, NOW(), $3)
       RETURNING id`,
      [userId, descripcion, tipo]
    );

    const evidenciaId = evidenciaInsert.rows[0].id;

    await client.query(
      `INSERT INTO ubicaciones (evidencia_id, latitud, longitud)
       VALUES ($1, $2, $3)`,
      [evidenciaId, parseFloat(latitude), parseFloat(longitude)]
    );

    for (const archivo of archivos) {
      const tipoArchivo = archivo.mimetype;
      const nombre = archivo.originalname;
      const uri = archivo.path;
      const tamano = archivo.size || 0;

      if (tipoArchivo.startsWith("audio/")) {
        await client.query(
          `INSERT INTO evidencia_audio (evidencia_id, nombre_archivo, uri, duracion, tamano)
           VALUES ($1, $2, $3, $4, $5)`,
          [evidenciaId, nombre, uri, null, tamano]
        );
      } else {
        await client.query(
          `INSERT INTO evidencia_archivos (evidencia_id, tipo, nombre_archivo, uri, tamano)
           VALUES ($1, $2, $3, $4, $5)`,
          [evidenciaId, tipoArchivo, nombre, uri, tamano]
        );
      }
    }

    await client.query("COMMIT");
    res.status(201).json({ msg: "Evidencia subida correctamente" });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Error:", err);
    res.status(500).json({ msg: "Error al subir evidencia" });
  } finally {
    client.release();
  }
}

module.exports = { subirEvidencia };
