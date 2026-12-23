CREATE DATABASE IF NOT EXISTS jasvicall_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE jasvicall_db;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL DEFAULT '',
  unit VARCHAR(120) NOT NULL DEFAULT 'Pusat',
  role ENUM('Super Admin', 'Admin', 'Operator', 'Viewer') NOT NULL DEFAULT 'Operator',
  password_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  drive_folder_input TEXT NOT NULL,
  drive_folder_id VARCHAR(128) NOT NULL DEFAULT '',
  drive_folder_name VARCHAR(255) NOT NULL DEFAULT '',
  drive_resource_key VARCHAR(128) NOT NULL DEFAULT '',
  drive_folder_input_2 TEXT NOT NULL,
  drive_folder_id_2 VARCHAR(128) NOT NULL DEFAULT '',
  drive_folder_name_2 VARCHAR(255) NOT NULL DEFAULT '',
  drive_resource_key_2 VARCHAR(128) NOT NULL DEFAULT '',
  drive_folder_input_3 TEXT NOT NULL,
  drive_folder_id_3 VARCHAR(128) NOT NULL DEFAULT '',
  drive_folder_name_3 VARCHAR(255) NOT NULL DEFAULT '',
  drive_resource_key_3 VARCHAR(128) NOT NULL DEFAULT '',
  auto_refresh_seconds INT NOT NULL DEFAULT 0,
  storage_limit_gb INT NOT NULL DEFAULT 100,
  use_drive_quota TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS drive_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  mode ENUM('none', 'oauth', 'apikey', 'apps_script') NOT NULL DEFAULT 'none',
  client_id VARCHAR(255) NOT NULL DEFAULT '',
  api_key VARCHAR(255) NOT NULL DEFAULT '',
  apps_script_url TEXT NOT NULL,
  include_subfolders TINYINT(1) NOT NULL DEFAULT 1,
  allowed_extensions TEXT NOT NULL,
  auto_refresh_seconds INT NOT NULL DEFAULT 0,
  organization_name VARCHAR(150) NOT NULL DEFAULT 'LPN YOGYAKARTA',
  app_name VARCHAR(120) NOT NULL DEFAULT 'JASVICALL',
  app_subtitle VARCHAR(120) NOT NULL DEFAULT 'RECORDER',
  storage_limit_gb INT NOT NULL DEFAULT 100,
  use_drive_quota TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recording_trash (
  trash_key VARCHAR(512) NOT NULL PRIMARY KEY,
  recording_id VARCHAR(255) NOT NULL,
  folder_id VARCHAR(255) NOT NULL,
  metadata LONGTEXT NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL DEFAULT '',
  owner_name VARCHAR(150) NOT NULL DEFAULT '',
  deleted_by_user_id VARCHAR(64) NOT NULL DEFAULT '',
  deleted_by_name VARCHAR(150) NOT NULL DEFAULT '',
  deleted_at DATETIME NOT NULL,
  is_purged TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_recording_trash_deleted_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS download_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  file_id VARCHAR(255) NOT NULL,
  file_name VARCHAR(1024) NOT NULL,
  destination_number VARCHAR(64) NOT NULL DEFAULT '',
  folder_name VARCHAR(255) NOT NULL DEFAULT '',
  file_format VARCHAR(32) NOT NULL DEFAULT '',
  downloaded_by_user_id VARCHAR(64) NOT NULL,
  downloaded_by_name VARCHAR(150) NOT NULL,
  downloaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_download_history_date (downloaded_at),
  INDEX idx_download_history_user (downloaded_by_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recording_trash (
  trash_key VARCHAR(512) NOT NULL PRIMARY KEY,
  recording_id VARCHAR(255) NOT NULL,
  folder_id VARCHAR(255) NOT NULL,
  metadata LONGTEXT NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL DEFAULT '',
  owner_name VARCHAR(150) NOT NULL DEFAULT '',
  deleted_by_user_id VARCHAR(64) NOT NULL DEFAULT '',
  deleted_by_name VARCHAR(150) NOT NULL DEFAULT '',
  deleted_at DATETIME NOT NULL,
  is_purged TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_recording_trash_deleted_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
