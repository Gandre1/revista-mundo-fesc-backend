CREATE TABLE IF NOT EXISTS `page_visits` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `visited_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `page_path` varchar(2048) NOT NULL,
  `country` varchar(100) DEFAULT NULL,
  `city` varchar(100) DEFAULT NULL,
  `device_category` enum('desktop', 'mobile', 'tablet') NOT NULL,
  `language` varchar(35) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `page_visits_visited_at_idx` (`visited_at`),
  KEY `page_visits_country_idx` (`country`, `visited_at`),
  KEY `page_visits_city_idx` (`city`, `visited_at`),
  KEY `page_visits_device_idx` (`device_category`, `visited_at`),
  KEY `page_visits_language_idx` (`language`, `visited_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
