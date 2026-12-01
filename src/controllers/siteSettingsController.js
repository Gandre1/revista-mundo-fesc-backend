const db = require('../config/db');

const fields = [
  'journal_name',
  'tagline',
  'issn',
  'description',
  'scope',
  'editorial_committee',
  'author_guidelines',
  'contact_email',
  'featured_notice',
];

const limits = {
  journal_name: 255,
  tagline: 255,
  issn: 30,
  description: 20000,
  scope: 20000,
  editorial_committee: 20000,
  author_guidelines: 20000,
  contact_email: 255,
  featured_notice: 2000,
};

const selectSettings = `SELECT ${fields.join(', ')}, updated_at
  FROM site_settings
  WHERE id = 1`;

const validateSettings = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto JSON.' };
  }

  const settings = {};
  for (const field of fields) {
    const value = body[field];
    if (typeof value !== 'string') {
      return { error: `El campo ${field} debe ser texto.` };
    }
    if (value.length > limits[field]) {
      return { error: `El campo ${field} supera el máximo de ${limits[field]} caracteres.` };
    }
    settings[field] = value.trim();
  }

  if (!settings.journal_name) {
    return { error: 'El nombre de la revista es obligatorio.' };
  }
  if (
    settings.contact_email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.contact_email)
  ) {
    return { error: 'El correo de contacto no es válido.' };
  }

  return { settings };
};

exports.getSettings = async (req, res) => {
  try {
    const [rows] = await db.query(selectSettings);
    if (!rows.length) {
      return res.status(500).json({ message: 'No se encontró la configuración del sitio.' });
    }
    return res.status(200).json({ settings: rows[0] });
  } catch (error) {
    console.error('Error al consultar la configuración del sitio:', error);
    return res.status(500).json({ message: 'Error interno al consultar la configuración del sitio.' });
  }
};

exports.updateSettings = async (req, res) => {
  const validation = validateSettings(req.body);
  if (validation.error) return res.status(400).json({ message: validation.error });

  try {
    const { settings } = validation;
    await db.query(
      `UPDATE site_settings
       SET ${fields.map((field) => `${field} = ?`).join(', ')}
       WHERE id = 1`,
      fields.map((field) => settings[field])
    );

    const [rows] = await db.query(selectSettings);
    if (!rows.length) {
      return res.status(500).json({ message: 'No se encontró la configuración del sitio para actualizar.' });
    }
    return res.status(200).json({
      message: 'La configuración del sitio se actualizó correctamente.',
      settings: rows[0],
    });
  } catch (error) {
    console.error('Error al actualizar la configuración del sitio:', error);
    return res.status(500).json({ message: 'Error interno al actualizar la configuración del sitio.' });
  }
};
