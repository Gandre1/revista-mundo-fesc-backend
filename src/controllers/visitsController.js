const db = require('../config/db');

const cleanHeaderValue = (value, maxLength) => {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
  return cleaned || null;
};

function getDeviceCategory(userAgent) {
  if (/\b(ipad|tablet|kindle|playbook)\b/i.test(userAgent)
    || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) {
    return 'tablet';
  }
  if (/\b(mobile|iphone|ipod|windows phone|android.*mobile)\b/i.test(userAgent)) {
    return 'mobile';
  }
  return 'desktop';
}

function getBrowserLanguage(acceptLanguage) {
  if (typeof acceptLanguage !== 'string') return null;
  const language = acceptLanguage.split(',')[0].split(';')[0].trim().toLowerCase();
  return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(language)
    ? language.slice(0, 35)
    : null;
}

exports.recordVisit = async (req, res) => {
  const pagePath = req.body?.path;
  if (typeof pagePath !== 'string'
    || pagePath.length > 2048
    || !pagePath.startsWith('/')
    || pagePath.startsWith('//')
    || /[\u0000-\u001f\u007f]/.test(pagePath)) {
    return res.status(400).json({ message: 'La ruta de la página no es válida.' });
  }

  const country = cleanHeaderValue(
    req.get('cf-ipcountry')
      || req.get('x-vercel-ip-country')
      || req.get('x-country-code')
      || req.get('x-geo-country')
      || req.get('x-geo-region'),
    100
  );
  const city = cleanHeaderValue(
    req.get('x-vercel-ip-city') || req.get('cf-ipcity') || req.get('x-geo-city'),
    100
  );
  const deviceCategory = getDeviceCategory(req.get('user-agent') || '');
  const language = getBrowserLanguage(req.get('accept-language'));

  try {
    await db.query(
      `INSERT INTO page_visits (page_path, country, city, device_category, language)
       VALUES (?, ?, ?, ?, ?)`,
      [pagePath, country, city, deviceCategory, language]
    );
    return res.status(201).json({ recorded: true });
  } catch (error) {
    console.error('Error al registrar una visita pública:', error);
    return res.status(500).json({ message: 'No fue posible registrar la visita.' });
  }
};

exports.getVisitSummary = async (req, res) => {
  try {
    const [
      [totalRows],
      [recentRows],
      [countries],
      [cities],
      [devices],
      [languages],
      [locations],
    ] = await Promise.all([
      db.query('SELECT COUNT(*) AS total FROM page_visits'),
      db.query(
        `SELECT COUNT(*) AS total
         FROM page_visits
         WHERE visited_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 30 DAY)`
      ),
      db.query(
        `SELECT country, COUNT(*) AS views
         FROM page_visits
         WHERE country IS NOT NULL AND country <> ''
         GROUP BY country
         ORDER BY views DESC, country ASC
         LIMIT 8`
      ),
      db.query(
        `SELECT country, city, COUNT(*) AS views
         FROM page_visits
         WHERE city IS NOT NULL AND city <> ''
         GROUP BY country, city
         ORDER BY views DESC, country ASC, city ASC
         LIMIT 8`
      ),
      db.query(
        `SELECT device_category AS device, COUNT(*) AS views
         FROM page_visits
         GROUP BY device_category
         ORDER BY views DESC, device ASC`
      ),
      db.query(
        `SELECT language, COUNT(*) AS views
         FROM page_visits
         WHERE language IS NOT NULL AND language <> ''
         GROUP BY language
         ORDER BY views DESC, language ASC
         LIMIT 5`
      ),
      db.query(
        `SELECT country, city, language, COUNT(*) AS views
         FROM page_visits
         GROUP BY country, city, language
         ORDER BY views DESC, country ASC, city ASC
         LIMIT 8`
      ),
    ]);

    const normalizeCounts = (rows) => rows.map((row) => ({
      ...row,
      views: Number(row.views) || 0,
    }));

    return res.json({
      totalVisits: Number(totalRows[0]?.total) || 0,
      visitsLast30Days: Number(recentRows[0]?.total) || 0,
      countries: normalizeCounts(countries),
      cities: normalizeCounts(cities),
      devices: normalizeCounts(devices),
      languages: normalizeCounts(languages),
      locations: normalizeCounts(locations),
    });
  } catch (error) {
    console.error('Error al consultar el resumen de visitas:', error);
    return res.status(500).json({ message: 'No fue posible consultar las visitas.' });
  }
};
