CREATE DATABASE IF NOT EXISTS smart_wms CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE smart_wms;

CREATE TABLE IF NOT EXISTS users (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL, real_name VARCHAR(50) NOT NULL,
 role VARCHAR(30) NOT NULL DEFAULT 'admin', status TINYINT NOT NULL DEFAULT 1 CHECK (status IN (0,1)),
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 id CHAR(36) PRIMARY KEY, user_id BIGINT NOT NULL, expires_at DATETIME NOT NULL,
 FOREIGN KEY (user_id) REFERENCES users(id), INDEX(expires_at)
);
CREATE TABLE IF NOT EXISTS categories (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE,
 description VARCHAR(255) NOT NULL DEFAULT '', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, sku_code VARCHAR(50) NOT NULL UNIQUE, name VARCHAR(200) NOT NULL,
 category_id BIGINT NOT NULL, specification VARCHAR(100) NOT NULL DEFAULT '', unit VARCHAR(20) NOT NULL DEFAULT '件',
 image_url VARCHAR(500) NOT NULL DEFAULT '', safety_stock INT NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
 cost_price DECIMAL(12,2) CHECK (cost_price >= 0), status TINYINT NOT NULL DEFAULT 1 CHECK (status IN (0,1)),
 description TEXT, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (category_id) REFERENCES categories(id)
);
CREATE TABLE IF NOT EXISTS warehouses (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, warehouse_code VARCHAR(50) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL,
 width INT NOT NULL CHECK (width > 0), height INT NOT NULL CHECK (height > 0), status TINYINT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS zones (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, warehouse_id BIGINT NOT NULL, zone_code VARCHAR(50) NOT NULL,
 name VARCHAR(100) NOT NULL, zone_type VARCHAR(30) NOT NULL, x INT NOT NULL, y INT NOT NULL,
 width INT NOT NULL, height INT NOT NULL,
 FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), UNIQUE (warehouse_id, zone_code)
);
CREATE TABLE IF NOT EXISTS racks (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, zone_id BIGINT NOT NULL, rack_code VARCHAR(50) NOT NULL,
 name VARCHAR(100) NOT NULL, FOREIGN KEY (zone_id) REFERENCES zones(id), UNIQUE(zone_id, rack_code)
);
CREATE TABLE IF NOT EXISTS warehouse_nodes (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, warehouse_id BIGINT NOT NULL, x INT NOT NULL, y INT NOT NULL,
 node_type ENUM('AISLE','LOCATION','STATION','OBSTACLE') NOT NULL DEFAULT 'AISLE', is_walkable BOOLEAN NOT NULL DEFAULT TRUE,
 FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), UNIQUE(warehouse_id,x,y), UNIQUE(warehouse_id,id)
);
CREATE TABLE IF NOT EXISTS warehouse_edges (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, warehouse_id BIGINT NOT NULL, from_node_id BIGINT NOT NULL, to_node_id BIGINT NOT NULL,
 distance DECIMAL(10,3) NOT NULL CHECK (distance > 0), is_walkable BOOLEAN NOT NULL DEFAULT TRUE,
 FOREIGN KEY (warehouse_id,from_node_id) REFERENCES warehouse_nodes(warehouse_id,id),
 FOREIGN KEY (warehouse_id,to_node_id) REFERENCES warehouse_nodes(warehouse_id,id),
 UNIQUE(warehouse_id,from_node_id,to_node_id), CHECK (from_node_id < to_node_id)
);
CREATE TABLE IF NOT EXISTS locations (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, rack_id BIGINT NOT NULL, node_id BIGINT NOT NULL,
 location_code VARCHAR(50) NOT NULL UNIQUE, x INT NOT NULL, y INT NOT NULL,
 capacity INT NOT NULL CHECK (capacity > 0), status ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY (rack_id) REFERENCES racks(id), FOREIGN KEY (node_id) REFERENCES warehouse_nodes(id), UNIQUE(rack_id,x,y)
);
CREATE TABLE IF NOT EXISTS inventory (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, product_id BIGINT NOT NULL, location_id BIGINT NOT NULL,
 quantity INT NOT NULL DEFAULT 0, reserved_quantity INT NOT NULL DEFAULT 0,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (product_id) REFERENCES products(id), FOREIGN KEY (location_id) REFERENCES locations(id),
 UNIQUE(product_id,location_id), CHECK (quantity >= 0 AND reserved_quantity >= 0 AND reserved_quantity <= quantity)
);
CREATE TABLE IF NOT EXISTS inbound_orders (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, order_no VARCHAR(50) NOT NULL UNIQUE,
 source_type ENUM('PURCHASE','RETURN','OTHER') NOT NULL, supplier_name VARCHAR(100) NOT NULL DEFAULT '',
 expected_date DATE, status ENUM('DRAFT','PENDING_RECEIPT','PENDING_PUTAWAY','COMPLETED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
 remark TEXT, created_by BIGINT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME,
 FOREIGN KEY (created_by) REFERENCES users(id), INDEX(status,created_at), INDEX(completed_at)
);
CREATE TABLE IF NOT EXISTS inbound_order_items (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, inbound_order_id BIGINT NOT NULL, product_id BIGINT NOT NULL,
 planned_quantity INT NOT NULL CHECK (planned_quantity > 0), received_quantity INT,
 target_location_id BIGINT NOT NULL, CHECK (received_quantity BETWEEN 0 AND planned_quantity),
 FOREIGN KEY (inbound_order_id) REFERENCES inbound_orders(id), FOREIGN KEY (product_id) REFERENCES products(id),
 FOREIGN KEY (target_location_id) REFERENCES locations(id)
);
CREATE TABLE IF NOT EXISTS outbound_orders (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, order_no VARCHAR(50) NOT NULL UNIQUE,
 source_type ENUM('MANUAL','SALES','OTHER') NOT NULL DEFAULT 'MANUAL', customer_name VARCHAR(100) NOT NULL,
 status ENUM('DRAFT','PENDING_PICKING','PICKING','PENDING_SHIPMENT','COMPLETED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
 total_quantity INT NOT NULL CHECK (total_quantity > 0), remark TEXT, created_by BIGINT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME,
 FOREIGN KEY (created_by) REFERENCES users(id), INDEX(status,created_at), INDEX(completed_at)
);
CREATE TABLE IF NOT EXISTS outbound_order_items (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, outbound_order_id BIGINT NOT NULL, product_id BIGINT NOT NULL,
 required_quantity INT NOT NULL CHECK (required_quantity > 0),
 FOREIGN KEY (outbound_order_id) REFERENCES outbound_orders(id), FOREIGN KEY (product_id) REFERENCES products(id)
);
CREATE TABLE IF NOT EXISTS picking_tasks (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, outbound_order_id BIGINT NOT NULL UNIQUE, warehouse_id BIGINT NOT NULL,
 status ENUM('PENDING','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PENDING',
 start_node_id BIGINT NOT NULL, end_node_id BIGINT NOT NULL,
 total_distance DECIMAL(12,3), optimized_distance DECIMAL(12,3), route_json JSON,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME,
 FOREIGN KEY (outbound_order_id) REFERENCES outbound_orders(id),
 FOREIGN KEY (warehouse_id,start_node_id) REFERENCES warehouse_nodes(warehouse_id,id),
 FOREIGN KEY (warehouse_id,end_node_id) REFERENCES warehouse_nodes(warehouse_id,id),
 INDEX(status,created_at), CHECK(optimized_distance BETWEEN 0 AND total_distance)
);
CREATE TABLE IF NOT EXISTS picking_task_items (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, picking_task_id BIGINT NOT NULL,
 product_id BIGINT NOT NULL, location_id BIGINT NOT NULL, required_quantity INT NOT NULL CHECK (required_quantity > 0),
 picked_quantity INT NOT NULL DEFAULT 0,
 sequence_number INT, status ENUM('PENDING','COMPLETED') NOT NULL DEFAULT 'PENDING',
 FOREIGN KEY (picking_task_id) REFERENCES picking_tasks(id),
 FOREIGN KEY (product_id,location_id) REFERENCES inventory(product_id,location_id),
 UNIQUE(picking_task_id,product_id,location_id), CHECK (picked_quantity BETWEEN 0 AND required_quantity)
);
CREATE TABLE IF NOT EXISTS inventory_transactions (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, transaction_no VARCHAR(50) NOT NULL UNIQUE,
 product_id BIGINT NOT NULL, location_id BIGINT NOT NULL,
 transaction_type ENUM('INBOUND','RETURN','OUTBOUND','ADJUSTMENT','RESERVE','RELEASE','OPENING') NOT NULL,
 reference_order_no VARCHAR(50) NOT NULL, before_quantity INT NOT NULL, change_quantity INT NOT NULL,
 after_quantity INT NOT NULL, before_reserved INT NOT NULL, after_reserved INT NOT NULL,
 operator_id BIGINT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(after_quantity = before_quantity + change_quantity),
 CHECK(before_reserved BETWEEN 0 AND before_quantity AND after_reserved BETWEEN 0 AND after_quantity),
 FOREIGN KEY (product_id) REFERENCES products(id), FOREIGN KEY (location_id) REFERENCES locations(id),
 FOREIGN KEY (operator_id) REFERENCES users(id), INDEX(created_at,transaction_type), INDEX(reference_order_no)
);
CREATE TABLE IF NOT EXISTS operation_logs (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, module VARCHAR(30) NOT NULL,
 operation_type VARCHAR(40) NOT NULL, reference_id VARCHAR(50) NOT NULL, description VARCHAR(500) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id),
 INDEX(created_at), INDEX(module,operation_type)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
 user_id BIGINT NOT NULL, scope VARCHAR(60) NOT NULL, request_key VARCHAR(80) NOT NULL,
 payload_hash CHAR(64) NOT NULL, response_json JSON,
 PRIMARY KEY(user_id,scope,request_key), FOREIGN KEY (user_id) REFERENCES users(id),
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS seed_versions (version INT PRIMARY KEY);
