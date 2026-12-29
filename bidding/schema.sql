-- 独立版的 bid_session、bid_record 保持原样，原记录没有批次号，不自动归入任意批次。
CREATE TABLE IF NOT EXISTS hemu_batch (
  batch_id VARCHAR(32) PRIMARY KEY,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  round_no INT UNSIGNED NOT NULL DEFAULT 1,
  params JSON,
  deadline_ms BIGINT,
  last_quote JSON,
  ship JSON,
  status ENUM('open','bid','dispatch','settled') NOT NULL DEFAULT 'open',
  updated_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hemu_bid_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  batch_id VARCHAR(32) NOT NULL,
  round_no INT UNSIGNED NOT NULL,
  platform VARCHAR(16) NOT NULL,
  attempt INT UNSIGNED NOT NULL,
  price DECIMAL(12,4) NOT NULL,
  limit_price DECIMAL(20,4) NOT NULL,
  profit DECIMAL(20,2) NOT NULL,
  before_sec INT NOT NULL,
  after_sec INT NOT NULL,
  params JSON NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY per_attempt(batch_id, round_no, attempt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hemu_shipment (
  batch_id VARCHAR(32) NOT NULL,
  round_no INT UNSIGNED NOT NULL,
  shipment JSON NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY(batch_id, round_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hemu_settlement (
  batch_id VARCHAR(32) NOT NULL,
  round_no INT UNSIGNED NOT NULL,
  n INT UNSIGNED NOT NULL,
  actual DECIMAL(14,2) NOT NULL,
  final_price DECIMAL(12,4) NOT NULL,
  extra DECIMAL(14,2) NOT NULL,
  profit DECIMAL(20,2) NOT NULL,
  expected DECIMAL(20,2) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY(batch_id, round_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
