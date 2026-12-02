ALTER TABLE `users`
  ADD COLUMN `is_active` tinyint(1) NOT NULL DEFAULT 1 AFTER `role`,
  ADD KEY `users_role_active_idx` (`role`, `is_active`);
