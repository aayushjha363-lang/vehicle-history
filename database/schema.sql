-- Run this in MySQL (via MySQL Workbench, or command line: mysql -u root -p < schema.sql)

CREATE DATABASE IF NOT EXISTS vehicle_registry;
USE vehicle_registry;

-- Vehicle registration details + non tamper-sensitive extras.
-- vehicle_id here should match the Vehicle ID used on the blockchain.
CREATE TABLE IF NOT EXISTS vehicle_meta (
    vehicle_id   VARCHAR(50) PRIMARY KEY,
    make         VARCHAR(50),
    model        VARCHAR(50),
    year         INT,
    color        VARCHAR(30),
    photo_url    TEXT,
    notes        TEXT,
    tx_hash      VARCHAR(80),
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Dealers/mechanics with a friendly name/contact next to their wallet address.
-- 'contact' is UNIQUE so the same phone/email can't be reused for two different people.
CREATE TABLE IF NOT EXISTS users (
    wallet_address VARCHAR(42) PRIMARY KEY,
    name           VARCHAR(100),
    role_label     VARCHAR(30),
    contact        VARCHAR(100) UNIQUE,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Mirror of every Service & Repair Module entry, for viewing directly in MySQL.
CREATE TABLE IF NOT EXISTS service_records (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id   VARCHAR(50),
    description  TEXT,
    garage_name  VARCHAR(100),
    added_by     VARCHAR(42),
    tx_hash      VARCHAR(80),
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Mirror of every Accident History Module entry.
CREATE TABLE IF NOT EXISTS accident_records (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id   VARCHAR(50),
    description  TEXT,
    severity     VARCHAR(20),
    added_by     VARCHAR(42),
    tx_hash      VARCHAR(80),
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Mirror of every Ownership Transfer Module entry.
CREATE TABLE IF NOT EXISTS ownership_transfers (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id    VARCHAR(50),
    from_address  VARCHAR(42),
    to_address    VARCHAR(42),
    tx_hash       VARCHAR(80),
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
