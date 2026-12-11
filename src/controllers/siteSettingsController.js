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
  'primary_contact_name',
  'primary_contact_email',
  'primary_contact_phone',
  'primary_contact_affiliation',
  'primary_contact_address',
  'technical_contact_name',
  'technical_contact_email',
  'technical_contact_phone',
  'editorial_policies',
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
  primary_contact_name: 255,
  primary_contact_email: 255,
  primary_contact_phone: 80,
  primary_contact_affiliation: 500,
  primary_contact_address: 2000,
  technical_contact_name: 255,
  technical_contact_email: 255,
  technical_contact_phone: 80,
};

const selectSettings = `SELECT ${fields.filter((field) => field !== 'editorial_policies').join(', ')},
    editorial_policies, updated_at
  FROM site_settings
  WHERE id = 1`;

const parsePolicies = (value) => {
  const policies = typeof value === 'string' ? JSON.parse(value) : value;
  if (!Array.isArray(policies)) {
    throw new Error('Las políticas editoriales almacenadas no tienen un formato válido.');
  }
  return policies;
};

const serializeSettings = (row) => ({
  ...row,
  editorial_policies: parsePolicies(row.editorial_policies),
});

const validateSettings = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto JSON.' };
  }

  const settings = {};
  for (const field of fields.filter((name) => name !== 'editorial_policies')) {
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

  for (const field of ['primary_contact_email', 'technical_contact_email']) {
    if (settings[field] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings[field])) {
      return { error: `El campo ${field} no contiene un correo válido.` };
    }
  }

  if (!Array.isArray(body.editorial_policies) || body.editorial_policies.length > 30) {
    return { error: 'Las políticas editoriales deben ser una lista de hasta 30 secciones.' };
  }

  const policies = [];
  for (const [index, policy] of body.editorial_policies.entries()) {
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      return { error: `La sección editorial ${index + 1} no es válida.` };
    }
    const { title, content, is_active, display_order } = policy;
    if (
      typeof title !== 'string' ||
      typeof content !== 'string' ||
      typeof is_active !== 'boolean' ||
      !Number.isInteger(display_order) ||
      display_order < 0 ||
      !title.trim() ||
      title.trim().length > 255 ||
      content.length > 20000
    ) {
      return { error: `La sección editorial ${index + 1} no contiene datos válidos.` };
    }
    policies.push({
      title: title.trim(),
      content: content.trim(),
      is_active,
      display_order,
    });
  }
  settings.editorial_policies = JSON.stringify(policies);

  return { settings };
};

exports.getSettings = async (req, res) => {
  try {
    const [rows] = await db.query(selectSettings);
    if (!rows.length) {
      return res.status(500).json({ message: 'No se encontró la configuración del sitio.' });
    }
    return res.status(200).json({ settings: serializeSettings(rows[0]) });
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
      settings: serializeSettings(rows[0]),
    });
  } catch (error) {
    console.error('Error al actualizar la configuración del sitio:', error);
    return res.status(500).json({ message: 'Error interno al actualizar la configuración del sitio.' });
  }
};
