CREATE TABLE IF NOT EXISTS `site_settings` (
  `id` tinyint unsigned NOT NULL DEFAULT 1,
  `journal_name` varchar(255) NOT NULL DEFAULT 'Mundo FESC',
  `tagline` varchar(255) NOT NULL DEFAULT 'Revista científica',
  `issn` varchar(30) NOT NULL DEFAULT '',
  `description` longtext NOT NULL,
  `scope` longtext NOT NULL,
  `editorial_committee` longtext NOT NULL,
  `author_guidelines` longtext NOT NULL,
  `contact_email` varchar(255) NOT NULL DEFAULT '',
  `featured_notice` varchar(2000) NOT NULL DEFAULT '',
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  CONSTRAINT `site_settings_singleton_check` CHECK (`id` = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `site_settings` (
  `id`,
  `journal_name`,
  `tagline`,
  `issn`,
  `description`,
  `scope`,
  `editorial_committee`,
  `author_guidelines`,
  `contact_email`,
  `featured_notice`
) VALUES (
  1,
  'Mundo FESC',
  'Revista científica',
  '',
  'Revista científica de la Fundación de Estudios Superiores Comfanorte (FESC).',
  'Publica artículos de investigación y reflexión académica de distintas áreas del conocimiento.',
  '',
  '',
  '',
  ''
);
