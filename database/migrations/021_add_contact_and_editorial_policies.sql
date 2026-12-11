ALTER TABLE `site_settings`
  ADD COLUMN `primary_contact_name` varchar(255) NOT NULL DEFAULT '' AFTER `featured_notice`,
  ADD COLUMN `primary_contact_email` varchar(255) NOT NULL DEFAULT '' AFTER `primary_contact_name`,
  ADD COLUMN `primary_contact_phone` varchar(80) NOT NULL DEFAULT '' AFTER `primary_contact_email`,
  ADD COLUMN `primary_contact_affiliation` varchar(500) NOT NULL DEFAULT '' AFTER `primary_contact_phone`,
  ADD COLUMN `primary_contact_address` varchar(2000) NOT NULL DEFAULT '' AFTER `primary_contact_affiliation`,
  ADD COLUMN `technical_contact_name` varchar(255) NOT NULL DEFAULT '' AFTER `primary_contact_address`,
  ADD COLUMN `technical_contact_email` varchar(255) NOT NULL DEFAULT '' AFTER `technical_contact_name`,
  ADD COLUMN `technical_contact_phone` varchar(80) NOT NULL DEFAULT '' AFTER `technical_contact_email`,
  ADD COLUMN `editorial_policies` longtext NULL AFTER `technical_contact_phone`;

UPDATE `site_settings`
SET `editorial_policies` = '[{"title":"Enfoque y alcance","content":"","is_active":true,"display_order":0},{"title":"Revisión por pares","content":"","is_active":true,"display_order":1},{"title":"Acceso abierto y derechos de autor","content":"","is_active":true,"display_order":2},{"title":"Ética y buenas prácticas editoriales","content":"","is_active":true,"display_order":3}]'
WHERE `editorial_policies` IS NULL;

ALTER TABLE `site_settings`
  MODIFY COLUMN `editorial_policies` longtext NOT NULL;
